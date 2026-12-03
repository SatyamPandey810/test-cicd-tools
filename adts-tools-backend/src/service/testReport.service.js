import { resultEmitter } from "../config/emmiter.js";
import { setLogger } from "../logger/logs.js";
import { addVideoToQueue } from "../queue/logQueue.js";
import { applicantSchema, logFileSchema, testSchema, uploadJob } from "../schema/test.schema.js";
import { testIssueReportSchema, testReportSchema } from "../schema/testReport.schema.js";
import path from "path"
import { handleFileUpload } from "../config/storage.js";
import { streamFiles } from "../streaming/stream.js";
import mongoose from "mongoose";
import dotenv from "dotenv"
import { processAndSortTests } from "../utils/helper.js";
dotenv.config()
const logger = setLogger()


// Helper function
function isDirectSaveFile(file) {
    return /\.(pdf|json|png|jpg|jpeg|zip|log|avi|text|txt)$/i.test(file.originalname);
}

function isVideoFile(file) {
    return /\.(mp4|avi|mov|mkv|wmv|flv)$/i.test(file.originalname);
}

export async function createTestReport(data) {
    const { files = [], issues = [], ...metadata } = data;
    const storageType = process.env.STORAGE_TYPE
    logger.info(`STORAGE TYPE: ${storageType}`)

    const directSaveFiles = files.filter(isDirectSaveFile);
    const videoFiles = files.filter(isVideoFile);

    logger.info(`File Routing | Direct: ${directSaveFiles.length} | Video: ${videoFiles.length}`);

    logger.info(`Processing Test Report | Issues: ${issues.length} | files: ${files.length}`);
    if (data.issues?.length > 0) {
        const applicantNos = [...new Set(data.issues.map(issue => issue.applicant_no))];
        logger.debug(`Validating ${applicantNos.length} applicants`);

        const existingApplicants = await applicantSchema.find({
            applNo: { $in: applicantNos }
        }).select('applNo').lean();

        const existingSet = new Set(existingApplicants.map(a => a.applNo));
        const missingApplicants = applicantNos.filter(no => !existingSet.has(no));
        if (missingApplicants.length > 0) {
            logger.warn(`Missing applicants detected: ${missingApplicants.join(', ')}`);
            const err = new Error(`Following Applicant number do not exist: ${missingApplicants.join(', ')}`);
            err.statusCode = 404;
            throw err;
        }
    }
    const result = await createReportDirectly({ issues, ...metadata });
    const testReportId = result.testReport._id;
    logger.info(`Test Report Saved | ID: ${testReportId}`);

    if (files.length > 0) {
        const jobEntries = await Promise.all(
            files.map(async (file) => {
                let resolveJob, rejectJob;
                const resultPromise = new Promise((resolve, reject) => {
                    resolveJob = resolve;
                    rejectJob = reject;
                });
                const job = await addVideoToQueue({
                    file,
                    fileName: file.originalname,
                    filePath: file.path,
                    url: null,
                    issues: [],
                    testReportId,
                    ...metadata
                });
                const timer = setTimeout(() => {
                    rejectJob(new Error(`Job ${job.jobId} timed out`));
                }, 30000);

                resultEmitter.once(`job_completed_${job.jobId}`, (data) => {
                    clearTimeout(timer);
                    if (data.success) {
                        logger.info(`Job Completed | Job: ${job.jobId}`);
                        resolveJob(data);
                    } else {
                        rejectJob(new Error(`Job ${job.jobId} failed`));
                    }
                });
                return { job, resultPromise };
            })
        );

        logger.info(`files queued successfully | Job Count: ${jobEntries.length}`);
        const jobResults = await Promise.all(
            jobEntries.map(({ resultPromise }) => resultPromise)
        );
        logger.info(`Report created | Report ID: ${testReportId}`);
        return {
            type: "video",
            report: result.testReport,
            jobs: jobResults
        };
    }
    return result;
}

async function createReportDirectly({ issues = [], files = [], rtoCode, date, lmvTest, twTest, ...rest }) {
    logger.info(`Creating Test Report | RTO: ${rtoCode} | Date: ${date} | Issues: ${issues.length} | Files: ${files.length}`);

    // 1. Create base test report
    const testReport = await testReportSchema.create({
        rtoCode,
        date,
        lmvTest: Number(lmvTest) || 0,
        twTest: Number(twTest) || 0,
    });

    logger.info(`Test Report Created | ID: ${testReport._id}`);

    // 2. Insert issues if any
    if (issues.length > 0) {
        logger.info(`Inserting ${issues.length} issues for Report ID: ${testReport._id}`);
        const bulkIssues = issues.map(issue => ({
            testReportId: testReport._id,
            applicant_no: issue.applicant_no,
            comments: issue.comments
                ? [{ text: issue.comments, createdAt: new Date() }]
                : [],
            files: [],
            formation_group: issue.formation_group,
            reason: issue.reason,
            result_affected: issue.result_affected,
            restest_no: issue.restest_no,
            vehicle_used: issue.vehicle_used,
            vehicle_color: issue.vehicle_color,
            status: "Pending"
        }));
        await testIssueReportSchema.insertMany(bulkIssues);
        logger.info(`Inserted ${bulkIssues.length} issues`);
    }
    return {
        type: issues.length > 0 ? "report_with_issues" : "report_only",
        testReport,
    };
}

export async function getTestReport({ rtoCode, date, isPinned, status, cursor, limit = 10 }) {
    logger.info(
        `Fetching Test Report | RTO: ${rtoCode || "not provided"} | Date: ${date || "not provided"} | Status: ${status || "all"} | Cursor: ${cursor ? "yes" : "no"}`
    );

    let limitNum = Number(limit);
    if (!Number.isInteger(limitNum) || limitNum < 1) limitNum = 10;

    // ---- Status filter (pending | resolved | rejected | all/not-provided) ----
    const STATUS_MAP = {
        pending: "Pending",
        resolved: "Resolved",
        rejected: "Rejected"
    };
    const normalizedStatus = status ? status.toString().trim().toLowerCase() : null;

    if (normalizedStatus && !STATUS_MAP[normalizedStatus] && normalizedStatus !== "all") {
        const err = new Error(`Invalid status filter. Allowed: pending, resolved, rejected, all`);
        err.statusCode = 400;
        throw err;
    }

    // ---- isPinned filter (optional, boolean) ----
    let pinnedFilter = null;
    if (isPinned !== undefined && isPinned !== null && isPinned !== '') {
        const normalizedPinned = isPinned.toString().trim().toLowerCase();
        if (normalizedPinned !== 'true' && normalizedPinned !== 'false') {
            const err = new Error(`Invalid isPinned filter. Allowed: true, false`);
            err.statusCode = 400;
            throw err;
        }
        pinnedFilter = normalizedPinned === 'true';
    }

    // ---- Base match on testIssueReportSchema fields ----
    const issueMatch = {};
    if (normalizedStatus && normalizedStatus !== "all") {
        issueMatch["action.status"] = STATUS_MAP[normalizedStatus];
    }

    // ---- Match on the joined testReportSchema (rtoCode/date) ----
    const reportMatch = {};
    if (rtoCode) reportMatch["report.rtoCode"] = rtoCode;
    if (date) reportMatch["report.date"] = date;

    // ---- Decode cursor: { date, id } of the last item from previous page ----
    let cursorMatch = null;
    if (cursor) {
        try {
            const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf-8'));
            if (!decoded.date || !decoded.id) throw new Error('Malformed cursor');
            cursorMatch = {
                $or: [
                    { "report.date": { $lt: decoded.date } },
                    {
                        "report.date": decoded.date,
                        "_id": { $lt: new mongoose.Types.ObjectId(decoded.id) }
                    }
                ]
            };
        } catch (err) {
            logger.warn(`Invalid cursor provided: ${err.message}`);
            const badCursorErr = new Error("Invalid or corrupted cursor");
            badCursorErr.statusCode = 400;
            throw badCursorErr;
        }
    }

    const pipeline = [
        // 1. First filter status on issues
        { $match: issueMatch },

        // 2. Lookup Test Report
        {
            $lookup: {
                from: testReportSchema.collection.name,
                localField: "testReportId",
                foreignField: "_id",
                as: "report"
            }
        },
        { $unwind: "$report" },

        // 3. Match report filters (RTO / Date)
        ...(Object.keys(reportMatch).length ? [{ $match: reportMatch }] : []),

        // 4. Lookup Log Files for Pinned / Soft Deleted Status
        {
            $lookup: {
                from: logFileSchema.collection.name,
                localField: "report.logFileId",
                foreignField: "_id",
                as: "logFile"
            }
        },
        {
            $addFields: {
                "report.logFileId": {
                    $let: {
                        vars: { lf: { $arrayElemAt: ["$logFile", 0] } },
                        in: {
                            _id: "$$lf._id",
                            isDeleted: { $ifNull: ["$$lf.isDeleted", false] },
                            isPinned: { $ifNull: ["$$lf.isPinned", false] }
                        }
                    }
                }
            }
        },

        // 5. Apply Pinned Filter accurately alongside Status
        ...(pinnedFilter !== null ? [{ $match: { "report.logFileId.isPinned": pinnedFilter } }] : []),

        // 6. Clean up & Sorting
        { $project: { logFile: 0, "report.__v": 0, "report.createdAt": 0, "report.updatedAt": 0 } },
        { $sort: { "report.date": -1, "_id": -1 } },
        ...(cursorMatch ? [{ $match: cursorMatch }] : []),
        { $limit: limitNum + 1 }
    ];

    const issues = await testIssueReportSchema.aggregate(pipeline);

    const hasNextPage = issues.length > limitNum;
    const pageIssues = hasNextPage ? issues.slice(0, limitNum) : issues;

    logger.debug(`Fetched ${pageIssues.length} issues (hasNextPage: ${hasNextPage})`);

    // ---- Applicants + test startTime (same as before) ----
    const applicantNos = pageIssues.map(issue => issue.applicant_no).filter(Boolean);

    const applicants = await applicantSchema
        .find({ applNo: { $in: applicantNos } })
        .select('_id applNo name')
        .lean();

    const applicantMap = {};
    for (const appl of applicants) {
        applicantMap[appl.applNo] = {
            _id: appl._id,
            name: appl.name
        };

    }
    const applicantIds = applicants.map(a => a._id);
    const tests = await testSchema
        .find({ applicantId: { $in: applicantIds } })
        .select('applicantId startTime testTime rawLogPath')
        .lean();

    const rawTestsByApplicant = tests.reduce((acc, t) => {
        if (!t.applicantId) return acc;
        const key = t.applicantId.toString();
        if (!acc[key]) acc[key] = [];
        acc[key].push(t);
        return acc;
    }, {});

    const startTimeMap = {};
    const finalTestByApplicant = {};
    Object.keys(rawTestsByApplicant).forEach(appId => {
        const processed = processAndSortTests(rawTestsByApplicant[appId]);
        const finalTest = processed.find(t => t.isFinalTest) || processed[processed.length - 1];
        if (finalTest) {
            startTimeMap[appId] = finalTest.startTime || finalTest.testTime || null;
            finalTestByApplicant[appId] = finalTest;
        }
    });


    const rawLogPaths = [...new Set(
        Object.values(finalTestByApplicant)
            .map(t => t.rawLogPath)
            .filter(Boolean)
    )];
    const buildVersionByFileName = {};
    if (rawLogPaths.length > 0) {
        const relatedLogFiles = await logFileSchema.find({
            originalFileName: { $in: rawLogPaths }
        }).select('originalFileName buildVersion').lean();

        relatedLogFiles.forEach(lf => {
            buildVersionByFileName[lf.originalFileName] = lf.buildVersion || null;
        });
    }

    const buildVersionByApplicantId = {};
    Object.keys(finalTestByApplicant).forEach(appId => {
        const rawLogPath = finalTestByApplicant[appId].rawLogPath;
        buildVersionByApplicantId[appId] = rawLogPath ? (buildVersionByFileName[rawLogPath] || null) : null;
    });
    // ---- Upload jobs / files ----
    const testReportIds = [...new Set(
        pageIssues
            .map(issue => issue.testReportId?._id || issue.report?._id)
            .filter(Boolean)
            .map(id => id.toString())
    )];

    const allJobs = await uploadJob.find({
        testReportId: { $in: testReportIds }
    }).select('jobId fileName fileType filePath fileUrl thumbnailUrl uploadType testReportId videoDuration').lean();

    logger.debug(`Jobs found: ${allJobs.length}`);

    const VIDEO_EXT_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv)$/i;
    const fileMap = {};

    for (const job of allJobs) {
        const key = job.testReportId?.toString();
        if (!fileMap[key]) fileMap[key] = [];

        const isVideo = VIDEO_EXT_REGEX.test(job.fileName);
        let downloadUrl, streamUrl, thumbnailUrl;

        const isAzureJob = Boolean(job.fileUrl);
        if (isAzureJob) {
            downloadUrl = job.fileUrl;
            const needsConversion = /\.(mkv|avi|wmv|flv|mov)$/i.test(job.fileName);
            streamUrl = isVideo
                ? (needsConversion ? `/video/${job.jobId}` : job.fileUrl)
                : null;
            if (isVideo && job.fileUrl) {
                const videoDir = job.fileUrl.substring(0, job.fileUrl.lastIndexOf('/'));
                thumbnailUrl = `${videoDir}/thumbnail.jpg`;
            } else {
                thumbnailUrl = null;
            }
        } else {
            if (job.filePath) {
                const normalizedPath = job.filePath.replace(/\\/g, '/').replace(/^\/+/, '');
                downloadUrl = `/${normalizedPath}`;
                streamUrl = isVideo ? `/video/${job.jobId}` : null;
                thumbnailUrl = isVideo
                    ? `/${path.join(path.dirname(normalizedPath), 'thumbnail.jpg').replace(/\\/g, '/')}`
                    : null;
            } else {
                logger.warn(`Job ${job.jobId} marked local but has no filePath`);
                downloadUrl = job.fileUrl || null;
                streamUrl = isVideo ? `/video/${job.jobId}` : null;
                thumbnailUrl = null;
            }
        }
        const duration = job.videoDuration

        fileMap[key].push({
            contentType: job.fileType,
            fileName: job.fileName,
            jobId: job.jobId,
            downloadUrl,
            streamUrl,
            thumbnailUrl,
            videoDuration: duration
        });
    }

    // ---- Final shape ----
    const result = pageIssues.map(issue => {
        const testReportId = issue.report?._id?.toString();
        const applicant = applicantMap[issue.applicant_no];
        const applicantId = applicant?._id?.toString();
        const { applicant_no, ...rest } = issue;

        return {
            ...rest,
            applicant_no,
            applicantName: applicant?.name || null,
            buildVersion: buildVersionByApplicantId[applicantId] || null,
            testReportId: issue.report,
            report: undefined,
            startTime: startTimeMap[applicantId] || null,
            files: fileMap[testReportId] || []
        };
    }).map(({ report, ...rest }) => rest);

    // ---- Build next cursor from the last item on this page ----
    let nextCursor = null;
    if (hasNextPage && pageIssues.length > 0) {
        const last = pageIssues[pageIssues.length - 1];
        nextCursor = Buffer.from(JSON.stringify({
            date: last.report.date,
            id: last._id.toString()
        })).toString('base64');
    }

    logger.info(`Report Retrieval Completed | Issues: ${result.length} | hasNextPage: ${hasNextPage}`);

    return {
        data: result,
        pagination: {
            limit: limitNum,
            hasNextPage,
            nextCursor
        }
    };
}

export async function getIssueDatesAndRtoCodes({ rtoCode, date } = {}) {
    logger.info(`Fetching Issue Dates & RTO Codes | RTO: ${rtoCode ? rtoCode : "Rto Code not provide"} | Date: ${date ? date : "Date not provide"}`);

    // build filter for the populate match 
    const reportMatch = {};
    if (rtoCode) reportMatch.rtoCode = rtoCode;
    if (date) reportMatch.date = date;

    const issues = await testIssueReportSchema
        .find({})
        .populate({
            path: "testReportId",
            match: reportMatch,
            select: "rtoCode date"
        })
        .select("testReportId")
        .lean();

    // drop issues whose report didn't match the filter
    const filteredIssues = issues.filter(issue => issue.testReportId);

    // Case 1: rtoCode given  return unique dates for that RTO
    if (rtoCode && !date) {
        const dateSet = new Set();
        for (const issue of filteredIssues) {
            dateSet.add(issue.testReportId.date);
        }
        const result = [...dateSet].sort((a, b) => new Date(b) - new Date(a));

        logger.info(`Dates Retrieved for RTO ${rtoCode} | Count: ${result.length}`);
        return {
            data: result,
            count: result.length
        };
    }

    // Case 2: date given return unique rtoCodes for that date
    if (date && !rtoCode) {
        const codeSet = new Set();
        for (const issue of filteredIssues) {
            codeSet.add(issue.testReportId.rtoCode);
        }
        const result = [...codeSet];

        logger.info(`RTO Codes Retrieved for Date ${date} | Count: ${result.length}`);
        return {
            data: result,
            count: result.length
        };
    }

    // Case 3: both given 
    if (date && rtoCode) {
        const matched = filteredIssues.length > 0;
        logger.info(`Match check for RTO ${rtoCode} & Date ${date}: ${matched}`);
        return {
            data: matched ? [{ rtoCode, date }] : [],
            count: matched ? 1 : 0
        };
    }

    const grouped = {};
    for (const issue of filteredIssues) {
        const { date: d, rtoCode: r } = issue.testReportId;
        if (!grouped[d]) grouped[d] = new Set();
        grouped[d].add(r);
    }
    const result = {};
    for (const [d, codes] of Object.entries(grouped)) {
        result[d] = [...codes];
    }

    logger.info(`Issue Dates & RTO Codes Retrieved | Dates: ${Object.keys(result).length}`);
    return {
        data: result,
        count: Object.keys(result).length
    };
}
export async function getIssueDatesAndRtoCodesV2({ rtoCode, date } = {}) {
    logger.info(`Fetching Issue Status Counts | RTO: ${rtoCode ? rtoCode : "rtoCode not provide"} | Date: ${date ? date : "date not provide"}`);

    const reportMatch = {};
    if (rtoCode) reportMatch.rtoCode = rtoCode;
    if (date) reportMatch.date = date;

    // ==================== Phase 1: Aggregate Pipeline ====================
    const pipeline = [
        {
            $lookup: {
                from: testReportSchema.collection.name,
                localField: "testReportId",
                foreignField: "_id",
                as: "report"
            }
        },
        { $unwind: "$report" },
        ...(Object.keys(reportMatch).length
            ? [{
                $match: Object.entries(reportMatch).reduce((acc, [key, val]) => {
                    acc[`report.${key}`] = val;
                    return acc;
                }, {})
            }]
            : []),
        {
            $lookup: {
                from: logFileSchema.collection.name,
                localField: "report.logFileId",
                foreignField: "_id",
                as: "directLogFile"
            }
        },
        {
            $project: {
                applicant_no: 1,
                testReportId: 1,
                "action.status": 1,
                "report.date": 1,
                "report.rtoCode": 1,
                "report.logFileId": 1,
                directIsPinned: { $arrayElemAt: ["$directLogFile.isPinned", 0] }
            }
        }
    ];

    const issues = await testIssueReportSchema.aggregate(pipeline);

    if (issues.length === 0) {
        return { data: {}, count: 0 };
    }

    // ==================== Phase 2: Fallback Logic ====================
    const uniqueApplNos = [...new Set(issues.map(i => i.applicant_no).filter(Boolean))];
    const uniqueTestReportIds = [...new Set(issues.map(i => i.testReportId?.toString()).filter(Boolean))];
    const uniqueIssueIds = [...new Set(issues.map(i => i._id?.toString()).filter(Boolean))];

    // 2a: Direct-linked log files
    const directLinkedLogFiles = await logFileSchema.find({
        $or: [
            ...(uniqueTestReportIds.length > 0 ? [{ testReportId: { $in: uniqueTestReportIds } }] : []),
            ...(uniqueIssueIds.length > 0 ? [{ testIssueReportId: { $in: uniqueIssueIds } }] : [])
        ]
    }).select('testReportId testIssueReportId isPinned').lean();

    const pinnedByTestReportId = new Set();
    const pinnedByIssueId = new Set();
    for (const lf of directLinkedLogFiles) {
        if (!lf.isPinned) continue;
        if (lf.testReportId) pinnedByTestReportId.add(lf.testReportId.toString());
        if (lf.testIssueReportId) pinnedByIssueId.add(lf.testIssueReportId.toString());
    }

    // 2b: Fallback by applicant filename prefix
    const pinnedByApplNo = new Set();
    if (uniqueApplNos.length > 0) {
        const applOrConditions = uniqueApplNos.map(applNo => ({
            originalFileName: new RegExp(`^${applNo}_`)
        }));
        const fallbackFiles = await logFileSchema.find({
            $or: applOrConditions,
            isPinned: true
        }).select('originalFileName').lean();

        for (const applNo of uniqueApplNos) {
            const prefix = `${applNo}_`;
            if (fallbackFiles.some(f => f.originalFileName?.startsWith(prefix))) {
                pinnedByApplNo.add(applNo);
            }
        }
    }

    // 2c: Fallback by Session log via testSchema rawLogPath
    const applicants = await applicantSchema.find({ applNo: { $in: uniqueApplNos } })
        .select('_id applNo').lean();
    const applicantIdByApplNo = {};
    applicants.forEach(a => applicantIdByApplNo[a.applNo] = a._id);

    const applicantIds = applicants.map(a => a._id);
    const tests = applicantIds.length > 0
        ? await testSchema.find({ applicantId: { $in: applicantIds } }).select('applicantId rawLogPath').lean()
        : [];

    const rawLogPathsByApplId = {};
    for (const t of tests) {
        if (!t.rawLogPath) continue;
        const key = t.applicantId.toString();
        if (!rawLogPathsByApplId[key]) rawLogPathsByApplId[key] = new Set();
        rawLogPathsByApplId[key].add(t.rawLogPath);
    }

    const allRawLogPaths = [...new Set(tests.map(t => t.rawLogPath).filter(Boolean))];
    const sessionLogFiles = allRawLogPaths.length > 0
        ? await logFileSchema.find({ originalFileName: { $in: allRawLogPaths }, isPinned: true })
            .select('originalFileName').lean()
        : [];
    const pinnedSessionLogNames = new Set(sessionLogFiles.map(lf => lf.originalFileName));

    const pinnedByApplNoViaSession = new Set();
    for (const applNo of uniqueApplNos) {
        const applId = applicantIdByApplNo[applNo];
        if (!applId) continue;
        const paths = rawLogPathsByApplId[applId.toString()];
        if (!paths) continue;
        for (const p of paths) {
            if (pinnedSessionLogNames.has(p)) {
                pinnedByApplNoViaSession.add(applNo);
                break;
            }
        }
    }

    // ==================== Phase 3: Resolver ====================
    function resolveIsPinned(issue) {
        if (issue.directIsPinned === true) return true;
        if (issue.testReportId && pinnedByTestReportId.has(issue.testReportId.toString())) return true;
        if (issue._id && pinnedByIssueId.has(issue._id.toString())) return true;
        if (issue.applicant_no && pinnedByApplNo.has(issue.applicant_no)) return true;
        if (issue.applicant_no && pinnedByApplNoViaSession.has(issue.applicant_no)) return true;
        return false;
    }

    // ==================== Phase 4: Grouping (isPinned count mapped) ====================
    const grouped = {};
    for (const issue of issues) {
        const d = issue.report.date;
        const r = issue.report.rtoCode;

        if (!grouped[d]) grouped[d] = {};
        if (!grouped[d][r]) {
            grouped[d][r] = {
                pending: 0,
                resolved: 0,
                rejected: 0,
                isPinned: 0,
                total: 0
            };
        }

        const status = issue.action?.status;
        if (status === 'Pending') grouped[d][r].pending++;
        else if (status === 'Resolved') grouped[d][r].resolved++;
        else if (status === 'Rejected') grouped[d][r].rejected++;

        if (resolveIsPinned(issue)) {
            grouped[d][r].isPinned++;
        }

        grouped[d][r].total++;
    }

    logger.info(`Status Counts Retrieved | Dates: ${Object.keys(grouped).length}`);
    return {
        data: grouped,
        count: Object.keys(grouped).length
    };
}

export const updateIssueStatusService = async (issueId, action) => {
    const issue = await testIssueReportSchema.findById(issueId);

    if (!issue) {
        logger.error(`Issue not found | IssueId: ${issueId}`);
        throw new Error("Issue report not found");
    }
    logger.debug(`Current Action: ${JSON.stringify(issue.action)}`);

    issue.action.status = action.status;
    issue.action.reason = action.reason || null;
    issue.action.remarks = action.remarks || null;
    issue.action.actionAt = new Date();

    logger.debug(`Updated Action: ${JSON.stringify(issue.action)}`);
    await issue.save();
    logger.info(`Issue status updated successfully | IssueId: ${issueId} | Status: ${issue.action.status}`);

    return issue;
};

export async function updateTestIssueReport(issueId, data) {
    const { files = [], comments, result_affected, restest_no, vehicle_used, vehicle_color } = data;

    logger.info(`Updating Test Issue | ID: ${issueId} | Files: ${files.length} | Comment: ${!!comments}`);

    const existingIssue = await testIssueReportSchema.findById(issueId);
    if (!existingIssue) {
        const err = new Error(`Issue not found with ID: ${issueId}`);
        err.statusCode = 404;
        throw err;
    }

    // ==================== VALIDATE FILE TYPES ====================
    // const ALLOWED_EXTENSIONS = [
    //     "pdf", "json", "png", "jpg", "jpeg", "zip", "log", "txt", "text",
    //     "mp4", "avi", "mov", "mkv", "wmv", "flv"
    // ];
    const invalidFiles = files.filter(file => {
        const ext = file.originalname.split('.').pop().toLowerCase();
        // return !ALLOWED_EXTENSIONS.includes(ext);
    });
    if (invalidFiles.length > 0) {
        const err = new Error(`Unsupported file type(s): ${invalidFiles.map(f => f.originalname).join(', ')}`);
        err.statusCode = 400;
        throw err;
    }

    // ==================== SIMPLE/IMMEDIATE UPDATE  ====================
    const setFields = {};
    if (result_affected !== undefined) setFields.result_affected = result_affected;
    if (restest_no !== undefined) setFields.restest_no = restest_no;
    if (vehicle_used !== undefined) setFields.vehicle_used = vehicle_used;
    if (vehicle_color !== undefined) setFields.vehicle_color = vehicle_color;

    const pushFields = {};
    if (comments) {
        pushFields.comments = { text: comments, createdAt: new Date() };
    }

    const immediateUpdateQuery = {};
    if (Object.keys(setFields).length > 0) immediateUpdateQuery.$set = setFields;
    if (Object.keys(pushFields).length > 0) immediateUpdateQuery.$push = pushFields;

    let updatedIssue = existingIssue;
    if (Object.keys(immediateUpdateQuery).length > 0) {
        updatedIssue = await testIssueReportSchema.findByIdAndUpdate(
            issueId,
            immediateUpdateQuery,
            { new: true }
        );
        logger.info(`Metadata/comment updated immediately | Issue: ${issueId}`);
    }

    // ==================== NO FILES simple update complete ====================
    if (files.length === 0) {
        return { type: "issue_updated", issue: updatedIssue, jobs: [] };
    }

    // ==================== FILES PRESENT ====================
    const jobEntries = await Promise.all(
        files.map(async (file) => {
            let resolveJob, rejectJob;
            const resultPromise = new Promise((resolve, reject) => {
                resolveJob = resolve;
                rejectJob = reject;
            });

            const job = await addVideoToQueue({
                file,
                fileName: file.originalname,
                filePath: file.path || null,
                url: null,
                isUpdate: true,
                skipParsing: true,
                issues: [],
                testReportId: existingIssue.testReportId,
                testIssueReportId: existingIssue._id
            });

            const timer = setTimeout(() => rejectJob(new Error(`Job ${job.jobId} timed out`)), 30000);

            resultEmitter.once(`job_completed_${job.jobId}`, (data) => {
                clearTimeout(timer);
                if (data.success) resolveJob(data);
                else rejectJob(new Error(`Job ${job.jobId} failed`));
            });

            return { job, resultPromise };
        })
    );

    logger.info(`Files queued for issue update | Issue: ${issueId} | Count: ${jobEntries.length}`);
    const jobResults = await Promise.all(jobEntries.map(({ resultPromise }) => resultPromise));

    const finalIssue = await testIssueReportSchema.findById(issueId).populate('files');

    logger.info(`Issue update complete | ID: ${issueId} | Files processed: ${jobResults.length}`);

    return {
        type: "issue_updated_with_files",
        issue: finalIssue,
        jobs: jobResults
    };
}

export async function getTestReportByApplicant(applNo) {

    logger.info(`Fetching Test Report for Applicant: ${applNo}`);

    const issueMatch = { applicant_no: String(applNo) };

    const pipeline = [
        // 1. Match by Applicant Number
        { $match: issueMatch },

        // 2. Lookup Test Report
        {
            $lookup: {
                from: testReportSchema.collection.name,
                localField: "testReportId",
                foreignField: "_id",
                as: "report"
            }
        },
        { $unwind: "$report" },

        // 3. Lookup Log Files for Pinned / Soft Deleted Status
        {
            $lookup: {
                from: logFileSchema.collection.name,
                localField: "report.logFileId",
                foreignField: "_id",
                as: "logFile"
            }
        },
        {
            $addFields: {
                "report.logFileId": {
                    $let: {
                        vars: { lf: { $arrayElemAt: ["$logFile", 0] } },
                        in: {
                            _id: "$$lf._id",
                            isDeleted: { $ifNull: ["$$lf.isDeleted", false] },
                            isPinned: { $ifNull: ["$$lf.isPinned", false] }
                        }
                    }
                }
            }
        },

        // 4. Project clean structure
        { $project: { logFile: 0, "report.__v": 0, "report.createdAt": 0, "report.updatedAt": 0 } }
    ];

    const issues = await testIssueReportSchema.aggregate(pipeline);

    if (!issues || issues.length === 0) {
        return { data: [] };
    }

    const issue = issues[0]; // Primary issue for applicant

    // ---- Get Applicant Details & Test StartTime ----
    const applicant = await applicantSchema
        .findOne({ applNo: String(applNo) })
        .select('_id applNo name')
        .lean();

    let startTime = null;
    if (applicant) {
        const tests = await testSchema
            .find({ applicantId: applicant._id })
            .select('applicantId startTime testTime')
            .lean();

        if (tests.length > 0) {
            const processed = processAndSortTests(tests);
            const finalTest = processed.find(t => t.isFinalTest) || processed[processed.length - 1];
            if (finalTest) {
                startTime = finalTest.startTime || finalTest.testTime || null;
            }
        }
    }

    // ---- Get Upload jobs / files ----
    const testReportId = issue.testReportId?._id || issue.report?._id;

    let files = [];
    if (testReportId) {
        const allJobs = await uploadJob.find({
            testReportId: testReportId
        }).select('jobId fileName fileType filePath fileUrl thumbnailUrl uploadType testReportId videoDuration').lean();

        const VIDEO_EXT_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv)$/i;

        files = allJobs.map(job => {
            const isVideo = VIDEO_EXT_REGEX.test(job.fileName);
            let downloadUrl, streamUrl, thumbnailUrl;

            const isAzureJob = Boolean(job.fileUrl);
            if (isAzureJob) {
                downloadUrl = job.fileUrl;
                const needsConversion = /\.(mkv|avi|wmv|flv|mov)$/i.test(job.fileName);
                streamUrl = isVideo
                    ? (needsConversion ? `/video/${job.jobId}` : job.fileUrl)
                    : null;
                if (isVideo && job.fileUrl) {
                    const videoDir = job.fileUrl.substring(0, job.fileUrl.lastIndexOf('/'));
                    thumbnailUrl = `${videoDir}/thumbnail.jpg`;
                } else {
                    thumbnailUrl = null;
                }
            } else {
                if (job.filePath) {
                    const normalizedPath = job.filePath.replace(/\\/g, '/').replace(/^\/+/, '');
                    downloadUrl = `/${normalizedPath}`;
                    streamUrl = isVideo ? `/video/${job.jobId}` : null;
                    thumbnailUrl = isVideo
                        ? `/${path.join(path.dirname(normalizedPath), 'thumbnail.jpg').replace(/\\/g, '/')}`
                        : null;
                } else {
                    logger.warn(`Job ${job.jobId} marked local but has no filePath`);
                    downloadUrl = job.fileUrl || null;
                    streamUrl = isVideo ? `/video/${job.jobId}` : null;
                    thumbnailUrl = null;
                }
            }

            return {
                contentType: job.fileType,
                fileName: job.fileName,
                jobId: job.jobId,
                downloadUrl,
                streamUrl,
                thumbnailUrl,
                videoDuration: job.videoDuration || null
            };
        });
    }

    // ---- Format Final Response Object ----
    const { applicant_no, report, ...rest } = issue;

    const formattedData = {
        ...rest,
        applicant_no,
        applicantName: applicant?.name || null,
        testReportId: report,
        startTime: startTime,
        files: files
    };

    logger.info(`Applicant Report Retrieved Successfully | ApplNo: ${applNo}`);

    return {
        data: [formattedData]
    };
}

export async function getCasesByTrackAndRto({ trackName, rtoCode } = {}) {
    logger.info(`Fetching Cases | Track: ${trackName || "not provided"} | RTO: ${rtoCode || "not provided"}`);

    if (!trackName && !rtoCode) {
        const err = new Error("At least one of trackName or rtoCode is required");
        err.statusCode = 400;
        throw err;
    }

    const issueMatch = {};
    if (trackName) {
        issueMatch["formation_group.tracks"] = {
            $elemMatch: { $regex: trackName, $options: 'i' }
        };
    }

    const reportMatch = {};
    if (rtoCode) {
        reportMatch["report.rtoCode"] = rtoCode.toUpperCase();
    }

    const pipeline = [
        ...(Object.keys(issueMatch).length ? [{ $match: issueMatch }] : []),
        {
            $lookup: {
                from: testReportSchema.collection.name,
                localField: "testReportId",
                foreignField: "_id",
                as: "report"
            }
        },
        { $unwind: "$report" },
        ...(Object.keys(reportMatch).length ? [{ $match: reportMatch }] : []),
        {
            $project: {
                applicant_no: 1,
                testReportId: 1,
                "formation_group": 1,
                "action.status": 1,
                reason: 1,
                result_affected: 1,
                createdAt: 1,
                "report.rtoCode": 1,
                "report.date": 1
            }
        },
        { $sort: { "report.date": -1, createdAt: -1 } }
    ];

    const cases = await testIssueReportSchema.aggregate(pipeline);

    if (cases.length === 0) {
        logger.info(`No cases found | Track: ${trackName || "any"} | RTO: ${rtoCode || "any"}`);
        return { success: true, count: 0, data: [] };
    }

    const applicantNos = [...new Set(cases.map(c => c.applicant_no).filter(Boolean))];
    const applicants = await applicantSchema
        .find({ applNo: { $in: applicantNos } })
        .select('applNo name')
        .lean();

    const applicantNameMap = {};
    applicants.forEach(a => applicantNameMap[a.applNo] = a.name);

    const testReportIds = [...new Set(cases.map(c => c.testReportId?.toString()).filter(Boolean))];
    const issueIds = cases.map(c => c._id.toString());

    const allJobs = testReportIds.length > 0
        ? await uploadJob.find({ testReportId: { $in: testReportIds } })
            .select('jobId fileName fileType filePath fileUrl thumbnailUrl uploadType testReportId videoDuration')
            .lean()
        : [];

    const jobsByTestReportId = {};
    for (const job of allJobs) {
        const key = job.testReportId?.toString();
        if (!key) continue;
        if (!jobsByTestReportId[key]) jobsByTestReportId[key] = [];

        const isVideo = /\.(mp4|avi|mov|mkv|wmv|flv)$/i.test(job.fileName);
        let downloadUrl, streamUrl, thumbnailUrl;
        const isAzureJob = Boolean(job.fileUrl);

        if (isAzureJob) {
            downloadUrl = job.fileUrl;
            const needsConversion = /\.(mkv|avi|wmv|flv|mov)$/i.test(job.fileName);
            streamUrl = isVideo ? (needsConversion ? `/video/${job.jobId}` : job.fileUrl) : null;
            thumbnailUrl = isVideo && job.fileUrl
                ? `${job.fileUrl.substring(0, job.fileUrl.lastIndexOf('/'))}/thumbnail.jpg`
                : null;
        } else if (job.filePath) {
            const normalizedPath = job.filePath.replace(/\\/g, '/').replace(/^\/+/, '');
            downloadUrl = `/${normalizedPath}`;
            streamUrl = isVideo ? `/video/${job.jobId}` : null;
            thumbnailUrl = isVideo
                ? `/${path.join(path.dirname(normalizedPath), 'thumbnail.jpg').replace(/\\/g, '/')}`
                : null;
        } else {
            downloadUrl = job.fileUrl || null;
            streamUrl = isVideo ? `/video/${job.jobId}` : null;
            thumbnailUrl = null;
        }

        jobsByTestReportId[key].push({
            contentType: job.fileType,
            fileName: job.fileName,
            jobId: job.jobId,
            downloadUrl,
            streamUrl,
            thumbnailUrl,
            videoDuration: job.videoDuration || null
        });
    }

    const linkedLogFiles = (testReportIds.length > 0 || issueIds.length > 0)
        ? await logFileSchema.find({
            $or: [
                ...(testReportIds.length > 0 ? [{ testReportId: { $in: testReportIds } }] : []),
                ...(issueIds.length > 0 ? [{ testIssueReportId: { $in: issueIds } }] : [])
            ]
        }).select('originalFileName filePath fileUrl thumbnailUrl testReportId testIssueReportId buildVersion createdAt').lean()
        : [];

    // fallback: purane data ke liye applicant_no filename-prefix se
    const fallbackLogFiles = applicantNos.length > 0
        ? await logFileSchema.find({
            $or: applicantNos.map(applNo => ({ originalFileName: new RegExp(`^${applNo}_`) }))
        }).select('originalFileName filePath fileUrl thumbnailUrl testReportId testIssueReportId buildVersion createdAt').lean()
        : [];

    function buildLogFileEntry(lf) {
        return {
            fileName: lf.originalFileName,
            downloadUrl: lf.fileUrl || (lf.filePath ? `/${lf.filePath.replace(/\\/g, '/').replace(/^\/+/, '')}` : null),
            thumbnailUrl: lf.thumbnailUrl || null,
            buildVersion: lf.buildVersion || null,
            uploadedAt: lf.createdAt
        };
    }

    function getLogFilesForCase(c) {
        const matched = [];
        const reportIdStr = c.testReportId?.toString();
        const issueIdStr = c._id.toString();

        for (const lf of linkedLogFiles) {
            if (lf.testReportId?.toString() === reportIdStr || lf.testIssueReportId?.toString() === issueIdStr) {
                matched.push(lf);
            }
        }
        if (matched.length === 0 && c.applicant_no) {
            const prefix = `${c.applicant_no}_`;
            fallbackLogFiles.forEach(lf => {
                if (lf.originalFileName?.startsWith(prefix)) matched.push(lf);
            });
        }
        return matched;
    }

    const result = cases.map(c => {
        const reportIdStr = c.testReportId?.toString();
        return {
            caseId: c._id,
            applicant_no: c.applicant_no,
            applicantName: applicantNameMap[c.applicant_no] || null,
            rtoCode: c.report?.rtoCode || null,
            date: c.report?.date || null,
            trackNames: c.formation_group?.tracks || [],
            group: c.formation_group?.group || null,
            status: c.action?.status || null,
            reason: c.reason || null,
            result_affected: c.result_affected || null,
            files: jobsByTestReportId[reportIdStr] || [],
            logFiles: getLogFilesForCase(c).map(buildLogFileEntry)
        };
    });

    logger.info(`Cases fetched | Track: ${trackName || "any"} | RTO: ${rtoCode || "any"} | Count: ${result.length}`);

    return {
        success: true,
        count: result.length,
        data: result
    };
}
import fs from "fs"
import readline from "readline";
import { applicantSchema, logFileSchema, testSchema } from "../schema/test.schema.js";
import path from "path";
import {
    extractfileDateAndTime,
    extractTrackName
} from "../extraction-helper/index.js";
import { setLogger } from "../logger/logs.js";
import { testIssueReportSchema, testReportSchema } from "../schema/testReport.schema.js";
import { extractApplicantsBasicInfoForMiddleware } from "../utils/helper.js";
const logger = setLogger();

// ================= Middleware =================


// ================= Encoding detection helper =================
function detectEncoding(filePath) {
    const fd = fs.openSync(filePath, "r");
    const buffer = Buffer.alloc(4);
    fs.readSync(fd, buffer, 0, 4, 0);
    fs.closeSync(fd);

    if (buffer[0] === 0xff && buffer[1] === 0xfe) return "utf16le"; 
    if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return "utf8"; 
    return "utf8"; 
}

export async function checkDuplicateLogFile(req, res, next) {
    try {
        logger.info("============== Duplicate check started ================");

        if (!req.file) {
            logger.warn("No file uploaded");
            return res.status(400).json({ success: false, message: "No file uploaded" });
        }

        const filePath = req.file.path;
        const originalName = req.file.originalname;

        logger.info("Processing uploaded file", {
            fileName: originalName,
            filePath,
            apiVersion: req.apiVersion
        });

        if (!filePath) {
            logger.warn("File path missing");
            return res.status(400).json({ success: false, message: "File path missing" });
        }

        if (!fs.existsSync(filePath)) {
            logger.warn("File not found on disk", { filePath });
            return res.status(400).json({ success: false, message: "File not found" });
        }

        const detectedEncoding = detectEncoding(filePath);
        logger.info("Detected file encoding", { fileName: originalName, detectedEncoding });

        const allLines = await new Promise((resolve, reject) => {
            const stream = fs.createReadStream(filePath, { encoding: detectedEncoding });
            const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
            const lines = [];

            rl.on("line", (line) => {
                lines.push(line.replace(/^\uFEFF/, "").replace(/\r$/, ""));
            });

            rl.on("close", () => {
                logger.debug("File streamed successfully", {
                    fileName: originalName,
                    totalLines: lines.length,
                    encodingUsed: detectedEncoding
                });
                resolve(lines);
            });

            rl.on("error", (error) => {
                logger.error("Error while streaming uploaded file", {
                    fileName: originalName,
                    filePath,
                    message: error.message,
                });
                reject(error);
            });
        });

        if (!allLines || allLines.length === 0) {
            logger.warn("Uploaded file is empty", { fileName: originalName });
            fs.unlinkSync(filePath);
            return res.status(400).json({ success: false, message: "Empty log file" });
        }

        // ================= Validate: file must contain detection-start markers (FULL SCAN) =================
        const detectionStartRegex = /starting\s+detection\.{2,}|detection\s+started\.{2,}/i;

        const hasDetectionStart = allLines.some((line) => detectionStartRegex.test(line));

        if (!hasDetectionStart) {
            logger.warn("Rejected: log file does not contain detection start markers", {
                fileName: originalName,
                filePath,
                totalLines: allLines.length,
                encodingUsed: detectedEncoding,
                sampleFirstLines: allLines.slice(0, 5),
                sampleLastLines: allLines.slice(-5)
            });
            fs.unlinkSync(filePath);
            return res.status(200).json({
                success: false,
                message: "This file has been ignored"
            });
        }

        const firstLines = allLines.slice(0, 10).join("\n");

        const logGenerateDateTime = extractfileDateAndTime(firstLines);
        const userTrackName = req.body?.trackName;
        const extractedTrackName = extractTrackName(firstLines);
        const finalTrackName = userTrackName || extractedTrackName;

        logger.info("Header info resolved (not used for duplicate validation)", {
            logGenerateDateTime,
            finalTrackName
        });

        const incomingApplicantsRaw = extractApplicantsBasicInfoForMiddleware(allLines);
        if (!incomingApplicantsRaw || incomingApplicantsRaw.length === 0) {
            logger.warn("No applicants extracted from uploaded file for duplicate check", {
                fileName: originalName
            });
            req.logGenerateDateTime = logGenerateDateTime;
            req.trackName = finalTrackName;
            return next();
        }

        const incomingKeys = incomingApplicantsRaw.map(a => ({
            applNo: a.applNo,
            testTime: a.testTime ? a.testTime.split(',')[0] : null
        }));
        const incomingApplNos = [...new Set(incomingKeys.map(k => k.applNo))];
        const matchedApplicantDocs = await applicantSchema
            .find({ applNo: { $in: incomingApplNos } })
            .select("_id applNo");

        if (matchedApplicantDocs.length === 0) {
            logger.info("No matching applNo found. Upload allowed.", { incomingCount: incomingKeys.length });
            req.logGenerateDateTime = logGenerateDateTime;
            req.trackName = finalTrackName;
            return next();
        }

        const applNoToId = new Map(matchedApplicantDocs.map(a => [a.applNo, a._id]));

        const orConditions = incomingKeys
            .filter(k => applNoToId.has(k.applNo))
            .map(k => ({
                applicantId: applNoToId.get(k.applNo),
                testTime: k.testTime
            }));

        if (orConditions.length === 0) {
            logger.info("No matching applicant+testTime combination possible. Upload allowed.");
            req.logGenerateDateTime = logGenerateDateTime;
            req.trackName = finalTrackName;
            return next();
        }

        const matchedTests = await testSchema
            .find({ $or: orConditions })
            .select("applicantId testTime");

        logger.debug("Test comparison completed (applicantId + testTime, global)", {
            incomingCount: incomingKeys.length,
            matchedCount: matchedTests.length
        });

        if (matchedTests.length > 0) {
            logger.warn("Duplicate file detected (applNo + testTime match)", {
                matchedTests: matchedTests.map(t => ({
                    applicantId: t.applicantId,
                    testTime: t.testTime
                }))
            });
            fs.unlinkSync(filePath);
            return res.status(409).json({
                success: false,
                message: "This file already exists",
            });
        }

        logger.info("No duplicate (applNo + testTime) found. Upload allowed.", {
            incomingCount: incomingKeys.length
        });
        logger.info("============== Duplicate check ended ================");
        req.logGenerateDateTime = logGenerateDateTime;
        req.trackName = finalTrackName;
        next();

    } catch (error) {
        logger.error("Duplicate check middleware failed", {
            message: error.message,
            fileName: req.file?.originalname
        });

        return res.status(500).json({
            success: false,
            message: "Internal error while checking duplicate file"
        });
    }
}
export async function checkDulicateIssueReport(req, res, next) {
    logger.info("============== Duplicate check started for duplicate report ================");
    try {
        let { issues = [] } = req.body;

        if (typeof issues === 'string') {
            try {
                issues = JSON.parse(issues);
            } catch (parseErr) {
                logger.warn(`Failed to parse issues JSON: ${parseErr.message}`);
                const err = new Error("Invalid issues format — expected JSON array");
                err.statusCode = 400;
                return next(err);
            }
        }

        if (!Array.isArray(issues) || issues.length === 0) {
            req.body.issues = [];
            return next();
        }
        req.body.issues = issues;
        const { rtoCode, date } = req.body;
        const applicantNos = [...new Set(issues.map(issue => issue.applicant_no))];
        logger.debug(`Unique applicant numbers extracted: ${JSON.stringify(applicantNos)}`);

        // Resolve applicant_no -> applicantId
        const applicants = await applicantSchema.find({
            applNo: { $in: applicantNos }
        }).select('_id applNo').lean();

        const applicantIdMap = applicants.reduce((acc, app) => {
            acc[app.applNo] = app._id;
            return acc;
        }, {});
        const applicantIds = applicants.map(a => a._id);

        // Fetch ALL test records for these applicants
        const tests = await testSchema.find({
            applicantId: { $in: applicantIds }
        }).select('applicantId trackName startTime').lean();

        // applicantId -> [ { trackName, startTime },
        const testsByApplicant = tests.reduce((acc, t) => {
            const key = t.applicantId.toString();
            if (!acc[key]) acc[key] = [];
            acc[key].push({ trackName: t.trackName, startTime: t.startTime });
            return acc;
        }, {});

        // ---- Existing issues for same rtoCode+date ----
        const existingTestReports = await testReportSchema.find({
            rtoCode, date
        }).select('_id').lean();
        const existingTestReportIds = existingTestReports.map(tr => tr._id);

        // so we can only key existing DB issues by applicant_no here — see caveat below.
        const existingIssues = existingTestReportIds.length
            ? await testIssueReportSchema.find({
                testReportId: { $in: existingTestReportIds },
                applicant_no: { $in: applicantNos }
            }).select('applicant_no').lean()
            : [];

        const existingApplNoSet = new Set(existingIssues.map(e => e.applicant_no));
        logger.debug(`Applicants with existing issues for ${rtoCode}/${date}: ${[...existingApplNoSet]}`);

        const seenKeys = new Set();
        const duplicateApplNos = [];

        for (const issue of issues) {
            const applicantId = applicantIdMap[issue.applicant_no];

            if (!applicantId) {
                logger.warn(`Applicant not found for applicant_no: ${issue.applicant_no}`);
                continue;
            }

            const incomingTracks = issue.formation_group?.tracks || [];
            const applicantTests = testsByApplicant[applicantId.toString()] || [];

            // (track is used ONLY to pick the right test_logs doc — not part of the key itself)
            const normTrack = (t) => (t || '').toString().trim().toLowerCase();
            const matchedTest = applicantTests.find(t =>
                incomingTracks.some(track => normTrack(track) === normTrack(t.trackName))
            ) || applicantTests[0];

            const resolvedTrackName = matchedTest?.trackName || incomingTracks[0] || null;
            const resolvedStartTime = matchedTest?.startTime || null;

            logger.debug(
                `Applicant ${issue.applicant_no} -> track: ${resolvedTrackName}, startTime: ${resolvedStartTime}`
            );

            // ---- Unique key = applicantId + test_time ----
            const uniqueKey = `${applicantId}_${resolvedStartTime}`;

            const isDuplicateInRequest = seenKeys.has(uniqueKey);
            const isDuplicateInDb = existingApplNoSet.has(issue.applicant_no);

            if (isDuplicateInRequest || isDuplicateInDb) {
                logger.warn(
                    `Duplicate detected for applicant_no: ${issue.applicant_no}, test_time: ${resolvedStartTime} ` +
                    `(${isDuplicateInDb ? 'already exists in DB' : 'duplicated within request'})`
                );
                duplicateApplNos.push(issue.applicant_no);
            }
            seenKeys.add(uniqueKey);

            // Attach resolved fields for downstream use
            issue.applicantId = applicantId;
            issue.track_name = resolvedTrackName;
            issue.test_time = resolvedStartTime;
        }

        if (duplicateApplNos.length > 0) {
            logger.warn(`Duplicate issue entries detected: ${duplicateApplNos.join(', ')}`);
            const err = new Error(
                `Report has already been created for the applicant: ${duplicateApplNos.join(', ')}`
            );
            err.statusCode = 409;
            return next(err);
        }

        logger.info(`Duplicate validation completed successfully. Processed ${issues.length} issue(s)`);
        req.body.issues = issues;
        logger.info("============== Duplicate issue check completed successfully ================");

        next();
    } catch (error) {
        console.log(error);
        logger.error("Duplicate issues check middleware failed", {
            message: error.message,
        });
        return res.status(500).json({
            success: false,
            message: "Internal error while checking duplicate issue"
        });
    }
}
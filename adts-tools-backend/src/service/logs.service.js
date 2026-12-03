import { handleFileUpload } from "../config/storage.js";
import {
} from "../extraction-helper/index.js";
import { setLogger } from "../logger/logs.js";
import { addFileToQueue, waitForJobResult } from "../queue/logQueue.js";
import {
    applicantSchema,
    cameraDetectionSchema,
    logFileSchema,
    testSchema,
    uploadJob
} from "../schema/test.schema.js";
import { streamFiles } from "../streaming/stream.js";
const logger = setLogger()
import fs from "fs"
import path from "path";
import dotenv from "dotenv"
import { testIssueReportSchema, testReportSchema } from "../schema/testReport.schema.js";
import { attachThumbnailsToDetections, extractRawLogSegmentLive, processAndSortTests, timeMatches, timeMatchesHHMMSS } from "../utils/helper.js";
dotenv.config()

export async function uploadLogs(data) {
    const { trackName, rtoCode, file } = data;
    const storageType = process.env.STORAGE_TYPE
    logger.info(`STORAGE TYPE: ${storageType}`)

    let azureFileContent = null;
    let finalFilePath = file.path;
    let finalUrl = null;
    let uploadFailed = false;
    if (storageType === "azure") {
        try {
            azureFileContent = fs.readFileSync(file.path, "utf-8");

            const { fileName, filePath, url } = await handleFileUpload(file);
            finalUrl = url;
            finalFilePath = null;
            if (file.path && fs.existsSync(file.path)) {
                fs.unlinkSync(file.path);
                logger.info(`Local temp file deleted after Azure upload: ${file.path}`);
            }

        } catch (azureError) {
            logger.error(`Azure upload failed, falling back to local: ${azureError.message}`);
            uploadFailed = true;
            finalUrl = null;
            finalFilePath = file.path;
            azureFileContent = fs.readFileSync(file.path, "utf-8");
        }
    } else {
        const { fileName, filePath, url } = await handleFileUpload(file);
        finalFilePath = filePath;
        finalUrl = url;
    }

    const job = await addFileToQueue({
        file,
        fileName: file.originalname,
        filePath: finalFilePath,
        azureFileContent,
        url: finalUrl,
        rtoCode,
        trackName
    });

    logger.debug(`Job queued successfully | JobId: ${job.jobId}`);
    const result = await waitForJobResult(job.jobId);
    return result
}

// ==================== Helpers for OLD data fallback (no testId) ====================
function extractFirstTimestamp(detectionsText) {
    if (!detectionsText) return null;
    const match = detectionsText.match(/\|\s*\d+\s*\|\s*\d+\s*\|\s*(\d{2}:\d{2}:\d{2})/);
    return match ? match[1] : null;
}

function timeToSeconds(hhmmss) {
    if (!hhmmss) return null;
    const [h, m, s] = hhmmss.split(':').map(Number);
    return h * 3600 + m * 60 + s;
}

export async function getCamSourseByQuerys(applicant_no, camSource, requestedTestTime) {
    try {
        logger.info(`Fetching Detection Logs | Applicant: ${applicant_no} | Cameras: ${camSource} | TestTime: ${requestedTestTime}`);

        const applicant = await applicantSchema.findOne({ applNo: applicant_no });
        if (!applicant) {
            const err = new Error(`Applicant ${applicant_no} not found`);
            err.statusCode = 404;
            throw err;
        }

        const camSourceArray = camSource
            .split(',')
            .map(cam => cam.trim())
            .filter(cam => cam.length > 0);

        if (camSourceArray.length === 0) {
            const err = new Error("At least one valid camera source is required");
            err.statusCode = 400;
            throw err;
        }

        let tests = await testSchema
            .find({ applicantId: applicant._id })
            .select("_id startTime testTime")
            .sort({ createdAt: -1 });

        if (tests.length === 0) {
            const err = new Error(`No test found for Applicant ${applicant_no}`);
            err.statusCode = 404;
            throw err;
        }
        tests = processAndSortTests(tests);
        // ==================== RESOLVE matched test(s) ====================
        let matchedTests;
        if (requestedTestTime) {
            matchedTests = tests.filter(t =>
                timeMatchesHHMMSS(t.startTime, requestedTestTime) ||
                timeMatchesHHMMSS(t.testTime, requestedTestTime)
            );
            if (matchedTests.length === 0) {
                const err = new Error(`No test found for Applicant ${applicant_no} at testTime ${requestedTestTime}`);
                err.statusCode = 404;
                throw err;
            }
        } else {
            const finalTest = tests.find(t => t.isFinalTest) || tests[tests.length - 1];
            matchedTests = [finalTest];
            logger.debug(`No testTime given, defaulting to latest test attempt`, { applicant_no, matchedTestId: matchedTests[0]._id });
        }

        const matchedTest = matchedTests[0];
        const resolvedStartTime = matchedTest.startTime || matchedTest.testTime || null;
        const matchedTestSeconds = timeToSeconds(matchedTest.startTime) ?? timeToSeconds(matchedTest.testTime);

        // ==================== ATTEMPT 1: testId based (NEW data) ====================
        let detections = await cameraDetectionSchema.find({
            applicantId: applicant._id,
            camSource: { $in: camSourceArray },
            testId: matchedTest._id
        })
            .select("camSource testId createdAt detections totalDetections rejectedCount acceptedCount")
            .sort({ createdAt: -1 })
            .lean();

        // ==================== ATTEMPT 2: FALLBACK for OLD data ====================
        if (!detections || detections.length === 0) {
            logger.debug(`No testId-linked detections found, falling back to createdAt batch matching`, {
                applicant_no,
                matchedTestId: matchedTest._id
            });

            const linkedSiblingDocs = await cameraDetectionSchema.find({
                applicantId: applicant._id,
                testId: matchedTest._id
            }).select("createdAt").lean();

            if (linkedSiblingDocs.length > 0) {
                const batchCreatedAt = linkedSiblingDocs[0].createdAt;
                const BATCH_TOLERANCE_MS = 5000;

                const rawDetections = await cameraDetectionSchema.find({
                    applicantId: applicant._id,
                    camSource: { $in: camSourceArray },
                    testId: null
                })
                    .select("camSource createdAt detections totalDetections rejectedCount acceptedCount")
                    .lean();

                detections = rawDetections.filter(doc => {
                    const diffMs = Math.abs(new Date(doc.createdAt).getTime() - new Date(batchCreatedAt).getTime());
                    return diffMs <= BATCH_TOLERANCE_MS;
                });

                const seen = new Set();
                detections = detections.filter(doc => {
                    const fingerprint = `${doc.camSource}_${doc.totalDetections}_${doc.rejectedCount}_${doc.acceptedCount}`;
                    if (seen.has(fingerprint)) return false;
                    seen.add(fingerprint);
                    return true;
                });
            }

            if (!detections || detections.length === 0) {
                const rawDetections = await cameraDetectionSchema.find({
                    applicantId: applicant._id,
                    camSource: { $in: camSourceArray },
                    testId: null
                })
                    .select("camSource createdAt detections totalDetections rejectedCount acceptedCount")
                    .lean();

                const TOLERANCE_SECONDS = 300;
                detections = rawDetections.filter(doc => {
                    const ts = extractFirstTimestamp(doc.detections);
                    const tsSeconds = timeToSeconds(ts);
                    if (tsSeconds === null || matchedTestSeconds === null) return false;
                    return Math.abs(tsSeconds - matchedTestSeconds) <= TOLERANCE_SECONDS;
                });

                const seen = new Set();
                detections = detections.filter(doc => {
                    const fingerprint = `${doc.camSource}_${doc.totalDetections}_${doc.rejectedCount}_${doc.acceptedCount}`;
                    if (seen.has(fingerprint)) return false;
                    seen.add(fingerprint);
                    return true;
                });
            }
        }

        if (!detections || detections.length === 0) {
            const err = new Error(`No detection data found for cameras: ${camSourceArray.join(', ')} at testTime ${requestedTestTime || resolvedStartTime}`);
            err.statusCode = 404;
            throw err;
        }

        const detectionsWithThumbnails = await attachThumbnailsToDetections(detections, applicant, applicant_no);
        return {
            applicant: {
                applNo: applicant.applNo,
                name: applicant.name,
                category: applicant.category,
                testDate: applicant.testDate,
                startTime: resolvedStartTime,
                testTime: matchedTest.testTime
            },
            detections: detectionsWithThumbnails
        };
    } catch (error) {
        throw error;
    }
}
// ===================================================== API for get user test via applicant id  =====================================
export async function getTestViaApplNo(applNo, { testDate, testTime }) {
    try {
        logger.info(`Fetching test data for Applicant: ${applNo} | testDate: ${testDate || 'N/A'} | testTime: ${testTime || 'N/A'}`);

        const applicant = await applicantSchema
            .findOne({ applNo })
            .populate('logFileId');

        if (!applicant) {
            logger.warn(`Applicant not found | ApplNo: ${applNo}`);
            const err = new Error(`No Applicant found with applicant No: ${applNo}`);
            err.statusCode = 404;
            throw err;
        }

        logger.debug(`Applicant found | ID: ${applicant._id}`);

        if (testDate && applicant.testDate && applicant.testDate !== testDate) {
            logger.warn(`testDate mismatch, ignoring filter | ApplNo: ${applNo} | Given: ${testDate} | Stored: ${applicant.testDate}`);
        }

        const filePath = applicant.logFileId?.filePath || null;

        let tests = await testSchema
            .find({ applicantId: applicant._id })
            .select("-rawLogs -__v -rawLogExtract")
            .sort({ createdAt: -1 });

        if (tests.length === 0) {
            const err = new Error(`No test found for Applicant ${applNo}`);
            err.statusCode = 404;
            throw err;
        }

        if (testTime) {
            const matchedTests = tests.filter(t =>
                timeMatchesHHMMSS(t.startTime, testTime) ||
                timeMatchesHHMMSS(t.testTime, testTime)
            );

            if (matchedTests.length === 0) {
                logger.warn(`No test found matching testTime | ApplNo: ${applNo} | testTime: ${testTime}`);
                const err = new Error(`No test found for Applicant ${applNo} at testTime ${testTime}`);
                err.statusCode = 404;
                throw err;
            }

            matchedTests.sort((a, b) => {
                if (a.startTime && !b.startTime) return -1;
                if (!a.startTime && b.startTime) return 1;
                return 0;
            });

            tests = matchedTests;
        }

        // ==================== CAMERA DETECTIONS — testId based + null-testId fallback ====================
        const testIds = tests.map(t => t._id);

        let cameraDetections = await cameraDetectionSchema
            .find({
                applicantId: applicant._id,
                testId: { $in: testIds }
            })
            .select("-__v")
            .sort({ createdAt: -1 })
            .lean();

        const nullTestIdDocs = await cameraDetectionSchema
            .find({
                applicantId: applicant._id,
                testId: null
            })
            .select("-__v")
            .lean();

        if (nullTestIdDocs.length > 0) {
            for (const test of tests) {
                const linkedSiblings = cameraDetections.filter(d => String(d.testId) === String(test._id));
                let matchedNullDocs = [];

                if (linkedSiblings.length > 0) {
                    const batchCreatedAt = linkedSiblings[0].createdAt;
                    const BATCH_TOLERANCE_MS = 5000;
                    matchedNullDocs = nullTestIdDocs.filter(doc =>
                        Math.abs(new Date(doc.createdAt).getTime() - new Date(batchCreatedAt).getTime()) <= BATCH_TOLERANCE_MS
                    );
                } else {
                    const testSeconds = timeToSeconds(test.startTime) ?? timeToSeconds(test.testTime);
                    const TOLERANCE_SECONDS = 300;
                    matchedNullDocs = nullTestIdDocs.filter(doc => {
                        const ts = extractFirstTimestamp(doc.detections);
                        const tsSeconds = timeToSeconds(ts);
                        if (tsSeconds === null || testSeconds === null) return false;
                        return Math.abs(tsSeconds - testSeconds) <= TOLERANCE_SECONDS;
                    });
                }

                cameraDetections.push(...matchedNullDocs);
            }

            const seen = new Set();
            cameraDetections = cameraDetections.filter(doc => {
                const fingerprint = `${doc.camSource}_${doc.totalDetections}_${doc.rejectedCount}_${doc.acceptedCount}_${doc.createdAt}`;
                if (seen.has(fingerprint)) return false;
                seen.add(fingerprint);
                return true;
            });
        }

        const getTestTimestampSeconds = (test) => {
            const timeStr = test.startTime || test.testTime;
            if (!timeStr) return 0;

            // Format check (HH:MM:SS)
            const parts = String(timeStr).trim().split(':');
            if (parts.length === 3) {
                const h = parseInt(parts[0], 10);
                const m = parseInt(parts[1], 10);
                const s = parseInt(parts[2], 10);
                if (!isNaN(h) && !isNaN(m) && !isNaN(s)) {
                    return (h * 3600) + (m * 60) + s;
                }
            }

            return 0;
        };
        tests.sort((a, b) => getTestTimestampSeconds(a) - getTestTimestampSeconds(b));

        const totalTestsCount = tests.length;
        const transformedTests = tests.map((test, index) => {
            const testObj = test.toObject ? test.toObject() : test;

            return {
                ...testObj,
                attemptNumber: index + 1,        // 1st Attempt = 1, 2nd Attempt = 2...
                totalTestAttempts: totalTestsCount, // Total Tests = N
                isFinalTest: index === totalTestsCount - 1
            };
        });

        logger.info(`Test data retrieved successfully | Applicant: ${applNo} | Tests: ${tests.length} | Camera Detections: ${cameraDetections.length}`);

        return {
            success: true,
            data: [{
                applicant: {
                    _id: applicant._id,
                    applNo: applicant.applNo,
                    name: applicant.name,
                    rtoCode: applicant.rtoCode,
                    cardHex: applicant.cardHex,
                    cardNumber: applicant.cardNumber,
                    category: applicant.category,
                    testDate: applicant.testDate,
                    cleaned_track_line: applicant.cleaned_track_line,
                    track_line: applicant.track_line,
                    selfLine: applicant.selfLine
                },
                totalTests: transformedTests.length,
                tests: transformedTests,
                cameraDetections: cameraDetections
            }]
        };

    } catch (error) {
        console.log(error);

        console.error("Error in getTestViaApplNo:", error.message);
        throw error;
    }
}
export async function getRawTest(applicant_no, requestedTestTime) {
    try {
        logger.debug(`Fetching raw test data for Applicant: ${applicant_no}`);
        const applicant = await applicantSchema.findOne({ applNo: applicant_no }).lean();

        if (!applicant) {
            logger.warn(`Applicant not found | ApplNo: ${applicant_no}`);
            const err = new Error(`No applicant found with applNo: ${applicant_no}`);
            err.statusCode = 404;
            throw err;
        }
        logger.debug(`Applicant found | ID: ${applicant._id}`);

        let tests = await testSchema.find({
            applicantId: applicant._id
        })
            .select("startTime endTime trackName testTime isPass rawLogPath applicantId")
            .lean();

        if (!tests.length) {
            logger.warn(`No tests found | ApplNo: ${applicant_no}`);
            return { tests: [] };
        }

        tests = processAndSortTests(tests);

        if (requestedTestTime) {
            console.log(`[DEBUG] Filtering by requestedTestTime: "${requestedTestTime}"`);

            const matchedTests = tests.filter(t => {
                const startMatch = timeMatches(t.startTime, requestedTestTime);
                const testTimeMatch = timeMatches(t.testTime, requestedTestTime);
                console.log(`[DEBUG] Test ID: ${t._id} | DB startTime: "${t.startTime}" | DB testTime: "${t.testTime}" | Match: ${startMatch || testTimeMatch}`);
                return startMatch || testTimeMatch;
            });

            if (matchedTests.length > 0) {
                tests = matchedTests;
            } else {
                logger.warn(`No direct time match found for ${requestedTestTime}. Falling back to all applicant tests.`);
            }
            logger.debug(`Narrowed to ${tests.length} test matching requested testTime`, { requestedTestTime });
        } else {
            const finalTest = tests.find(t => t.isFinalTest) || tests[tests.length - 1];
            tests = [finalTest];
            logger.debug(`No requested TestTime provided, defaulting to final test`, { applicant_no, matchedTestId: finalTest._id });
        }

        const transformedTests = [];
        for (const test of tests) {
            const testObj = { ...test };
            let rawLogs = null;
            let downloadUrl = null;
            let exactFile = null;

            // 1. Primary Lookup via test-specific rawLogPath (correct per-track/per-attempt file)
            if (test.rawLogPath) {
                exactFile = await logFileSchema
                    .findOne({ originalFileName: test.rawLogPath })
                    .select('filePath fileUrl originalFileName')
                    .lean();

                if (exactFile) {
                    logger.info(`Exact file matched via test.rawLogPath | Track: ${test.trackName} | File: ${exactFile.originalFileName}`);
                }
            }

            // 2. Fallback Lookup via applicant.logFileId (only if test-specific lookup failed)
            if (!exactFile && applicant.logFileId) {
                exactFile = await logFileSchema
                    .findOne({ _id: applicant.logFileId })
                    .select('filePath fileUrl originalFileName')
                    .lean();

                if (exactFile) {
                    logger.warn(`Fallback file matched via applicant.logFileId | Track: ${test.trackName} | File: ${exactFile.originalFileName}`);
                }
            }

            // 3. Extract Raw Log Segment
            if (exactFile) {
                const fp = exactFile.filePath || exactFile.fileUrl;

                try {
                    const segment = await extractRawLogSegmentLive(fp, applicant_no, test.startTime, test.testTime);
                    if (segment) {
                        rawLogs = segment;
                        if (exactFile.fileUrl) {
                            downloadUrl = exactFile.fileUrl;
                        } else if (exactFile.filePath) {
                            const normalizedPath = exactFile.filePath.replace(/\\/g, '/').replace(/^\/+/, '');
                            downloadUrl = `/${normalizedPath}`;
                        }
                    } else {
                        logger.warn(`File found (${exactFile.originalFileName}), but extractRawLogSegmentLive returned null for startTime: ${test.startTime}`);
                    }
                } catch (e) {
                    logger.error(`Error in extractRawLogSegmentLive for file ${exactFile.originalFileName}: ${e.message}`);
                }
            } else {
                logger.warn(`No LogFile document found for test.rawLogPath (${test.rawLogPath}) or applicant.logFileId (${applicant.logFileId})`);
            }

            testObj.rawLogs = rawLogs;
            testObj.downloadUrl = downloadUrl;
            transformedTests.push(testObj);
        }

        logger.info(`Raw tests fetched | Applicant: ${applicant_no} | Tests Returned: ${transformedTests.length}`);
        return { tests: transformedTests };

    } catch (error) {
        console.error("[getRawTest Error]", error);
        throw error;
    }
}
//--------------------------------- fetch result via rto code,track name and date -------------------------------
export async function getLogsWithFilters(filters = {}, version = 'v2') {
    const { rtoCode, trackName, date } = filters;
    logger.info(`Fetching Logs with Filter | RTO: ${rtoCode} | Track: ${trackName} | Date: ${date}`);
    const query = {};

    if (date) {
        query.logGenerateDateTime = {
            $regex: `^${date.replace(/-/g, '-')}`,
            $options: 'i'
        };
    }
    if (rtoCode) {
        query.rtoCode = rtoCode.toUpperCase();
    }
    if (trackName) {
        query.trackName = {
            $regex: trackName,
            $options: 'i'
        };
    }

    const logs = await logFileSchema.find(query)
        .sort({ logGenerateDateTime: -1, createdAt: -1 })
        .lean()
        .select("selfLine logGenerateDateTime rtoCode trackName fileName buildVersion");

    if (logs.length === 0) {
         return {
            success: false,
            message: "No data found matching the applied filters",
            data: [],
        };
       
    }

    logger.info(`Found ${logs.length} log files`);
    const logDetailsMap = logs.reduce((acc, log) => {
        acc[log._id.toString()] = {
            trackName: log.trackName || null,
            buildVersion: log.buildVersion || null
        };
        return acc;
    }, {});

    const logIds = logs.map(log => log._id);

    const applicants = await applicantSchema.find({
        logFileId: { $in: logIds }
    }).lean().select("_id applNo logFileId name testDate cleaned_track_line track_line selfLine buildVersion");

    if (applicants.length === 0) {
        logger.warn(`No applicants found for ${logs.length} logs`);
        return {
            success: false,
            message: "No applicants found for the matching logs",
            data: [],
        };
    }
    logger.debug(`Found ${applicants.length} applicants`);

    const applicantIds = applicants.map(app => app._id);
    let formattedData;

    //  track-aware queries
    const testQuery = { applicantId: { $in: applicantIds } };
    const camQuery = { applicantId: { $in: applicantIds } };

    if (trackName) {
        testQuery.trackName = { $regex: trackName, $options: 'i' };
        camQuery.trackName = { $regex: trackName, $options: 'i' };
    }

    const [cameraDetections, testData] = await Promise.all([
        cameraDetectionSchema.find(camQuery)
            .lean().select("applicantId camSource"),

        testSchema.find(testQuery)
            .lean().select("applicantId startTime testTime trackName buildVersion")
    ]);

    const rawTestsByApplicant = testData.reduce((acc, t) => {
        if (!t.applicantId) return acc;
        const key = t.applicantId.toString();
        if (!acc[key]) acc[key] = [];
        acc[key].push(t);
        return acc;
    }, {});

    const testsByApplicant = {};
    Object.keys(rawTestsByApplicant).forEach(appId => {
        testsByApplicant[appId] = processAndSortTests(rawTestsByApplicant[appId]);
    });

    const logTrackMap = logs.reduce((acc, log) => {
        acc[log._id.toString()] = log.trackName || null;
        return acc;
    }, {});

    if (version === 'v1') {
        const camSourceMap = cameraDetections.reduce((acc, c) => {
            const key = c.applicantId.toString();
            if (!acc[key]) acc[key] = new Set();
            if (c.camSource) {
                acc[key].add(c.camSource);
            }
            return acc;
        }, {});

        Object.keys(camSourceMap).forEach(key => {
            camSourceMap[key] = Array.from(camSourceMap[key]);
        });

        const applicantsMap = applicants.reduce((acc, app) => {
            const key = app.logFileId.toString();
            if (!acc[key]) acc[key] = [];

            const appIdStr = app._id.toString();
            const applicantTests = testsByApplicant[appIdStr];

            const parentLog = logDetailsMap[key] || {};
            const baseBuildVersion = app.buildVersion || parentLog.buildVersion || null;

            const baseFields = {
                applicant_number: app.applNo,
                name: app.name || null,
                testDate: app.testDate || null,
                camSource: camSourceMap[appIdStr] || [],
                cleaned_track_line: app.cleaned_track_line,
                track_line: app.track_line,
                selfLine: app.selfLine
            };

            if (applicantTests && applicantTests.length > 0) {
                for (const t of applicantTests) {
                    acc[key].push({
                        ...baseFields,
                        trackName: t.trackName || logTrackMap[key] || "UNKNOWN",
                        buildVersion: t.buildVersion || baseBuildVersion,
                        startTime: t.startTime || t.testTime,
                        testAttemptNumber: t.testAttemptNumber,
                        totalTestAttempts: t.totalTestAttempts,
                        isFinalTest: t.isFinalTest
                    });
                }
            } else if (!trackName) {
                acc[key].push({
                    ...baseFields,
                    trackName: logTrackMap[key] || "UNKNOWN",
                    startTime: null,
                    buildVersion: baseBuildVersion,
                    testAttemptNumber: 1,
                    totalTestAttempts: 1,
                    isFinalTest: true
                });
            }
            return acc;
        }, {});
        formattedData = Object.values(applicantsMap).flat();
    } else {
        const applicantsMap = applicants.reduce((acc, app) => {
            const key = app.logFileId.toString();
            const appIdStr = app._id.toString();

            if (!acc[key]) {
                acc[key] = [];
            }
            const applicantTests = testsByApplicant[appIdStr];

            const baseFields = {
                applicant_number: app.applNo,
                name: app.name || null,
                testDate: app.testDate || null
            };

            if (applicantTests && applicantTests.length > 0) {
                for (const t of applicantTests) {
                    acc[key].push({
                        ...baseFields,
                        trackName: t.trackName || logTrackMap[key] || "UNKNOWN",
                        startTime: t.startTime || t.testTime,
                        testAttemptNumber: t.testAttemptNumber,
                        totalTestAttempts: t.totalTestAttempts,
                        isFinalTest: t.isFinalTest
                    });
                }
            } else if (!trackName) {
                acc[key].push({
                    ...baseFields,
                    trackName: logTrackMap[key] || "UNKNOWN",
                    startTime: null,
                    testAttemptNumber: 1,
                    totalTestAttempts: 1,
                    isFinalTest: true
                });
            }

            return acc;
        }, {});
        formattedData = Object.values(applicantsMap).flat();
    }

    return {
        success: true,
        data: formattedData
    };
}

// --------------------------------------------- Search API via applicant id -------------------------------
export async function searchApplicantsByApplNo(applNo) {
    try {
        if (!applNo || !applNo.trim()) {
            const err = new Error("Search query is required");
            err.statusCode = 400;
            throw err;
        }
        const query = applNo.trim();
        if (query.length < 3) {
            const err = new Error("Enter at least 3 characters to search");
            err.statusCode = 400;
            throw err;
        }

        logger.info(`Searching applicants | Query: ${query}`);

        // or allowing regex injection from user input
        const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        const applicants = await applicantSchema
            .find({ applNo: { $regex: escapedQuery, $options: 'i' } })
            .select('_id applNo name testDate')
            .populate({
                path: "logFileId",
                select: "trackName rtoCode"
            })
            .sort({ testDate: -1 })
            .lean();

        logger.debug(`Search matches found: ${applicants.length} | Query: ${query}`);
        const data = applicants.map(app => ({
            applNo: app.applNo,
            name: app.name,
            testDate: app.testDate,
            rtoCode: app.logFileId?.rtoCode,
            trackName: app.logFileId?.trackName
        }));
        return {
            success: true,
            count: applicants.length,
            data: data
        };

    } catch (error) {
        logger.error(`Error in searchApplicantsByApplNo | Query: ${applNo}`, error.message);
        throw error;
    }
}
export async function updatePinStatus(applicant_no, logFileId, isPinned) {
    if (!applicant_no && !logFileId) {
        const err = new Error("Either applicant_no or logFileId is required");
        err.statusCode = 400;
        throw err;
    }

    const logFileIds = new Set();
    let cascadedCount = 0;

    if (logFileId) {
        const targetFile = await logFileSchema.findById(logFileId);

        if (!targetFile) {
            const err = new Error("Log file not found");
            err.statusCode = 404;
            throw err;
        }

        logFileIds.add(logFileId.toString());

        let cascadeFilter = {};
        if (targetFile.testReportId) {
            cascadeFilter = { testReportId: targetFile.testReportId };
        } else if (targetFile.testIssueReportId) {
            cascadeFilter = { testIssueReportId: targetFile.testIssueReportId };
        }

        if (Object.keys(cascadeFilter).length > 0) {
            const cascadedFiles = await logFileSchema.find(cascadeFilter).select('_id').lean();
            cascadedFiles.forEach(lf => logFileIds.add(lf._id.toString()));
            cascadedCount = cascadedFiles.length;
        }
    }

    if (applicant_no) {
        const applicant = await applicantSchema.findOne({ applNo: applicant_no }).lean();

        if (applicant) {
            const tests = await testSchema.find({ applicantId: applicant._id })
                .select('rawLogPath')
                .lean();

            const sessionLogFileNames = [...new Set(tests.map(t => t.rawLogPath).filter(Boolean))];

            if (sessionLogFileNames.length > 0) {
                const sessionLogFiles = await logFileSchema.find({
                    originalFileName: { $in: sessionLogFileNames }
                }).select('_id').lean();

                sessionLogFiles.forEach(lf => logFileIds.add(lf._id.toString()));
            }
        } else {
            logger.warn(`Applicant ${applicant_no} not found while pinning`);
        }

        const issues = await testIssueReportSchema.find({ applicant_no })
            .select('testReportId _id')
            .lean();

        const testReportIds = [...new Set(issues.map(i => i.testReportId?.toString()).filter(Boolean))];
        const testIssueReportIds = [...new Set(issues.map(i => i._id?.toString()).filter(Boolean))];

        if (testReportIds.length > 0 || testIssueReportIds.length > 0) {
            const linkedFiles = await logFileSchema.find({
                $or: [
                    ...(testReportIds.length > 0 ? [{ testReportId: { $in: testReportIds } }] : []),
                    ...(testIssueReportIds.length > 0 ? [{ testIssueReportId: { $in: testIssueReportIds } }] : [])
                ]
            }).select('_id').lean();

            linkedFiles.forEach(lf => logFileIds.add(lf._id.toString()));

            if (linkedFiles.length > 0) {
                cascadedCount += linkedFiles.length;
            }
        }
    }

    if (cascadedCount === 0 && applicant_no) {
        const applNoFiles = await logFileSchema.find({
            originalFileName: new RegExp(`^${applicant_no}_`)
        }).select('_id').lean();

        applNoFiles.forEach(lf => logFileIds.add(lf._id.toString()));

        logger.debug(`Fallback (old data) applied | Applicant: ${applicant_no} | Matched via filename prefix: ${applNoFiles.length}`);
    }

    if (logFileIds.size === 0) {
        logger.warn(`No files found to update | Applicant: ${applicant_no} | LogFileId: ${logFileId}`);
        return {
            success: true,
            updatedCount: 0,
            isPinned
        };
    }

    const result = await logFileSchema.updateMany(
        { _id: { $in: Array.from(logFileIds) } },
        { $set: { isPinned } }
    );

    logger.info(`Pin status updated | Applicant: ${applicant_no} | LogFileId: ${logFileId || 'none'} | Files matched: ${logFileIds.size} | Files modified: ${result.modifiedCount} | isPinned: ${isPinned}`);

    return {
        success: true,
        updatedCount: result.modifiedCount,
        isPinned
    };
}


export async function getApplicantAllFiles(applicant_no) {
    const applicant = await applicantSchema.findOne({ applNo: applicant_no }).lean();
    if (!applicant) {
        const err = new Error(`Applicant ${applicant_no} not found`);
        err.statusCode = 404;
        throw err;
    }

    const logFileIds = new Set();
    let sessionLogDocs = [];
    let issueUploadDocs = [];

    const tests = await testSchema.find({ applicantId: applicant._id })
        .select('rawLogPath startTime')
        .lean();

    const sessionLogFileNames = [...new Set(tests.map(t => t.rawLogPath).filter(Boolean))];

    if (sessionLogFileNames.length > 0) {
        sessionLogDocs = await logFileSchema.find({
            originalFileName: { $in: sessionLogFileNames }
        }).lean();

        sessionLogDocs.forEach(lf => logFileIds.add(lf._id.toString()));
    }

    const issues = await testIssueReportSchema.find({ applicant_no })
        .select('testReportId testIssueReportId')
        .lean();

    const testReportIds = [...new Set(issues.map(i => i.testReportId?.toString()).filter(Boolean))];
    const testIssueReportIds = [...new Set(issues.map(i => i._id?.toString()).filter(Boolean))];

    if (testReportIds.length > 0 || testIssueReportIds.length > 0) {
        issueUploadDocs = await logFileSchema.find({
            $or: [
                ...(testReportIds.length > 0 ? [{ testReportId: { $in: testReportIds } }] : []),
                ...(testIssueReportIds.length > 0 ? [{ testIssueReportId: { $in: testIssueReportIds } }] : [])
            ]
        }).lean();

        issueUploadDocs.forEach(lf => logFileIds.add(lf._id.toString()));
    }

    if (issueUploadDocs.length === 0) {
        const fallbackDocs = await logFileSchema.find({
            originalFileName: new RegExp(`^${applicant_no}_`)
        }).lean();

        fallbackDocs.forEach(lf => logFileIds.add(lf._id.toString()));
        issueUploadDocs = fallbackDocs;

        logger.debug(`Fallback (old data) applied for fetch | Applicant: ${applicant_no} | Matched via filename prefix: ${fallbackDocs.length}`);
    }

    const allFiles = await logFileSchema.find({
        _id: { $in: Array.from(logFileIds) }
    })
        .select('-selfLine -buildDate -buildVersion -logGenerateDateTime  -isDeleted')
        .lean()

    logger.info(`Files fetched | Applicant: ${applicant_no} | Total: ${allFiles.length} (Session log: ${sessionLogDocs.length}, Issue uploads: ${issueUploadDocs.length})`);

    return {
        applicant: {
            applNo: applicant.applNo,
            name: applicant.name
        },
        totalFiles: allFiles.length,
        sessionLogFiles: sessionLogDocs.map(lf => ({
            _id: lf._id,
            fileName: lf.originalFileName,
            storage: lf.fileUrl ? 'azure' : (lf.filePath ? 'local' : 'deleted'),
            isPinned: lf.isPinned,
            isDeleted: lf.isDeleted,
            uploadedAt: lf.createdAt
        })),
        issueUploadedFiles: issueUploadDocs.map(lf => ({
            _id: lf._id,
            fileName: lf.originalFileName,
            storage: lf.fileUrl ? 'azure' : (lf.filePath ? 'local' : 'deleted'),
            isPinned: lf.isPinned,
            isDeleted: lf.isDeleted,
            uploadedAt: lf.createdAt
        })),
        allFiles
    };
}


// =========================================================================== Delete api ==============================

function parseAzureBlobUrl(fileUrl) {
    try {
        const url = new URL(fileUrl);
        const parts = url.pathname.split('/').filter(Boolean);
        return { containerName: parts[0], blobName: parts.slice(1).join('/') };
    } catch {
        return null;
    }
}

async function deleteFromAzure(fileUrl, thumbnailUrl) {
    if (process.env.ENABLE_AZURE_DELETE !== 'true') {
        logger.warn(`Azure delete SKIPPED (ENABLE_AZURE_DELETE not true) | URL: ${fileUrl}`);
        return false;
    }
    try {
        const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
        const blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);
        const parsed = parseAzureBlobUrl(fileUrl);
        if (!parsed) return false;
        const containerClient = blobServiceClient.getContainerClient(parsed.containerName);
        await containerClient.getBlockBlobClient(parsed.blobName).deleteIfExists();
        logger.info(`Azure file deleted | Blob: ${parsed.blobName}`);

        if (thumbnailUrl) {
            const thumbParsed = parseAzureBlobUrl(thumbnailUrl);
            if (thumbParsed) {
                await containerClient.getBlockBlobClient(thumbParsed.blobName).deleteIfExists();
            }
        }
        return true;
    } catch (error) {
        logger.error(`Azure delete failed | URL: ${fileUrl} | Error: ${error.message}`);
        return false;
    }
}

async function deleteFromLocal(filePath) {
    try {
        const fullPath = path.join(process.cwd(), filePath.replace(/^\/+/, ''));
        if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
            logger.info(`File deleted | Path: ${fullPath}`);
        }
        const folderPath = path.dirname(fullPath);
        const thumbnailPath = path.join(folderPath, 'thumbnail.jpg');
        if (fs.existsSync(thumbnailPath)) fs.unlinkSync(thumbnailPath);

        if (fs.existsSync(folderPath)) {
            const remaining = fs.readdirSync(folderPath);
            if (remaining.length === 0) fs.rmdirSync(folderPath);
        }
        return true;
    } catch (err) {
        logger.error(`Local delete failed | Path: ${filePath} | Error: ${err.message}`);
        return false;
    }
}

async function deletePhysicalFile(doc) {
    if (doc.fileUrl) {
        return await deleteFromAzure(doc.fileUrl, doc.thumbnailUrl);
    } else if (doc.filePath) {
        return await deleteFromLocal(doc.filePath);
    }
    return true;
}

function buildDateFilter(date) {
    if (!date) return null;
    return { $regex: `^${date.replace(/-/g, '-')}`, $options: 'i' };
}

export async function deleteApplicantCompletely(applicant_no, { force = false, date = null } = {}) {
    if (!applicant_no) {
        const err = new Error("applicant_no is required");
        err.statusCode = 400;
        throw err;
    }

    const applicant = await applicantSchema.findOne({ applNo: applicant_no }).lean();
    if (!applicant) {
        const err = new Error(`Applicant ${applicant_no} not found`);
        err.statusCode = 404;
        throw err;
    }

    // ==================== Step 1: applicant attempts ====================
    const allTests = await testSchema.find({ applicantId: applicant._id })
        .select('_id rawLogPath').lean();

    // ==================== Step 2: applicant issues ====================
    const allIssues = await testIssueReportSchema.find({ applicant_no })
        .select('_id testReportId').lean();
    const allTestReportIds = [...new Set(allIssues.map(i => i.testReportId?.toString()).filter(Boolean))];

    // ==================== Step 3: saare candidate log files (session + linked + fallback) ====================
    const sessionLogFileNames = [...new Set(allTests.map(t => t.rawLogPath).filter(Boolean))];

    let sessionLogFiles = [];
    if (sessionLogFileNames.length > 0) {
        sessionLogFiles = await logFileSchema.find({
            originalFileName: { $in: sessionLogFileNames }
        }).lean();
    }

    let linkedLogFiles = [];
    if (allTestReportIds.length > 0 || allIssues.length > 0) {
        linkedLogFiles = await logFileSchema.find({
            $or: [
                ...(allTestReportIds.length > 0 ? [{ testReportId: { $in: allTestReportIds } }] : []),
                ...(allIssues.length > 0 ? [{ testIssueReportId: { $in: allIssues.map(i => i._id) } }] : [])
            ]
        }).lean();
    }

    const fallbackLogFiles = await logFileSchema.find({
        originalFileName: new RegExp(`^${applicant_no}_`)
    }).lean();

    const logFileMap = new Map();
    [...sessionLogFiles, ...linkedLogFiles, ...fallbackLogFiles].forEach(lf => logFileMap.set(lf._id.toString(), lf));
    let allLogFiles = Array.from(logFileMap.values());

    // ==================== 🔥 DATE FILTER APPLY YAHAN ====================
    const dateFilter = buildDateFilter(date);
    if (dateFilter) {
        allLogFiles = allLogFiles.filter(lf =>
            lf.logGenerateDateTime && new RegExp(`^${date.replace(/-/g, '-')}`, 'i').test(lf.logGenerateDateTime)
        );
        if (allLogFiles.length === 0) {
            const err = new Error(`No data found for applicant ${applicant_no} on date ${date}`);
            err.statusCode = 404;
            throw err;
        }
    }
    const matchedLogFileNames = new Set(allLogFiles.map(lf => lf.originalFileName));
    const tests = date
        ? allTests.filter(t => t.rawLogPath && matchedLogFileNames.has(t.rawLogPath))
        : allTests;
    const testIds = tests.map(t => t._id);

    let issues = allIssues;
    let testReportIds = allTestReportIds;
    if (date) {
        let reports = [];
        if (allTestReportIds.length > 0) {
            reports = await testReportSchema.find({
                _id: { $in: allTestReportIds },
                date: dateFilter  
            }).select('_id').lean();
        }
        const matchedReportIds = new Set(reports.map(r => r._id.toString()));
        issues = allIssues.filter(i => i.testReportId && matchedReportIds.has(i.testReportId.toString()));
        testReportIds = [...matchedReportIds];
    }
    const issueIds = issues.map(i => i._id);

    // ==================== Step 6: uploadJob (videos/images/zip) ====================
    let relatedJobs = [];
    if (testReportIds.length > 0) {
        relatedJobs = await uploadJob.find({
            testReportId: { $in: testReportIds }
        }).lean();
    }
    let fallbackJobs = await uploadJob.find({
        fileName: new RegExp(`^${applicant_no}_`)
    }).lean();
    if (dateFilter) {
        fallbackJobs = fallbackJobs.filter(j =>
            j.createdAt && new Date(j.createdAt).toISOString().startsWith(date)
        );
    }

    const jobMap = new Map();
    [...relatedJobs, ...fallbackJobs].forEach(j => jobMap.set(j._id.toString(), j));
    const allJobs = Array.from(jobMap.values());

    // ==================== SAFETY CHECK: pinned files ====================
    const pinnedFiles = allLogFiles.filter(lf => lf.isPinned);
    if (pinnedFiles.length > 0 && !force) {
        const err = new Error(
            `Cannot delete — ${pinnedFiles.length} pinned file(s) found: ${pinnedFiles.map(f => f.originalFileName).join(', ')}. Pass force:true to override.`
        );
        err.statusCode = 409;
        throw err;
    }

    logger.info(`Purging applicant ${applicant_no}${date ? ' | Date: ' + date : ''} | LogFiles: ${allLogFiles.length} | UploadJobs: ${allJobs.length} | Tests: ${testIds.length} | Issues: ${issueIds.length}${force && pinnedFiles.length > 0 ? ' | FORCE DELETING ' + pinnedFiles.length + ' PINNED FILE(S)' : ''}`);

    // ==================== Delete physical files ====================
    let deletedFileCount = 0;
    for (const job of allJobs) {
        const ok = await deletePhysicalFile(job);
        if (ok) deletedFileCount++;
    }
    for (const lf of allLogFiles) {
        const ok = await deletePhysicalFile(lf);
        if (ok) deletedFileCount++;
    }

    // ==================== Delete DB records (sirf matched scope) ====================
    const results = {};

    results.cameraDetections = testIds.length > 0
        ? (await cameraDetectionSchema.deleteMany({ testId: { $in: testIds } })).deletedCount
        : 0;

    results.tests = testIds.length > 0
        ? (await testSchema.deleteMany({ _id: { $in: testIds } })).deletedCount
        : 0;

    results.uploadJobs = allJobs.length > 0
        ? (await uploadJob.deleteMany({ _id: { $in: allJobs.map(j => j._id) } })).deletedCount
        : 0;

    results.logFiles = allLogFiles.length > 0
        ? (await logFileSchema.deleteMany({ _id: { $in: allLogFiles.map(lf => lf._id) } })).deletedCount
        : 0;

    results.issues = issueIds.length > 0
        ? (await testIssueReportSchema.deleteMany({ _id: { $in: issueIds } })).deletedCount
        : 0;

    // ==================== Applicant document ko sirf tab delete karo jab uski koi date-baahar wali test na bachi ho ====================
    const remainingTestsCount = date
        ? await testSchema.countDocuments({ applicantId: applicant._id })
        : 0;

    if (!date || remainingTestsCount === 0) {
        results.applicant = (await applicantSchema.deleteOne({ _id: applicant._id })).deletedCount;
    } else {
        results.applicant = 0;
        logger.info(`Applicant ${applicant_no} record kept — ${remainingTestsCount} test(s) still exist for other date(s)`);

        // Agar applicant.logFileId array hai (naye schema ke hisaab se),
        // toh sirf date-matched logFileIds ko usme se remove karo, poora applicant nahi
        const deletedLogFileIds = allLogFiles.map(lf => lf._id);
        await applicantSchema.updateOne(
            { _id: applicant._id },
            { $pull: { logFileId: { $in: deletedLogFileIds } } }
        );
    }

    logger.info(`Applicant purge complete | Applicant: ${applicant_no} | Physical files deleted: ${deletedFileCount} | DB records: ${JSON.stringify(results)}`);

    return {
        success: true,
        applicant_no,
        date: date || 'all',
        physicalFilesDeleted: deletedFileCount,
        dbRecordsDeleted: results
    };
}

export async function deleteByRtoCodeAndDate(rtoCode, date, { force = false } = {}) {
    if (!rtoCode) {
        const err = new Error("rtoCode is required");
        err.statusCode = 400;
        throw err;
    }
    if (!date) {
        const err = new Error("date is required");
        err.statusCode = 400;
        throw err;
    }

    // ==================== Step 1: rtoCode + date se matching saari logFiles dhundo ====================
    const rtoMatchedLogFiles = await logFileSchema.find({ rtoCode }).lean();

    const allLogFiles = rtoMatchedLogFiles.filter(lf =>
        lf.logGenerateDateTime && new RegExp(`^${date}`, 'i').test(lf.logGenerateDateTime)
    );

    console.log("aa--",allLogFiles);
    
    if (allLogFiles.length === 0) {
        const err = new Error(`No log files found for RTO ${rtoCode} on date ${date}`);
        err.statusCode = 404;
        throw err;
    }

    const logFileIds = allLogFiles.map(lf => lf._id);
    const matchedLogFileNames = allLogFiles.map(lf => lf.originalFileName);

    // ==================== Step 2: In files se linked tests nikalo (saare applicants ke) ====================
    const tests = await testSchema.find({
        rawLogPath: { $in: matchedLogFileNames }
    }).select('_id applicantId rawLogPath').lean();

    const testIds = tests.map(t => t._id);
    const applicantIds = [...new Set(tests.map(t => t.applicantId?.toString()).filter(Boolean))];

    // ==================== Step 3: Applicant docs nikalo (naam/applNo prefix ke liye chahiye) ====================
    const applicants = applicantIds.length > 0
        ? await applicantSchema.find({ _id: { $in: applicantIds } }).select('_id applNo logFileId').lean()
        : [];
    const applicantNos = applicants.map(a => a.applNo);

    const testReportIds = [...new Set(allLogFiles.map(lf => lf.testReportId?.toString()).filter(Boolean))];
    const testIssueReportIds = [...new Set(allLogFiles.map(lf => lf.testIssueReportId?.toString()).filter(Boolean))];

    let issues = [];
    if (applicantNos.length > 0 || testReportIds.length > 0 || testIssueReportIds.length > 0) {
        issues = await testIssueReportSchema.find({
            $or: [
                ...(applicantNos.length > 0 ? [{ applicant_no: { $in: applicantNos } }] : []),
                ...(testReportIds.length > 0 ? [{ testReportId: { $in: testReportIds } }] : []),
                ...(testIssueReportIds.length > 0 ? [{ _id: { $in: testIssueReportIds } }] : [])
            ]
        }).select('_id testReportId').lean();
    }
    const issueIds = issues.map(i => i._id);

    let relatedJobs = [];
    if (testReportIds.length > 0) {
        relatedJobs = await uploadJob.find({
            testReportId: { $in: testReportIds }
        }).lean();
    }

    let fallbackJobs = [];
    if (applicantNos.length > 0) {
        fallbackJobs = await uploadJob.find({
            $or: applicantNos.map(no => ({ fileName: new RegExp(`^${no}_`) }))
        }).lean();
        // date-scoped rakho, warna galti se doosre dates ke jobs bhi delete ho jaayenge
        fallbackJobs = fallbackJobs.filter(j =>
            j.createdAt && new Date(j.createdAt).toISOString().startsWith(date)
        );
    }

    const jobMap = new Map();
    [...relatedJobs, ...fallbackJobs].forEach(j => jobMap.set(j._id.toString(), j));
    const allJobs = Array.from(jobMap.values());

    // ==================== SAFETY CHECK: pinned files ====================
    const pinnedFiles = allLogFiles.filter(lf => lf.isPinned);
    if (pinnedFiles.length > 0 && !force) {
        const err = new Error(
            `Cannot delete — ${pinnedFiles.length} pinned file(s) found: ${pinnedFiles.map(f => f.originalFileName).join(', ')}. Pass force:true to override.`
        );
        err.statusCode = 409;
        throw err;
    }

    logger.info(`Bulk purge started | RTO: ${rtoCode} | Date: ${date} | Applicants affected: ${applicantIds.length} | LogFiles: ${allLogFiles.length} | UploadJobs: ${allJobs.length} | Tests: ${testIds.length} | Issues: ${issueIds.length}${force && pinnedFiles.length > 0 ? ' | FORCE DELETING ' + pinnedFiles.length + ' PINNED FILE(S)' : ''}`);

    // ==================== Delete physical files ====================
    let deletedFileCount = 0;
    for (const job of allJobs) {
        const ok = await deletePhysicalFile(job);
        if (ok) deletedFileCount++;
    }
    for (const lf of allLogFiles) {
        const ok = await deletePhysicalFile(lf);
        if (ok) deletedFileCount++;
    }

    // ==================== Delete DB records ====================
    const results = {};

    results.cameraDetections = testIds.length > 0
        ? (await cameraDetectionSchema.deleteMany({ testId: { $in: testIds } })).deletedCount
        : 0;

    results.tests = testIds.length > 0
        ? (await testSchema.deleteMany({ _id: { $in: testIds } })).deletedCount
        : 0;

    results.uploadJobs = allJobs.length > 0
        ? (await uploadJob.deleteMany({ _id: { $in: allJobs.map(j => j._id) } })).deletedCount
        : 0;

    results.logFiles = allLogFiles.length > 0
        ? (await logFileSchema.deleteMany({ _id: { $in: logFileIds } })).deletedCount
        : 0;

    results.issues = issueIds.length > 0
        ? (await testIssueReportSchema.deleteMany({ _id: { $in: issueIds } })).deletedCount
        : 0;

    // ==================== Har applicant ke liye: agar koi test hi nahi bacha (kisi bhi date ka), toh applicant document bhi delete karo ====================
    let applicantsDeleted = 0;
    let applicantsKept = 0;
    for (const applicant of applicants) {
        const remainingTestsCount = await testSchema.countDocuments({ applicantId: applicant._id });

        if (remainingTestsCount === 0) {
            await applicantSchema.deleteOne({ _id: applicant._id });
            applicantsDeleted++;
        } else {
            applicantsKept++;
            // Agar applicant.logFileId array field hai, toh delete hui files usse pull kar do
            await applicantSchema.updateOne(
                { _id: applicant._id },
                { $pull: { logFileId: { $in: logFileIds } } }
            );
            logger.info(`Applicant ${applicant.applNo} record kept — ${remainingTestsCount} test(s) still exist for other date(s)/RTO(s)`);
        }
    }
    results.applicants = applicantsDeleted;

    logger.info(`Bulk purge complete | RTO: ${rtoCode} | Date: ${date} | Applicants deleted: ${applicantsDeleted} | Applicants kept: ${applicantsKept} | Physical files deleted: ${deletedFileCount} | DB records: ${JSON.stringify(results)}`);

    return {
        success: true,
        rtoCode,
        date,
        applicantsAffected: applicantIds.length,
        physicalFilesDeleted: deletedFileCount,
        dbRecordsDeleted: results
    };
}
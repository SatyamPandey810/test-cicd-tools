import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import EventEmitter from "events";
import { applicantSchema, cameraDetectionSchema, logFileSchema, testSchema, uploadJob } from "../schema/test.schema.js";
import { addJobToQueue, processNext, startWorker } from "../worker/main.js";
import { saveRawContentToFile } from "../extraction-helper/rawToFile.js";
import { testIssueReportSchema, testReportSchema } from "../schema/testReport.schema.js";
import { resultEmitter } from "../config/emmiter.js";
import { setLogger } from "../logger/logs.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logger = setLogger()
import { v4 as uuidv4 } from 'uuid';
import { uploadToAzure } from "../config/azure.js";
import { generateThumbnail } from "../logsAndVideo-processer/videoProcessor.js";
import { recomputeTotalAttempts } from "../utils/helper.js";
// ================= STATE =================
const pendingQueue = [];
// ================= ADD TO QUEUE =================
const MAX_QUEUE_SIZE = 50;
// ================================= Log file queue ===================
export async function addFileToQueue({ file, fileName, filePath, azureFileContent, url, rtoCode, trackName }) {
    if (pendingQueue.length >= MAX_QUEUE_SIZE) {
        throw new Error("Server is busy. Please try again later.");
    }
    const lowerName = fileName.toLowerCase();
    let uploadType;
    if (lowerName.endsWith(".zip")) {
        uploadType = "zip";
    } else if (/\.log/i.test(lowerName)) {
        uploadType = "log";
    } else {
        uploadType = "file";
    }
    const jobId = uuidv4();
    const job = await uploadJob.create({
        jobId,
        fileName: fileName,
        filePath,
        fileUrl: url,
        filePath,
        fileType: file.mimetype,
        status: "pending",
        progress: 0,
        uploadType,
        rtoCode,
        trackName
    });
    const jobWithContent = {
        ...job.toObject(),
        azureFileContent,
        uploadType
    };
    logger.info(`Job Created | JobId: ${jobId} | File: ${fileName}`);
    addJobToQueue(jobWithContent, rtoCode, trackName);
    return job;
}
// ================================= Raw file queue =============
export async function addRawLogToQueue(rawData) {
    if (pendingQueue.length >= MAX_QUEUE_SIZE) {
        throw new Error("Server is busy. Please try again later.");
    }

    const { file_name, rawContent, rto_code, track_name } = rawData;

    if (!file_name || !rawContent) {
        throw new Error("file_name and rawContent are required");
    }
    logger.info(`Raw Upload Request | File: ${file_name}`);

    const jobId = uuidv4();
    const rawFilePath = await saveRawContentToFile(file_name, rawContent, track_name, rto_code);
    const job = await uploadJob.create({
        jobId,
        fileName: file_name,
        fileType: file.mimetype,
        filePath: rawFilePath,
        status: "pending",
        progress: 0,
        startedAt: new Date(),
        uploadType: "raw",
    });
    job.rawContent = rawContent;
    logger.info(`Raw Job Created | JobId: ${jobId} | Path: ${rawFilePath}`);
    addJobToQueue(job);
    return job;
}

// ================================ Video and other file queue ==============
export async function addVideoToQueue(data) {
    const { file, fileName, url, filePath, ...metadata } = data;
    const jobId = uuidv4();
    const storageType = process.env.STORAGE_TYPE;

    const ext = file.originalname.split('.').pop().toLowerCase();
    const getUploadType = (ext) => {
        if (['mp4', 'avi', 'mov', 'mkv', 'wmv', 'flv', 'webm'].includes(ext)) return "video";
        if (['log', 'txt', 'text'].includes(ext)) return "log";
        if (['zip'].includes(ext)) return "zip";
        return "file";
    };
    const uploadType = getUploadType(ext);
    const isVideo = uploadType === "video";

    let finalFilePath = file.path;
    let finalUrl = null;
    let finalThumbnailPath = null;
    let finalThumbnailUrl = null;

    if (storageType === "azure") {
        try {
            if (isVideo && file.path) {
                try {
                    const absoluteFilePath = path.resolve(file.path);
                    const uploadDir = path.dirname(absoluteFilePath);
                    await generateThumbnail(absoluteFilePath, uploadDir, jobId);
                    const thumbPath = path.join(uploadDir, 'thumbnail.jpg');
                    if (fs.existsSync(thumbPath)) {
                        finalThumbnailPath = thumbPath;
                        logger.info(`Thumbnail generated | Job: ${jobId}`);
                    }
                } catch (thumbErr) {
                    logger.warn(`Thumbnail generation failed | Job: ${jobId} | ${thumbErr.message}`);
                }

                const videoFolder = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

                if (finalThumbnailPath) {
                    const thumbBlobPath = `videosFile/${videoFolder}/thumbnail.jpg`;
                    const thumbFile = {
                        path: finalThumbnailPath,
                        originalname: 'thumbnail.jpg',
                        mimetype: 'image/jpeg',
                        filename: `${jobId}-thumbnail.jpg`
                    };
                    const thumbUploaded = await uploadToAzure(thumbFile, thumbBlobPath);
                    finalThumbnailUrl = thumbUploaded.url;
                    finalThumbnailPath = null;
                    logger.info(`Thumbnail uploaded to Azure | Job: ${jobId}`);
                }

                const videoBlobPath = `videosFile/${videoFolder}/${file.filename || file.originalname}`;
                const uploaded = await uploadToAzure(file, videoBlobPath);
                finalFilePath = null;
                finalUrl = uploaded.url;

            } else {
                const uploaded = await uploadToAzure(file);
                finalFilePath = null;
                finalUrl = uploaded.url;
                logger.info(`Non-video uploaded to Azure | Job: ${jobId} | File: ${file.originalname}`);
            }

        } catch (azureError) {
            logger.error(`Azure upload failed, keeping local | ${azureError.message}`);
            finalFilePath = file.path;  // fallback
            finalUrl = null;
        }

    } else {
        if (isVideo && file.path) {
            try {
                const absoluteFilePath = path.resolve(file.path);
                const uploadDir = path.dirname(absoluteFilePath);
                await generateThumbnail(absoluteFilePath, uploadDir, jobId);
                const thumbPath = path.join(uploadDir, 'thumbnail.jpg');
                if (fs.existsSync(thumbPath)) {
                    finalThumbnailPath = thumbPath;
                    logger.info(`Thumbnail generated locally | Job: ${jobId}`);
                }
            } catch (thumbErr) {
                logger.warn(`Thumbnail generation failed | Job: ${jobId} | ${thumbErr.message}`);
            }
        }
        finalFilePath = file.path;
        finalUrl = null;
    }

    const job = await uploadJob.create({
        jobId,
        originalFileName: file.originalname,
        fileName: fileName || file.originalname,
        filePath: finalFilePath,
        fileUrl: finalUrl,
        thumbnailPath: finalThumbnailPath,
        thumbnailUrl: finalThumbnailUrl,
        fileType: file.mimetype,
        uploadType,
        status: "pending",
        progress: 0,
        startedAt: new Date(),
        ...metadata
    });

    const queueJob = {
        ...job.toObject(),
        filePath: finalFilePath,
        fileUrl: finalUrl,
        thumbnailPath: finalThumbnailPath,
        thumbnailUrl: finalThumbnailUrl,
        uploadType,
        userProvidedRtoCode: metadata.rtoCode,
        testReportId: metadata.testReportId,
        ...metadata
    };

    logger.info(`Job Created | JobId: ${jobId} | File: ${file.originalname} | Type: ${uploadType}`);
    addJobToQueue(queueJob);
    return job;
}
// ================= SUCCESS HANDLER =================
export async function handleSuccess(job, parsedData) {
    try {
        if (!parsedData) {
            throw new Error("Parsed data is empty");
        }

        let fileSize = 0;
        if (job.filePath && typeof job.filePath === 'string') {
            try {
                const isLocalPath = !job.filePath.startsWith("http");
                if (isLocalPath) {
                    fileSize = fs.statSync(job.filePath).size;
                }
            } catch (e) {
                logger.warn(`Could not get file size for: ${job.filePath}`);
            }
        }

        const finalRtoCode = job.userProvidedRtoCode ||
            parsedData.rtoCode ||
            parsedData.applicants?.[0]?.rtoCode;

        const finalTrackName = job.userProvidedTrackName ||
            parsedData.trackName ||
            parsedData.finalTrackName;
        const logFile = await logFileSchema.create({
            originalFileName: job.fileName,
            fileName: job.fileName,
            filePath: job.fileUrl ? null : (job.filePath || null),
            fileUrl: job.fileUrl || null,
            thumbnailPath: job.fileUrl ? null : (job.thumbnailPath || null),
            thumbnailUrl: job.thumbnailUrl || null,
            fileSize: fileSize,
            buildVersion: parsedData.buildVersion,
            buildDate: parsedData.buildDate,
            logGenerateDateTime: parsedData.logGenerateDateTime,
            rtoCode: finalRtoCode,
            trackName: finalTrackName,
            testReportId: job.testReportId || null,
            testIssueReportId: job.testIssueReportId || null,
        });

        logger.info(`LogFile Created | ID: ${logFile._id} | Job: ${job.jobId}`);
        const bulkCameraDetections = [];
        if (parsedData.applicants && Array.isArray(parsedData.applicants)) {

            for (const appl of parsedData.applicants) {
                const applicant = await applicantSchema.findOneAndUpdate(
                    { applNo: appl.applNo },
                    {
                        $addToSet: { logFileId: logFile._id },  
                        $set: {
                            applNo: appl.applNo,
                            name: appl.name,
                            rtoCode: appl.rtoCode || job.rtoCode,
                            cardHex: appl.cardHex,
                            cardNumber: appl.cardNumber,
                            category: appl.category,
                            testDate: appl.testDate,
                            cleaned_track_line: appl.cleanedTrackLines,
                            track_line: appl.trackLine,
                            selfLine: parsedData.selfLine,
                        }
                    },
                    { upsert: true, returnDocument: "after" }
                );
                const tests = appl.tests || (appl.test ? [appl.test] : []);
                // const lastTest = tests[tests.length - 1];
                logger.info(`[DEBUG] Applicant ${appl.applNo} | Test Count: ${tests.length}`);
                for (const testEntry of tests) {
                    if (!testEntry) continue;
                    const hasStartTime = Boolean(testEntry.startTime);
                    const hasTestTime = Boolean(testEntry.testTime);

                    if (!hasStartTime && !hasTestTime) {
                        logger.warn(`Skipping incomplete test entry for ${appl.applNo} — no startTime and no testTime`);
                        continue;
                    }
                    const matchKey = hasStartTime
                        ? {
                            applicantId: applicant._id,
                            startTime: testEntry.startTime,
                            endTime: testEntry.endTime || null,
                            testTime: testEntry.testTime || null
                        }
                        : {
                            applicantId: applicant._id,
                            testTime: testEntry.testTime
                        };

                    const setFields = hasStartTime
                        ? {
                            cleaned_track_line: testEntry.cleanedTrackLines,
                            applicantId: applicant._id,
                            trackName: parsedData.trackName || job.trackName,
                            startTime: testEntry.startTime || null,
                            endTime: testEntry.endTime || null,
                            duration: testEntry.duration || 0,
                            testTime: testEntry.testTime,
                            isPass: testEntry.isPass ?? false,
                            tsv: testEntry.tsv ?? false,
                            stdDirection: testEntry.stdDirection ?? false,
                            rollback: testEntry.rollback ?? false,
                            attemptedTest: testEntry.attemptedTest ?? false,
                            improperTest: testEntry.improperTest ?? false,
                            forwardCount: testEntry.forwardCount || 0,
                            reverseCount: testEntry.reverseCount || 0,
                            kerbCount: testEntry.kerbCount || 0,
                            haltCount: testEntry.haltCount || 0,
                            rollbackInches: testEntry.rollbackInches || "0",
                            formationType: testEntry.formationType || parsedData.trackName || job.trackName,
                            image: testEntry.image || null,
                            rawLogPath: testEntry.rawLogPath || null,
                        }
                        : {
                            applicantId: applicant._id,
                            testTime: testEntry.testTime,
                            trackName: null,
                            startTime: null,
                            endTime: null,
                            duration: null,
                            cleaned_track_line: null,
                            isPass: null,
                            tsv: null,
                            stdDirection: null,
                            rollback: null,
                            attemptedTest: null,
                            improperTest: null,
                            forwardCount: null,
                            reverseCount: null,
                            kerbCount: null,
                            haltCount: null,
                            rollbackInches: null,
                            formationType: null,
                            image: null,
                            rawLogPath: null,
                        };

                    const savedTest = await testSchema.findOneAndUpdate(
                        matchKey,
                        { $set: setFields },
                        { upsert: true, returnDocument: "after" }
                    );
                    if (testEntry.cameras && Object.keys(testEntry.cameras).length > 0) {
                        for (const [camSource, cameraData] of Object.entries(testEntry.cameras)) {
                            if (!cameraData?.detections) continue;
                            bulkCameraDetections.push({
                                applicantId: applicant._id,
                                testId: savedTest._id,
                                applNo: appl.applNo,
                                trackName: parsedData.trackName || job.trackName,
                                camSource,
                                detections: cameraData.detections,
                                totalDetections: cameraData.totalDetections ?? 0,
                                rejectedCount: cameraData.rejectedCount ?? 0,
                                acceptedCount: cameraData.acceptedCount ?? 0
                            });
                        }
                    }
                }
                await recomputeTotalAttempts(applicant._id);
            }

            if (bulkCameraDetections.length > 0) {
                await cameraDetectionSchema.insertMany(bulkCameraDetections, { ordered: false });
                logger.info(`Inserted ${bulkCameraDetections.length} camera detections for job ${job.jobId}`);
            }
        }

        // ==================== TEST REPORT + ISSUES ====================
        const reportData = job.reportData || parsedData.reportData || {
            rtoCode: job.userProvidedRtoCode || job.rtoCode,
            date: job.date,
            lmvTest: job.lmvTest,
            twTest: job.twTest,
            issues: (() => {
                try {
                    return typeof job.issues === 'string' ? JSON.parse(job.issues) : (job.issues || []);
                } catch (e) {
                    return [];
                }
            })()
        };
        if (job.testReportId) {
            await testReportSchema.findByIdAndUpdate(job.testReportId, {
                $set: { logFileId: logFile._id }
            });
        }
        const durationFormatted = parsedData.duration?.durationFormatted ?? parsedData.duration?.video?.durationFormatted ?? null;
        await uploadJob.updateOne(
            { jobId: job.jobId },
            {
                status: "completed",
                progress: 100,
                logFileId: logFile._id,
                videoDuration: durationFormatted,
                testReportId: job.testReportId,
                completedAt: new Date()
            }
        );
        const formattedData = {
            selfLine: parsedData.selfLine || "",
            applicant_data: (parsedData.applicants || []).map(appl => ({
                applicant_number: appl.applNo,
                camSource: appl.cameras ? Array.from(appl.cameras.keys()) : []
            }))
        };

        resultEmitter.emit(`job_completed_${job.jobId}`, {
            success: true,
            data: [formattedData]
        });

        logger.info(`Job Fully Completed | JobId: ${job.jobId} | Type: ${job.uploadType}`);

    } catch (error) {
        console.log(error);
        logger.error(`[handleSuccess Error] Job: ${job.jobId}`, error.message);
        await handleFailure(job, error.message);
    }
}



// ================= FAILURE HANDLER =================
export async function handleFailure(job, errorMessage) {
    try {
        await uploadJob.updateOne({ jobId: job.jobId }, { status: "failed", message: errorMessage, completedAt: new Date() });
        resultEmitter.emit(`job_completed_${job.jobId}`, { success: false, error: errorMessage });
        logger.error(`Job Failed | JobId: ${job.jobId} | Error: ${errorMessage}`);
    } catch (dbError) {
        logger.error(`Failed to update job status for ${job.jobId}`, dbError.message);
    }
}
// ================= Result  =================
export function waitForJobResult(jobId, timeoutMs = 120000) {
    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            logger.warn(`Job Timeout | JobId: ${jobId}`);
            resolve({ success: false, error: "Processing timeout" });
        }, timeoutMs);

        const handler = (result) => {
            clearTimeout(timeout);
            logger.info(`Job Result Received | JobId: ${jobId} | Success: ${result.success}`);
            resolve(result);
        };

        resultEmitter.once(`job_completed_${jobId}`, handler);
    });
}
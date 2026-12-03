import path from "path"
import fs from "fs"
import cron from "node-cron"
import { BlobServiceClient } from '@azure/storage-blob';
import dotenv from "dotenv"
import { setLogger } from "../logger/logs.js";
import { logFileSchema, uploadJob } from "../schema/test.schema.js";
import { testReportSchema } from "../schema/testReport.schema.js";
// import { logFileSchema, uploadJob, testReportSchema, applicantSchema } from "../schema/test.schema.js";
dotenv.config()
const logger = setLogger()

function parseAzureBlobUrl(fileUrl) {
    try {
        const url = new URL(fileUrl)
        const parts = url.pathname.split('/').filter(Boolean)
        const containerName = parts[0]
        const blobName = parts.slice(1).join('/')

        return { containerName, blobName }
    } catch (error) {
        return null
    }
}

// async function deleteFromAzure(fileUrl, thumbnailUrl) {
//     if (process.env.ENABLE_AZURE_DELETE !== 'true') {
//         logger.warn(`Azure delete SKIPPED (ENABLE_AZURE_DELETE not true) | URL: ${fileUrl}`);
//         return false;
//     }

//     try {
//         const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
//         const blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);

//         const { containerName, blobName } = parseAzureBlobUrl(fileUrl);
//         const containerClient = blobServiceClient.getContainerClient(containerName);
//         await containerClient.getBlockBlobClient(blobName).delete();
//         logger.info(`Azure file deleted | Blob: ${blobName}`);

//         if (thumbnailUrl) {
//             const parsed = parseAzureBlobUrl(thumbnailUrl);
//             if (parsed) {
//                 await containerClient.getBlockBlobClient(parsed.blobName).deleteIfExists();
//                 logger.info(`Azure thumbnail deleted | Blob: ${parsed.blobName}`);
//             }
//         }

//         return true;

//     } catch (error) {
//         logger.error(`Azure delete failed | URL: ${fileUrl} | Error: ${error.message}`);
//         return false;
//     }
// }

async function deleteFromLocal(filePath) {
    try {
        const fullPath = path.join(process.cwd(), filePath.replace(/^\/+/, ''));

        logger.info(`Attempting delete | Path: ${fullPath}`);

        if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
            logger.info(`File deleted | Path: ${fullPath}`);
        } else {
            logger.warn(`File not found on disk | Path: ${fullPath}`);
        }

        const folderPath = path.dirname(fullPath);
        const thumbnailPath = path.join(folderPath, 'thumbnail.jpg');
        if (fs.existsSync(thumbnailPath)) {
            fs.unlinkSync(thumbnailPath);
            logger.info(`Thumbnail deleted | Path: ${thumbnailPath}`);
        }

        if (fs.existsSync(folderPath)) {
            const remaining = fs.readdirSync(folderPath);
            if (remaining.length === 0) {
                fs.rmdirSync(folderPath);
                logger.info(`Empty folder removed | Path: ${folderPath}`);
            } else {
                logger.info(`Folder not empty, skipping | Files remaining: ${remaining.length} | Path: ${folderPath}`);
            }
        }

        return true;
    } catch (err) {
        logger.error(`Local delete failed | Path: ${filePath} | Error: ${err.message}`);
        return false;
    }
}

// ==================== HELPER: applicant number filename se nikaalo ====================
function extractApplNoFromFileName(fileName) {
    if (!fileName) return null;
    const match = fileName.match(/^(\d+)_/);
    return match ? match[1] : null;
}

// ==================== HELPER: ek uploadJob file delete karo ====================
async function deleteUploadJobFile(job, storageType) {
    logger.info(`Deleting upload file | File: ${job.fileName} | JobId: ${job.jobId}`);

    let deleted = false;

    if (job.fileUrl) {
        deleted = await deleteFromAzure(job.fileUrl, job.thumbnailUrl);
    } else if (job.filePath) {
        deleted = await deleteFromLocal(job.filePath);
    } else {
        logger.warn(`No path found | JobId: ${job.jobId}`);
        deleted = true;
    }

    if (deleted) {
        await uploadJob.findByIdAndUpdate(job._id, {
            filePath: null,
            fileUrl: null,
            thumbnailPath: null,
            thumbnailUrl: null,
            status: 'deleted'
        });
        logger.info(`Upload job marked deleted | JobId: ${job.jobId}`);
    }

    return deleted;
}

// ==================== HELPER: ek logFile record delete karo ====================
async function deleteLogFileRecord(logFile, storageType) {
    logger.info(`Deleting log file | File: ${logFile.originalFileName} | ID: ${logFile._id}`);

    let deleted = false;

    if (logFile.fileUrl) {
        deleted = await deleteFromAzure(logFile.fileUrl, logFile.thumbnailUrl);
    } else if (logFile.filePath) {
        deleted = await deleteFromLocal(logFile.filePath);
    } else {
        deleted = true;
    }

    if (deleted) {
        await logFileSchema.findByIdAndUpdate(logFile._id, {
            isDeleted: true,
            filePath: null,
            fileUrl: null,
            thumbnailPath: null,
            thumbnailUrl: null,
        });
        logger.info(`Log file marked deleted | ID: ${logFile._id}`);
    }

    return deleted;
}

// ==================== storage report cron logs me print karo ====================
async function generateStorageReport() {
    logger.info('===== Storage Report Start =====');

    const allLogFiles = await logFileSchema.find({ isDeleted: { $ne: true } })
        .select('originalFileName filePath fileUrl createdAt isPinned rtoCode trackName')
        .lean();

    let localLogCount = 0;
    let azureLogCount = 0;

    for (const lf of allLogFiles) {
        const storage = lf.fileUrl ? 'azure' : (lf.filePath ? 'local' : 'unknown');
        if (storage === 'azure') azureLogCount++;
        if (storage === 'local') localLogCount++;

        logger.info(
            `[LOG FILE] ${lf.originalFileName} | Storage: ${storage} | Uploaded: ${lf.createdAt?.toISOString?.() || 'N/A'} | Pinned: ${lf.isPinned}`
        );
    }

    const allJobs = await uploadJob.find({ status: { $ne: 'deleted' } })
        .select('fileName filePath fileUrl createdAt jobId uploadType')
        .lean();

    let localJobCount = 0;
    let azureJobCount = 0;
    const azureCountByApplicant = {};

    for (const job of allJobs) {
        const storage = job.fileUrl ? 'azure' : (job.filePath ? 'local' : 'unknown');
        const applNo = extractApplNoFromFileName(job.fileName) || 'unknown';

        if (storage === 'azure') {
            azureJobCount++;
            azureCountByApplicant[applNo] = (azureCountByApplicant[applNo] || 0) + 1;
        }
        if (storage === 'local') localJobCount++;

        logger.info(
            `[UPLOAD] ${job.fileName} | Type: ${job.uploadType} | Applicant: ${applNo} | Storage: ${storage} | Uploaded: ${job.createdAt?.toISOString?.() || 'N/A'}`
        );
    }

    logger.info(`--- Summary ---`);
    logger.info(`Log Files: ${allLogFiles.length} (Local: ${localLogCount}, Azure: ${azureLogCount})`);
    logger.info(`Upload Jobs: ${allJobs.length} (Local: ${localJobCount}, Azure: ${azureJobCount})`);
    logger.info(`Total Azure files (all types): ${azureLogCount + azureJobCount}`);
    logger.info(`--- Azure files by applicant ---`);
    for (const [applNo, count] of Object.entries(azureCountByApplicant)) {
        logger.info(`  Applicant ${applNo}: ${count} Azure files`);
    }

    logger.info('===== Storage Report End =====');
}

export async function getApplicantFileSummary(applicant_no) {
    const applicant = await applicantSchema.findOne({ applNo: applicant_no }).lean();
    if (!applicant) {
        const err = new Error(`Applicant ${applicant_no} not found`);
        err.statusCode = 404;
        throw err;
    }

    const applNoJobs = await uploadJob.find({
        fileName: new RegExp(`^${applicant_no}_`)
    }).select('jobId fileName fileType filePath fileUrl createdAt status uploadType testReportId').lean();

    const testReportIds = [...new Set(
        applNoJobs.map(j => j.testReportId?.toString()).filter(Boolean)
    )];

    let reportLinkedJobs = [];
    if (testReportIds.length > 0) {
        reportLinkedJobs = await uploadJob.find({
            testReportId: { $in: testReportIds }
        }).select('jobId fileName fileType filePath fileUrl createdAt status uploadType testReportId').lean();
    }

    const jobMap = new Map();
    [...applNoJobs, ...reportLinkedJobs].forEach(j => jobMap.set(j.jobId, j));
    const allJobs = Array.from(jobMap.values());

    // Step 3: session log files (testSchema.rawLogPath se)
    const tests = await testSchema.find({ applicantId: applicant._id })
        .select('rawLogPath startTime totalAttempts')
        .lean();

    const logFileNames = [...new Set(tests.map(t => t.rawLogPath).filter(Boolean))];

    let sessionLogFiles = [];
    if (logFileNames.length > 0) {
        sessionLogFiles = await logFileSchema.find({
            originalFileName: { $in: logFileNames }
        }).select('originalFileName filePath fileUrl createdAt isPinned isDeleted').lean();
    }

    const countByType = {};
    const filesByType = {};

    for (const job of allJobs) {
        const cat = job.uploadType || 'other';   

        if (!countByType[cat]) countByType[cat] = 0;
        if (!filesByType[cat]) filesByType[cat] = [];

        countByType[cat]++;
        filesByType[cat].push({
            jobId: job.jobId,
            fileName: job.fileName,
            fileType: job.fileType,           // actual MIME type, DB se
            storage: job.fileUrl ? 'azure' : (job.filePath ? 'local' : 'deleted'),
            uploadedAt: job.createdAt,
            status: job.status
        });
    }

    logger.info(`File summary generated | Applicant: ${applicant_no} | Total uploadJob files: ${allJobs.length} | Session log files: ${sessionLogFiles.length}`);

    return {
        applicant: {
            applNo: applicant.applNo,
            name: applicant.name
        },
        totalTestAttempts: tests.length,
        sessionLogFiles: sessionLogFiles.map(lf => ({
            fileName: lf.originalFileName,
            storage: lf.fileUrl ? 'azure' : (lf.filePath ? 'local' : 'deleted'),
            uploadedAt: lf.createdAt,
            isPinned: lf.isPinned,
            isDeleted: lf.isDeleted
        })),
        totalFiles: allJobs.length,
        countByType,
        files: filesByType
    };
}

async function autoDeleteExpiredFiles() {
    logger.info('Auto Delete Cron Started');

    await generateStorageReport();

    const storageType = process.env.STORAGE_TYPE;
    const deleteDays = process.env.AUTO_DELETE_DAYS !== undefined
        ? parseInt(process.env.AUTO_DELETE_DAYS)
        : 15;

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - deleteDays);
    if (deleteDays === 0) cutoffDate.setHours(23, 59, 59, 999);

    logger.info(`Cutoff Date: ${cutoffDate.toISOString()} | Delete After: ${deleteDays} days`);

    // ==================== PART 1: standalone log files ====================
    const expiredLogFiles = await logFileSchema.find({
        isPinned: false,
        isDeleted: false,
        createdAt: { $lte: cutoffDate }
    }).lean();

    logger.info(`Found ${expiredLogFiles.length} expired standalone log files`);

    if (expiredLogFiles.length > 0) {
        const logFileIds = expiredLogFiles.map(f => f._id);

        const linkedJobs = await uploadJob.find({
            logFileId: { $in: logFileIds },
            $or: [
                { testReportId: null },
                { testReportId: { $exists: false } }
            ]
        }).lean();

        logger.info(`Total standalone jobs with logFileId: ${linkedJobs.length}`);

        for (const job of linkedJobs) {
            await deleteUploadJobFile(job, storageType);
        }

        for (const logFile of expiredLogFiles) {
            await deleteLogFileRecord(logFile, storageType);
        }
    }

    // ==================== PART 2: video/report-linked jobs, pinned-aware ====================
    const candidateVideoJobs = await uploadJob.find({
        testReportId: { $ne: null, $exists: true },
        status: { $ne: 'deleted' },
        createdAt: { $lte: cutoffDate }
    }).lean();

    logger.info(`Found ${candidateVideoJobs.length} candidate report-linked jobs past cutoff`);

    if (candidateVideoJobs.length > 0) {
        const testReportIds = [...new Set(
            candidateVideoJobs.map(j => j.testReportId?.toString()).filter(Boolean)
        )];

        // ---- FIX (pichli baar wala): seedha logFileSchema se testReportId ke through pinned check ----
        const relatedLogFiles = await logFileSchema.find({
            testReportId: { $in: testReportIds }
        }).select('testReportId isPinned').lean();

        const pinnedReportIds = new Set();
        for (const lf of relatedLogFiles) {
            if (lf.isPinned && lf.testReportId) {
                pinnedReportIds.add(lf.testReportId.toString());
            }
        }

        let deletedVideoCount = 0;
        let skippedPinnedCount = 0;

        for (const job of candidateVideoJobs) {
            const isPinned = pinnedReportIds.has(job.testReportId?.toString());

            if (isPinned) {
                skippedPinnedCount++;
                logger.debug(`Skipping pinned video | JobId: ${job.jobId} | File: ${job.fileName} | TestReportId: ${job.testReportId}`);
                continue;
            }

            const deleted = await deleteUploadJobFile(job, storageType);
            if (deleted) deletedVideoCount++;
        }

        logger.info(`Video cleanup done | Deleted: ${deletedVideoCount} | Skipped (pinned): ${skippedPinnedCount}`);
    }

    logger.info('Auto Delete Cron Completed');
}

export function startAutoDeleteCron() {
    const cronExpression = process.env.FILE_DELETE_CRON;
    const deleteDays = parseInt(process.env.AUTO_DELETE_DAYS)

    cron.schedule(cronExpression, async () => {
        try {
            await autoDeleteExpiredFiles();
        } catch (err) {
            logger.error(`Cron Job Failed | Error: ${err.message}`);
        }
    });

    logger.info(`Auto Delete Cron Scheduled | Expression: ${cronExpression} | Delete After: ${deleteDays} days`);
}
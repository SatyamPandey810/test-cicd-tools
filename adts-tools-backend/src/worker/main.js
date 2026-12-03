import { Worker } from "worker_threads";
import os from "os";
import { handleFailure, handleSuccess } from "../queue/logQueue.js";
import { setLogger } from "../logger/logs.js";
import dotenv from "dotenv"
dotenv.config()
let logger = setLogger()
let activeWorkers = 0;
const MAX_WORKERS = Math.max(1, Math.floor(os.cpus().length * 0.7));
const logQueue = [];
const videoQueue = [];
const processingJobs = new Map();

export function addJobToQueue(job) {
    if (job.uploadType?.toLowerCase() === "video") {
        logger.info(`Job Added to Video Queue: ${job.jobId} | File: ${job.fileName || job.originalName}`);
        videoQueue.push(job);
    } else {
        logger.info(`Job Added to Log Queue: ${job.jobId} | Type: ${job.uploadType} | File: ${job.fileName || job.originalName}`);
        logQueue.push(job);
    }
    processNext();
}

export function startWorker(job) {
    const workerPath = new URL("../worker/worker.js", import.meta.url);
    let workerData = {
        uploadType: (job.uploadType || "file").toLowerCase(),
        jobId: job.jobId,
    }
    switch (workerData.uploadType) {
        case "zip":
        case "video":
            workerData = {
                ...workerData,
                filePath: job.filePath,
                fileUrl: job.fileUrl,
                originalName: job.fileName,
                // videoDuration: job.videoDuration,
                // fps: job.fps                  
            };
            break;
        case "raw":
            workerData = {
                ...workerData,
                filePath: job.filePath,
                originalName: job.fileName,
                uploadType: (job.uploadType || "file").toLowerCase(),
                rawContent: job.rawContent,
                rtoCode: job.rtoCode,
                trackName: job.trackName
            };
            break;

        case "file":
        case "log":
            workerData = {
                ...workerData,
                filePath: job.filePath,
                originalName: job.fileName,
                uploadType: (job.uploadType || "file").toLowerCase(),
                azureFileContent: job.azureFileContent || job.file?.buffer?.toString("utf-8"),
                rtoCode: job.rtoCode,
                trackName: job.trackName,
                storageType: process.env.STORAGE_TYPE
            };
            // console.log("DEBUG azureFileContent length:", job.azureFileContent?.length);
            break;
    }
    logger.info(`Starting Worker | Job: ${job.jobId} | Type: ${workerData.uploadType} | File: ${job.fileName}`);

    const worker = new Worker(workerPath, {
        workerData
    });

    worker.on("message", async (msg) => {
        activeWorkers--;
        processingJobs.delete(job.jobId);
        if (msg.type === "success") {
            logger.info(` Job Success | Job: ${job.jobId} | Result Keys: ${msg.result ? Object.keys(msg.result).length : 0}`);
            await handleSuccess(job, msg.result);
        } else {
            logger.error(`Worker Reported Error | Job: ${job.jobId} | ${msg.error || 'Unknown error'}`);
            await handleFailure(job, msg.error || "Unknown error");
        }
        processNext();
    });

    worker.on("error", async (err) => {
        activeWorkers--;
        processingJobs.delete(job.jobId);
        logger.error(`Worker Thread Error | Job: ${job.jobId} | ${err.message}`);
        await handleFailure(job, err.message);
        processNext();
    });
    worker.on("exit", (code) => {
        if (code !== 0) {
            logger.error(`Worker Exited Abnormally | Job: ${job.jobId} | Exit Code: ${code}`);
        } else {
            logger.debug(`Worker Exited Normally | Job: ${job.jobId}`);
        }
    });
}

export function processNext() {
    while (activeWorkers < MAX_WORKERS) {
        let job = null;
        if (logQueue.length > 0) {
            job = logQueue.shift();
        } else if (videoQueue.length > 0) {
            job = videoQueue.shift();
        }
        if (!job) break;
        activeWorkers++;
        processingJobs.set(job.jobId, job);
        logger.info(`Processing Next Job | Job: ${job.jobId} | Type: ${job.uploadType} | Active Workers: ${activeWorkers}/${MAX_WORKERS}`);
        startWorker(job);
        if (activeWorkers === 0 && logQueue.length === 0 && videoQueue.length === 0) {
            logger.info("All queues are empty. Worker pool idle.");
        }
    }
}
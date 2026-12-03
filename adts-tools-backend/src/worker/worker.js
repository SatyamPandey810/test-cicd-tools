import { parentPort, workerData } from 'worker_threads';
import { setLogger } from '../logger/logs.js';
import { parseLogFile } from '../logsAndVideo-processer/logFileParser.js';
import { processVideoFile } from '../logsAndVideo-processer/videoProcessor.js';
import dotenv from "dotenv"
import fs from "fs"
dotenv.config()
let logger = setLogger()

async function processLogFile() {
    const {
        jobId,
        filePath,
        fileUrl,
        originalName,
        uploadType = "file",
        rawContent,
        rtoCode,
        trackName,
        azureFileContent,
        storageType = "local",
        skipParsing = false, 
        isUpdate = false     
    } = workerData;

    try {
        logger.info(`Worker started | Job: ${jobId} | Type: ${uploadType} | File: ${originalName}`); let result;
        // const storageType = process.env.STORAGE_TYPE
        const VIDEO_EXT_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv)$/i;
        const isVideoFile = VIDEO_EXT_REGEX.test(originalName) || uploadType.toLowerCase() === 'video';

        let effectiveType = uploadType.toLowerCase();

        if (isVideoFile) {
            effectiveType = "video";
        } else if (skipParsing || isUpdate) {
            effectiveType = "file";
        }
        switch (effectiveType) {
            // case "file":
            case "log":
            case "log":
                logger.info(`Processing Log File: ${originalName} | Storage: ${process.env.STORAGE_TYPE}`);

                let logContent = azureFileContent || rawContent || null;

                if (!filePath && !logContent && fileUrl) {
                    try {
                        logger.info(`Downloading Azure Log Content for Parsing via Fetch: ${fileUrl}`);
                        const response = await fetch(fileUrl);
                        if (response.ok) {
                            logContent = await response.text();
                        } else {
                            logger.warn(`Fetch returned status: ${response.status}`);
                        }
                    } catch (azureErr) {
                        logger.warn(`Azure Log Fetch Failed, falling back to basic file mode: ${azureErr.message}`);
                    }
                }

                // Parse if content or local file exists
                if (filePath && fs.existsSync(filePath)) {
                    result = await parseLogFile({ filePath, fileName: originalName, rtoCode, trackName });
                } else if (logContent) {
                    result = await parseLogFile({ rawContent: logContent, fileName: originalName, rtoCode, trackName });
                } else {
                    logger.info(`Skipping parse for log attachment (No path/content): ${originalName}`);
                    result = {
                        success: true,
                        jobId,
                        originalName,
                        fileUrl: fileUrl || null,
                        message: "Log file attached successfully without parsing"
                    };
                }
                break;
            case "raw":
                logger.info(`Processing Raw Content: ${originalName}`);
                result = await parseLogFile({
                    rawContent,
                    fileName: originalName,
                    rtoCode,
                    trackName
                });
                break;

            case "video":
                logger.info(`Processing Video File: ${originalName}`);
                result = await processVideoFile({
                    filePath: storageType === "azure" ? null : filePath,
                    url: fileUrl,
                    originalName,
                    jobId,
                    rtoCode,
                    trackName
                });
                break;
            case "zip":
            case "file":
                logger.info(`Processing File: ${originalName} | Type: ${uploadType}`);
                result = {
                    success: true,
                    jobId,
                    originalName,
                    message: "File uploaded successfully"
                };
                break;
            default:
                throw new Error(`Unsupported uploadType: ${uploadType}`);
        }

        // Safety Check
        if (!result) {
            logger.error("Processing returned empty result");
            throw new Error("Processing returned empty result");
        }
        // console.log(`[Worker] Parsing Successful | Applicants: ${parsedData.applicants?.length || 0}`);
        logger.info("Worker completed successfully", {
            jobId: jobId,
            resultKeys: result ? Object.keys(result).length : 0
        });
        parentPort.postMessage({
            type: 'success',
            jobId,
            result
        });

    } catch (error) {
        // console.log(error);
        logger.error(`Processing failed for ${originalName}:`, error.message);
        parentPort.postMessage({
            type: 'error',
            jobId,
            originalName,
            error: error.message
        });
    }
}
processLogFile();
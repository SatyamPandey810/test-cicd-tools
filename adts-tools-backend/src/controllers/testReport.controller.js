import { createTestReport, getCasesByTrackAndRto, getIssueDatesAndRtoCodes, getIssueDatesAndRtoCodesV2, getTestReport, getTestReportByApplicant, updateIssueStatusService, updateTestIssueReport } from "../service/testReport.service.js";
import { setLogger } from "../logger/logs.js";
import { uploadJob } from "../schema/test.schema.js";
import path from "path"
import fs from "fs"
import os from 'os';
import { pipeline } from 'stream/promises';
import Ffmpeg from "fluent-ffmpeg";
import ffmpegPath from 'ffmpeg-static';
const logger = setLogger()
Ffmpeg.setFfmpegPath(ffmpegPath || '/usr/bin/ffmpeg');

export async function createReportController(req, res, next) {
    try {
        logger.info(`Test Report Creation Request | Body Keys: ${Object.keys(req.body).length} | Files: ${req.files?.length || 0}`);
        const result = await createTestReport({
            ...req.body,
            issues: req.body.issues
                ? (typeof req.body.issues === 'string' ? JSON.parse(req.body.issues) : req.body.issues)
                : [],
            files: req.files || []
        });
        logger.info(`Test Report Created Successfully | Report ID: ${result.testReport?._id || result.report?._id}`);

        return res.status(201).json({
            success: true,
            message: "Test report submitted",
            data: []
        });
    } catch (error) {
        logger.error(`Create Report Controller Failed`, error.message);
        next(error);
    }
}

export async function getTestReportController(req, res, next) {
    try {
        const { rtoCode, date, isPinned, status, cursor, limit } = req.query;
        logger.info(`Query params: ${JSON.stringify(req.query)}`);
        logger.info(`Get Test Report Request | RTO: ${rtoCode ? rtoCode : "rtoCode not provide"} | Date: ${date ? date : "date not provide "}`);

        const data = await getTestReport({
            rtoCode,
            date,
            status,
            cursor,
            limit,
            isPinned
        });
        const appliedValues = [];
        if (rtoCode) appliedValues.push(rtoCode);
        if (date) appliedValues.push(date);
        if (status) appliedValues.push(status);
        if (isPinned !== undefined && isPinned !== "") appliedValues.push(isPinned);

        if (!data.data || data.data.length === 0) {
            const filterValues = appliedValues.length ? appliedValues.join(", ") : "any";
            logger.warn(`No data found for filters -> ${filterValues}`);
            return res.status(404).json({
                message: `No data found for filters ${filterValues}`,
                success: false,
                data: [],

            });
        }

        logger.info(`Returning ${data.data.length} test report records`);

        return res.status(200).json({
            message: "Result retrieve successfully",
            success: true,
            data: data.data,
            pagination: data.pagination
        });

    } catch (error) {
        logger.error(`Get Test Report Controller Failed | RTO: ${req.query.rtoCode}`, error.message);
        next(error);
    }
}

export async function streamVideo(req, res, next) {
    try {
        const { jobId } = req.params;
        logger.info(`Video Stream Request | JobId: ${jobId} | IP: ${req.ip}`);

        const job = await uploadJob.findOne({ jobId }).lean();
        if (!job) {
            logger.warn(`Job not found | JobId: ${jobId}`);
            return res.status(404).json({ message: 'Job not found' });
        }


        const ext = path.extname(job.fileName).toLowerCase();
        const needsConversion = ['.mkv', '.avi', '.wmv', '.flv', '.mov'].includes(ext);

        // ---- FIX: decide storage per-job, not from current env ----
        const isAzureJob = Boolean(job.fileUrl);
        const isLocalJob = Boolean(job.filePath);

        logger.info(`Streaming video | JobId: ${jobId} | Format: ${ext} | JobStorage: ${isAzureJob ? 'azure' : 'local'} | Needs Conversion: ${needsConversion}`);

        // ─── AZURE ───────────────────────────────────────────────────
        if (isAzureJob) {
            if (!job.fileUrl) {
                return res.status(404).json({ message: 'Azure file URL not found' });
            }

            const { BlobServiceClient } = await import('@azure/storage-blob');
            const blobServiceClient = BlobServiceClient.fromConnectionString(process.env.AZURE_STORAGE_CONNECTION_STRING);
            const containerClient = blobServiceClient.getContainerClient(process.env.AZURE_CONTAINER_NAME);

            const urlObj = new URL(job.fileUrl);
            const blobName = decodeURIComponent(
                urlObj.pathname.replace(`/${process.env.AZURE_CONTAINER_NAME}/`, '')
            );
            const blockBlobClient = containerClient.getBlockBlobClient(blobName);

            if (!needsConversion) {
                // MP4 — range-aware streaming from Azure
                const properties = await blockBlobClient.getProperties();
                const fileSize = properties.contentLength;
                const range = req.headers.range;

                if (range) {
                    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
                    const start = parseInt(startStr, 10);
                    const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
                    const chunkSize = end - start + 1;

                    logger.debug(`Azure Range request | JobId: ${jobId} | Bytes: ${start}-${end}`);

                    const downloadResponse = await blockBlobClient.download(start, chunkSize);

                    res.writeHead(206, {
                        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': chunkSize,
                        'Content-Type': 'video/mp4'
                    });

                    downloadResponse.readableStreamBody.pipe(res);
                } else {
                    logger.debug(`Azure full file request | JobId: ${jobId} | Size: ${fileSize} bytes`);

                    const downloadResponse = await blockBlobClient.download(0);

                    res.writeHead(200, {
                        'Content-Length': fileSize,
                        'Content-Type': 'video/mp4',
                        'Accept-Ranges': 'bytes'
                    });

                    downloadResponse.readableStreamBody.pipe(res);
                }
                return;
            }

            // Non-mp4 — ffmpeg conversion stream from Azure
            logger.debug(`Azure conversion stream | JobId: ${jobId}`);
            const downloadResponse = await blockBlobClient.download(0);
            const tempFilePath = path.join(os.tmpdir(), `${jobId}${ext}`);
            await pipeline(downloadResponse.readableStreamBody, fs.createWriteStream(tempFilePath));
            res.writeHead(200, {
                'Content-Type': 'video/mp4',
                'Transfer-Encoding': 'chunked',
                'Access-Control-Allow-Origin': '*'
            });

            Ffmpeg(tempFilePath)
                // .inputFormat(formatMap[ext] || 'matroska')
                .inputOptions(['-analyzeduration', '10000000', '-probesize', '10000000'])
                .videoCodec('libx264')
                .audioCodec('aac')
                .format('mp4')
                .outputOptions([
                    '-movflags frag_keyframe+empty_moov+faststart',
                    '-preset ultrafast',
                    '-crf 23'
                ])
                .on('error', (err, stdout, stderr) => {
                    logger.error(`Azure Streaming Conversion Error | JobId: ${jobId} | Message: ${err?.message} | Stderr: ${stderr}`);
                    if (!res.headersSent) res.end();
                })
                .on('end', () => {
                    logger.info(`Azure streaming conversion completed | JobId: ${jobId}`);
                })
                .pipe(res, { end: true });
            return;
        }
        // ─── LOCAL ───────────────────────────────────────────────────
        if (isLocalJob) {
            const filePath = path.resolve(job.filePath);
            if (!fs.existsSync(filePath)) {
                logger.warn(`Video file not found on disk | JobId: ${jobId} | Path: ${filePath}`);
                return res.status(404).json({ message: 'File not found' });
            }
            if (!fs.existsSync(filePath)) {
                logger.warn(`Video file not found on disk | JobId: ${jobId} | Path: ${filePath}`);
                return res.status(404).json({ message: 'File not found' });
            }

            if (needsConversion) {
                res.writeHead(200, {
                    'Content-Type': 'video/mp4',
                    'Transfer-Encoding': 'chunked',
                    'Access-Control-Allow-Origin': '*'
                });

                Ffmpeg(filePath)
                    .videoCodec('libx264')
                    .audioCodec('aac')
                    .format('mp4')
                    .outputOptions([
                        '-movflags frag_keyframe+empty_moov+faststart',
                        '-preset ultrafast',
                        '-crf 23'
                    ])
                    .on('error', (err) => {
                        logger.error(`Streaming Conversion Error | JobId: ${jobId}`, err.message);
                        if (!res.headersSent) res.end();
                    })
                    .on('end', () => {
                        logger.info(`Streaming conversion completed | JobId: ${jobId}`);
                    })
                    .pipe(res, { end: true });
            } else {
                // mp4 — direct stream with range support
                const stat = fs.statSync(filePath);
                const fileSize = stat.size;
                const range = req.headers.range;

                if (range) {
                    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
                    const start = parseInt(startStr, 10);
                    const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
                    const chunkSize = end - start + 1;

                    logger.debug(`Range request | JobId: ${jobId} | Bytes: ${start}-${end}`);
                    res.writeHead(206, {
                        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': chunkSize,
                        'Content-Type': 'video/mp4'
                    });
                    fs.createReadStream(filePath, { start, end }).pipe(res);
                } else {
                    logger.debug(`Full file request | JobId: ${jobId} | Size: ${fileSize} bytes`);
                    res.writeHead(200, {
                        'Content-Length': fileSize,
                        'Content-Type': 'video/mp4',
                        'Accept-Ranges': 'bytes'
                    });
                    fs.createReadStream(filePath).pipe(res);
                }
            }
            return;
        }
        logger.error(`Job ${jobId} has neither fileUrl nor filePath`);
        return res.status(500).json({ message: 'Job storage info missing' });

    } catch (error) {
        logger.error(`Video Streaming Failed | JobId: ${req.params.jobId}`, error.message);
        next(error);
    }
}

export async function getIssueDatesAndRtoCodesController(req, res) {
    try {
        const result = await getIssueDatesAndRtoCodes();

        return res.status(200).json({
            success: true,
            message: "Issue dates and RTO codes fetched successfully",
            ...result
        });
    } catch (error) {
        logger.error(`Error fetching issue dates and RTO codes: ${error.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch issue dates and RTO codes",
            error: error.message
        });
    }
}
export async function getIssueDatesAndRtoCodesControllerV2(req, res) {
    try {
        const { rtoCode, date } = req.query;

        const result = await getIssueDatesAndRtoCodesV2({ rtoCode, date });

        return res.status(200).json({
            success: true,
            message: "Issue dates and RTO codes fetched successfully",
            ...result
        });
    } catch (error) {
        logger.error(`Error fetching issue dates and RTO codes: ${error.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch issue dates and RTO codes",
            error: error.message
        });
    }
}

export const updateIssueStatusController = async (req, res, next) => {
    try {
        const { id } = req.query;
        const { status, reason, remarks } = req.body;
        await updateIssueStatusService(id, {
            status,
            reason,
            remarks
        });;
        return res.status(200).json({
            success: true,
            message: "Issue status updated successfully",
            data: []
        });

    } catch (error) {
        next(error);
    }
};

export async function updateTestIssueReportController(req, res, next) {
    try {
        const { issueId } = req.query;
        const files = req.files || [];

        let issueData = {};
        if (req.body.issues) {
            try {
                const parsedIssues = typeof req.body.issues === 'string'
                    ? JSON.parse(req.body.issues)
                    : req.body.issues;
                issueData = Array.isArray(parsedIssues) ? (parsedIssues[0] || {}) : parsedIssues;
            } catch (e) {
                const err = new Error("Invalid issues JSON format");
                err.statusCode = 400;
                throw err;
            }
        }

        const {
            comments,
            result_affected,
            restest_no,
            vehicle_used,
            vehicle_color
        } = issueData;

        if (!issueId) {
            const err = new Error("issueId is required");
            err.statusCode = 400;
            throw err;
        }

        logger.info(`Update Issue Request | ID: ${issueId} | Files: ${files.length}`);

        const result = await updateTestIssueReport(issueId, {
            files,
            comments,
            result_affected,
            restest_no,
            vehicle_used,
            vehicle_color
        });

        res.status(200).json({
            message: "Report updated",
            success: true,
            data: []
        });
    } catch (error) {
        logger.error(`Update Issue Failed | ID: ${req.query?.issueId} | ${error.message}`);
        next(error);
    }
}
// GET /api/reports/applicant/:applNo
export async function getApplicantReportController(req, res, next) {
    try {
        const { applicant_no } = req.query;

        if (!applicant_no) {
            const err = new Error("Applicant number is required");
            err.statusCode = 400;
            throw err;
        }

        const result = await getTestReportByApplicant(applicant_no);

        return res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}

export async function getCasesByTrackAndRtoController(req, res, next) {
    try {
        const { trackName, rtoCode } = req.query;
        const result = await getCasesByTrackAndRto({ trackName, rtoCode });
        return res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}
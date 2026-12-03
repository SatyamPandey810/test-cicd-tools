import { logsResponseV1, logsResponseV2 } from "../api-versioning/apiVersion.js";
import { setLogger } from "../logger/logs.js";
import {
    addFileToQueue,
    addRawLogToQueue,
    waitForJobResult
} from "../queue/logQueue.js";
import {
    deleteApplicantCompletely,
    deleteByRtoCodeAndDate,
    getApplicantAllFiles,
    getCamSourseByQuerys,
    getLogsWithFilters,
    getRawTest,
    getTestViaApplNo,
    searchApplicantsByApplNo,
    updatePinStatus,
    uploadLogs,
} from "../service/logs.service.js";
import { normalizeTrackNameForQuery } from "../utils/trackNameNormalizer.js";
const logger = setLogger()

export async function logsUploadController(req, res, next) {
    try {
        const { rtoCode, trackName } = req.body;
        logger.info("Logs upload started");
        logger.debug("Request payload", req.body, req.file?.originalname);
        logger.info("Logs upload request received", {
            apiVersion: req.apiVersion,
            rtoCode,
            trackName,
            fileName: req.file?.originalname
        });


        // if (req.apiVersion === "v1") {
        //     if (!rtoCode || !trackName) {
        //         logger.warn("Validation failed: Missing rtoCode or trackName", {
        //             rtoCode,
        //             trackName
        //         });
        //         return res.status(400).json({
        //             success: false,
        //             message: "rtoCode and trackName are required",
        //         });
        //     }
        // }

        const result = await uploadLogs({ trackName: trackName || null, rtoCode: rtoCode || null, file: req.file, })

        let response
        switch (req.apiVersion) {
            case "v1":
                response = logsResponseV1(result, req.file.originalname)
                break;
            case "v2":
            default: response = logsResponseV2(result, req.file.originalname)
                break;
        }
        logger.info("Logs uploaded successfully", {
            success: result.success,
            fileName: req.file?.originalname
        });

        return res.status(result.success ? 201 : 500).json(response);
    } catch (error) {
        // logger.error("Error in logsUploadController", {
        //     message: error.message,
        //     stack: error.stack,
        //     body: req.body,
        //     fileName: req.file?.originalname
        // });

        console.log(error);
        next(error);
    }
}

export async function rawLogUploadController(req, res, next) {
    try {
        const { file_name, rawContent, rto_code, track_name } = req.body;

        // Validation
        if (!file_name || !rawContent) {
            return res.status(400).json({
                success: false,
                message: "file_name and rawContent are required in request body"
            });
        }

        if (typeof rawContent !== "string" || rawContent.trim().length === 0) {
            return res.status(400).json({
                success: false,
                message: "rawContent cannot be empty"
            });
        }

        // Add to Queue (Raw Mode)
        const job = await addRawLogToQueue({
            file_name,
            rawContent,
            rto_code,
            track_name
        });
        // Wait for processing
        const result = await waitForJobResult(job.jobId);

        res.status(result.success ? 200 : 500).json({
            success: result.success,
            message: result.success ? "Raw log upload successfully" : "Processing failed",
            // jobId: job.jobId,
            // data: result.data || null,
            error: result.error || undefined,
            uploadType: "raw"
        });

    } catch (error) {
        console.error("Raw Log Upload Controller Error:", error);
        next(error);
    }
}

export async function getCamSourseByQuerysController(req, res, next) {
    try {
        const { applicant_no, camSource, startTime } = req.query;
        if (!applicant_no || !camSource) {
            logger.warn(`Missing required parameters | Applicant: ${applicant_no} | Camera: ${camSource} | startTime: ${startTime}`);
            return res.status(400).json({
                success: false,
                message: "Applicant number,start time and Camera source are required"
            });
        }
        const result = await getCamSourseByQuerys(applicant_no, camSource, startTime);
        logger.info(`Logs Retrieved Successfully | Applicant: ${applicant_no} | Detections: ${result.detections?.length || 0}`);

        return res.status(200).json({
            success: true,
            message: "Logs retrieved successfully",
            data: [
                {
                    applicant: result.applicant,
                    cameraDetection: result.detections
                }
            ]
        });

    } catch (error) {
        // logger.error(`Get Logs Controller Failed | Applicant: ${req.query.applicant_no}`, error.message);
        next(error);
    }
}

export async function getTestViaApplNoController(req, res, next) {
    try {
        const { applicant_no, testDate, startTime } = req.query;
        logger.info(`Get Test Via ApplNo Request | Applicant: ${applicant_no}`);
        if (!applicant_no) {
            logger.warn(`Missing applicant_no in query`);
            return res.status(400).json({
                success: false,
                message: "Application Number is required"
            });
        }
        const result = await getTestViaApplNo(applicant_no, { testDate, startTime })
        logger.info(`Test Data Response Sent | Applicant: ${applicant_no} | Success: true`);
        res.status(200).json({
            success: true,
            message: "User test retrieved successfully",
            ...result
        });

    } catch (error) {
        logger.error(`Get Test Via ApplNo Controller Failed | Applicant: ${req.query.applicant_no}`, error.message);
        next(error);
    }
}

export async function getRawTestViaApplNoController(req, res, next) {
    const { applicant_no, startTime } = req.query;
    try {
        logger.info(`Get Raw Test Request | Applicant No: ${applicant_no}`);

        if (!applicant_no) {
            logger.warn(`Missing applicant_no in query`);
            return res.status(400).json({
                success: false,
                message: "Application Number is required"
            });
        }



        // if (!/^\d{2}:\d{2}:\d{2}$/.test(startTime)) {
        //     return res.status(400).json({
        //         success: false,
        //         message: "Invalid startTime format"
        //     });
        // }

        const result = await getRawTest(applicant_no, startTime);
        if (!result.tests?.length || !result.tests === 0) {
            return res.status(404).json({
                success: false,
                message: `No tests found for applicant ${applicant_no}`
            });
        }

        const hasRawLogs = result.tests.some(t => t.rawLogs !== null);
        if (!hasRawLogs) {
            return res.status(404).json({
                success: false,
                message: `No matching log segment found for startTime ${startTime}`
            });
        }

        logger.info(`Raw Test Retrieved Successfully | Applicant: ${applicant_no} | Tests Count: ${result.tests?.length || 0}`);
        res.status(200).json({
            success: true,
            message: "User test retrieved successfully",
            ...result
        });

    } catch (error) {
        logger.error(`Failed to get raw test | Applicant: ${applicant_no}`, error.message);
        next(error);
    }
}
export async function getViaTrackNameAndRtoCodeController(req, res, next) {
    try {
        const { rtoCode, trackName, date } = req.query;

        const normalizedTrackName = trackName
            ? normalizeTrackNameForQuery(trackName)
            : trackName;

        logger.info(`V1 Logs Request | RTO: ${rtoCode} | Track: ${trackName} (normalized: ${normalizedTrackName}) | Date: ${date}`);

        const result = await getLogsWithFilters({
            rtoCode,
            trackName: normalizedTrackName,
            date
        }, 'v1');
        console.log("re--", result);


        if (!result || !result.success || !result.data || result.data.length === 0) {
            logger.warn(`${result.message} || No data found for V1 request`);
            return res.status(404).json({
                message: result.message || "Data not found",
                success: false,
                data: result.data
            });
        }

        logger.info(`V1 Response Sent | Records: ${result.data.length}`);
        res.status(200).json({
            message: "Result retrive successfully",
            ...result
        });
    } catch (error) {
        logger.error(`V1 Controller Failed`, error.message);
        next(error);
    }
}
export async function getLogsV2Controller(req, res, next) {
    try {
        const { rtoCode, date } = req.query;
        logger.info(`V2 Logs Request | RTO: ${rtoCode} | Date: ${date}`);
        const result = await getLogsWithFilters({ rtoCode, date }, 'v2');
        if (!result || !result.success || !result.data || result.data.length === 0) {
            logger.warn(`${result.message} || No data found for V1 request`);
            return res.status(404).json({
                message: result.message || "Data not found",
                success: false,
                data: result.data
            });
        }

        logger.info(`V2 Response Sent | Success: ${result.success} | Data Items: ${result.data?.length || 0}`);
        return res.status(200).json({
            success: true,
            message: "Applicants retrieved successfully",
            ...result
        });
    } catch (error) {
        logger.error(`V2 Controller Failed`, error.message);
        next(error);
    }
}

// =========================== search api ==================
export async function searchApplicantsController(req, res, next) {
    try {
        const { applNo } = req.query;
        logger.info(`Search Applicants Request | Query: ${applNo} | IP: ${req.ip}`);

        const result = await searchApplicantsByApplNo(applNo);

        return res.status(200).json(result);
    } catch (error) {
        logger.error(`Search Applicants Failed | Query: ${req.query.applNo}`, error.message);
        next(error);
    }
}

export async function updatePinStatusController(req, res, next) {
    try {
        const { id: logFileId, applicant_no } = req.query;
        const { isPinned } = req.body;

        if (typeof isPinned !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "isPinned must be true or false"
            });
        }
        const logFile = await updatePinStatus(applicant_no, logFileId, isPinned);
        return res.status(200).json({
            success: true,
            message: `Log file ${isPinned ? "pinned" : "unpinned"} successfully`,
        });

    } catch (error) {
        next(error);
    }
}

export async function getApplicantAllFilesController(req, res, next) {
    try {
        const { applicant_no } = req.query
        const files = await getApplicantAllFiles(applicant_no);
        return res.status(200).json(files);
    } catch (error) {
        next(error);
    }
}

// =============================== delete ========================
export async function deleteApplicantController(req, res, next) {
    try {
        const { applicant_no } = req.query;
        const force = req.query.force === 'true' || req.body?.force === true;

        const result = await deleteApplicantCompletely(applicant_no, { force });
        return res.status(200).json(result);
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
}

export async function deleteByRtoCodeAndDateController(req, res, next) {
    try {
        const { rtoCode, date } = req.query;
        const force = req.query.force === 'true' || req.body?.force === true;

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

        const result = await deleteByRtoCodeAndDate(rtoCode, date, { force });
        return res.status(200).json(result);

    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
}
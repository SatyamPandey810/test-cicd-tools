import multer from "multer";
import { setLogger } from "../logger/logs.js";
const logger = setLogger()

export function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }
    // Multer Errors
    if (err instanceof multer.MulterError) {
        let status = 400;
        let message = "File upload failed";

        switch (err.code) {
            case "LIMIT_FILE_SIZE":
                status = 413;
                message = "File is too large. Maximum allowed size is 5GB per file.";
                break;

            case "LIMIT_FILE_COUNT":
                status = 400;
                message = "Too many files. Maximum 20 files allowed at once.";
                break;

            case "LIMIT_UNEXPECTED_FILE":
                message = "Unexpected field name. Please use 'files' as field name.";
                break;

            case "LIMIT_PART_COUNT":
            case "LIMIT_FIELD_COUNT":
                message = "Too much data in request.";
                break;

            default:
                message = err.message || "Upload error occurred";
        }

        logger.warn(`Multer Error [${err.code}] | File: ${req.file?.originalname || 'N/A'}`, {
            code: err.code,
            message: err.message
        });

        return res.status(status).json({
            success: false,
            message,
            // errorType: "multer_error",
            // code: err.code
        });
    }
    // Custom thrown errors 
    if (err.statusCode) {
        logger.warn(`Custom Error | Status: ${err.statusCode} | Message: ${err.message}`);
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
        });
    }
    logger.error(`Unhandled Error: ${err.message}`, err.stack || err);

    if (err.name === "ValidationError" || err.message?.includes("required")) {
        return res.status(400).json({
            success: false,
            message: err.message || "Validation failed"
        });
    }

    // Fallback for other errors
    return res.status(500).json({
        success: false,
        message: err.message || "Internal Server Error",
        ...(process.env.NODE_ENV === "development" && { stack: err.stack })
    });
}

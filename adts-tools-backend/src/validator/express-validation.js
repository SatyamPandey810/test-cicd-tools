import express from "express"
import bodyParser from "body-parser"
import { validate, ValidationError, Joi } from 'express-validation'

export const createTestReportValidator = {
    body: Joi.object({
        rtoCode: Joi.string()
            .trim()
            .required()
            .messages({
                "string.empty": "RTO Code is required",
                "any.required": "RTO Code is required"
            }),
        date: Joi.string()
            .pattern(/^\d{4}-\d{2}-\d{2}$/)
            .required()
            .messages({
                "string.empty": "Date is required",
                "any.required": "Date is required",
                "string.pattern.base": "Date must be in YYYY-MM-DD format"
            }),
        lmvTest: Joi.number()
            .integer()
            .min(0)
            .required()
            .messages({
                "any.required": "LMV Test is required",
                "number.base": "LMV Test must be a number"
            }),
        twTest: Joi.number()
            .integer()
            .min(0)
            .required()
            .messages({
                "any.required": "TW Test is required",
                "number.base": "TW Test must be a number"
            }),
        issues: Joi.alternatives()
            .try(
                Joi.array().items(
                    Joi.object({
                        applicant_no: Joi.string()
                            .required()
                            .messages({
                                "any.required": "Applicant No is required"
                            }),
                        formation_group: Joi.object({
                            group: Joi.string()
                                .valid("LMV", "TW")
                                .required()
                                .messages({
                                    "any.only": "Formation group must be LMV or TW",
                                    "any.required": "Formation group is required"
                                }),
                            tracks: Joi.array()
                                .items(Joi.string())
                                .required()
                                .default([])
                                .messages({
                                    "any.only": "Track name is required",
                                    "any.required": "Track name is required"
                                }),
                        }),
                        comments: Joi.string().allow("", null),
                        reason: Joi.string().allow("", null),
                        result_affected: Joi.string().allow("", null),
                        restest_no: Joi.string().allow("", null),
                        vehicle_used: Joi.string().allow("", null),
                        vehicle_color: Joi.string().allow("", null)
                    })
                ),
                Joi.string().custom((value, helpers) => {
                    try {
                        const parsed = JSON.parse(value);
                        if (!Array.isArray(parsed)) {
                            return helpers.error("any.invalid");
                        }
                        return parsed;
                    } catch {
                        return helpers.error("any.invalid");
                    }
                })
            )
            .optional()
            .messages({
                "any.invalid": "issues must be a valid JSON array"
            })
    })
};
export const getTestReportValidator = {
    query: Joi.object({
        rtoCode: Joi.string()
            .required()
            .messages({
                "any.required": "RTO Code is required"
            }),

        date: Joi.string()
            .pattern(/^\d{4}-\d{2}-\d{2}$/)
            .required()
            .messages({
                "any.required": "Date is required",
                "string.pattern.base": "Date must be in YYYY-MM-DD format"
            })
    })
};

export const getLogsByQueryValidator = {
    query: Joi.object({
        applicant_no: Joi.string()
            .trim()
            .required()
            .messages({
                "any.required": "Applicant number is required",
                "string.empty": "Applicant number cannot be empty"
            }),
        startTime: Joi.string()
            .trim()
            // .required()
            .messages({
                "any.required": "Start time is required",
                "string.empty": "Start time cannot be empty"
            }),
        camSource: Joi.string()
            .trim()
            .required()
            .messages({
                "any.required": "Camera source is required",
                "string.empty": "Camera source cannot be empty"
            })
    })
};

// ==================== Validator for V1 ====================
// Requires: rtoCode, trackName, date
export const getLogsV1Validator = {
    query: Joi.object({
        rtoCode: Joi.string()
            .trim()
            .required()
            .messages({
                "any.required": "rtoCode is required",
                "string.empty": "rtoCode cannot be empty"
            }),



        date: Joi.string()
            .trim()
            .pattern(/^\d{4}-\d{2}-\d{2}$/)   // YYYY-MM-DD format
            .required()
            .messages({
                "any.required": "date is required",
                "string.empty": "date cannot be empty",
                "string.pattern.base": "date must be in YYYY-MM-DD format"
            })
    })
};

// ==================== Validator for V2 ====================
// Requires: rtoCode, date  (trackName not required)
export const getLogsV2Validator = {
    query: Joi.object({
        rtoCode: Joi.string()
            .trim()
            .required()
            .messages({
                "any.required": "rtoCode is required",
                "string.empty": "rtoCode cannot be empty"
            }),

        trackName: Joi.string()
            .trim()
            .required()
            .messages({
                "any.required": "trackName is required",
                "string.empty": "trackName cannot be empty"
            }),
        date: Joi.string()
            .trim()
            .pattern(/^\d{4}-\d{2}-\d{2}$/)   // YYYY-MM-DD format
            .required()
            .messages({
                "any.required": "date is required",
                "string.empty": "date cannot be empty",
                "string.pattern.base": "date must be in YYYY-MM-DD format"
            }),


    })
};

export const validationError = (err, req, res, next) => {
    if (err instanceof ValidationError) {

        const firstError = Object.values(err.details)
            .flat()[0];

        return res.status(err.statusCode).json({
            success: false,
            message: firstError.message
        });
    }

    next(err);
};
import express from "express";
import { uploads } from "../middlewares/multer.js";
import {
    deleteApplicantController,
    deleteByRtoCodeAndDateController,
    getApplicantAllFilesController,
    getCamSourseByQuerysController,
    getLogsV2Controller,
    getRawTestViaApplNoController,
    getTestViaApplNoController,
    getViaTrackNameAndRtoCodeController,
    logsUploadController,
    rawLogUploadController,
    searchApplicantsController,
    updatePinStatusController
} from "../controllers/logs.controller.js";
import { validate } from "express-validation";
import { getLogsByQueryValidator, getLogsV1Validator, getLogsV2Validator } from "../validator/express-validation.js";
import { checkDuplicateLogFile } from "../middlewares/checkDuplicate.js";
const logsRoute = express.Router();

// logsRoute.post("/", uploads.single("file"), logsUploadController)
logsRoute.post("/v1", (req, res, next) => { req.apiVersion = "v1"; next(); }, uploads.single("file"), checkDuplicateLogFile, logsUploadController);
logsRoute.post("/v2", (req, res, next) => { req.apiVersion = "v2"; next(); }, uploads.single("file"), checkDuplicateLogFile, logsUploadController);
logsRoute.get("/filter/v2", validate(getLogsV2Validator), getViaTrackNameAndRtoCodeController)
logsRoute.get("/filter/v1", validate(getLogsV1Validator), getLogsV2Controller);

logsRoute.get("/v1", validate(getLogsByQueryValidator), getCamSourseByQuerysController)   // get result via applicant id and cam source
logsRoute.get("/applicant/v2", getTestViaApplNoController)
logsRoute.get("/raw-test/v2", getRawTestViaApplNoController)
logsRoute.post('/raw/v2', uploads.none(), rawLogUploadController)
logsRoute.get('/applicant/search', searchApplicantsController);
logsRoute.put('/file', updatePinStatusController)
logsRoute.get("/apllicant-files", getApplicantAllFilesController)
logsRoute.delete("/delete",deleteApplicantController)
logsRoute.delete("/delete/by-rto-date", deleteByRtoCodeAndDateController);


export default logsRoute

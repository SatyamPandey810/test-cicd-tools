import express from "express"
const testReportRoute = express.Router()
import { createTestReportValidator, getTestReportValidator } from "../validator/express-validation.js";
import {
    createReportController,
    getApplicantReportController,
    getCasesByTrackAndRtoController,
    getIssueDatesAndRtoCodesController,
    getIssueDatesAndRtoCodesControllerV2,
    getTestReportController,
    streamVideo,
    updateIssueStatusController,
    updateTestIssueReportController
} from "../controllers/testReport.controller.js";
import { validate } from "express-validation";
import { uploads } from "../middlewares/multer.js";
import { checkDulicateIssueReport } from "../middlewares/checkDuplicate.js";


testReportRoute.post("/", uploads.array("files", 20), validate(createTestReportValidator), checkDulicateIssueReport, createReportController);
testReportRoute.get("/", getTestReportController);
testReportRoute.get('/video/:jobId', streamVideo);
testReportRoute.put("/status", updateIssueStatusController);
testReportRoute.get('/summary', getIssueDatesAndRtoCodesController)
testReportRoute.get("/summary/v2", getIssueDatesAndRtoCodesControllerV2)
testReportRoute.put("/update-issue", uploads.array("files"), updateTestIssueReportController)
testReportRoute.get("/applicant", getApplicantReportController)
testReportRoute.get("/case", getCasesByTrackAndRtoController)


export default testReportRoute;
import express from "express"
import {
    getPDSViaTrackAndRtoCodeController,
    postDeploymentController,
    updatePostDeploymentController
} from "../controllers/postdeployment.controller.js";
const postDeployRoute = express.Router()

postDeployRoute.post('/', postDeploymentController)
postDeployRoute.get("/", getPDSViaTrackAndRtoCodeController)
postDeployRoute.put("/", updatePostDeploymentController);

export default postDeployRoute;
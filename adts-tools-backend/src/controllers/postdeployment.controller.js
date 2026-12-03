import { uploadToAzure } from "../config/azure.js";
import { setLogger } from "../logger/logs.js";
import { uploads } from "../middlewares/multer.js";
import { addPostDeplymentService, getPostDeploymentService, updatePostDeploymentService } from "../service/postDeployment.service.js";
const logger = setLogger();

export const postDeploymentController = [
    uploads.fields([
        { name: "files", maxCount: 20 },
        { name: "postDeployImage", maxCount: 1 },
    ]),
    async (req, res) => {
        try {
            const { rtoCode, track, date, key, trackNo, selectedCells } = req.body;
            const files = req.files?.files ?? req.files?.postDeployImage ?? [];

            if (files.length === 0) {
                return res.status(400).json({ success: false, message: "Image file required" });
            }

            if (!rtoCode || !track || !date || !key) {
                return res.status(400).json({
                    success: false,
                    message: "rtoCode, track, date, key requerid",
                });
            }

            let doc;
            for (const file of files) {
                let value;

                if (process.env.STORAGE_TYPE === "azure") {
                    const customBlobPath = `images/${rtoCode}/${track}/${date}/${key}-${file.filename}`;
                    const result = await uploadToAzure(file, customBlobPath);
                    value = result.url;
                    logger.info(`[UPLOAD] Azure blob saved: ${value}`);
                } else {
                    value = file.path;
                    logger.info(`[UPLOAD] Local path saved: ${value}`);
                }

                doc = await addPostDeplymentService({
                    rtoCode,
                    track,
                    date,
                    key,
                    selectedCells,
                    files: value,
                    trackNo: trackNo ? Number(trackNo) : undefined,
                });
            }

            return res.status(200).json({ success: true, data: doc });
        } catch (error) {
            logger.error(`[UPLOAD] Error: ${error.message}`);
            return res.status(500).json({ success: false, message: error.message });
        }
    },
];
export const getPDSViaTrackAndRtoCodeController = async (req, res, next) => {
    try {
        const { rtoCode, trackName } = req.query

        if (!rtoCode || !trackName) {
            return res.status(400).json({ success: false, message: "Track name and rto code required" });
        }

        const result = await getPostDeploymentService({ rtoCode, track: trackName });
        if (!result) { return res.status(404).json({ success: false, message: "Post deployment data not found", }); }

        return res.status(200).json({ success: true, data: [result] });


    } catch (error) {
        logger.error(`[get] Error: ${error.message}`);
        next(error);
    }

}

const parseSelectedCells = (value) => {
    let cells = value;

    // form-data / stringified JSON aaye to parse karo
    if (typeof cells === "string") {
        try {
            cells = JSON.parse(cells);
        } catch {
            cells = [cells]; // valid JSON nahi hai to plain string treat karo
        }
    }

    return Array.isArray(cells) ? cells : [cells];
};

export const updatePostDeploymentController = async (req, res) => {
    const startTime = Date.now();

    try {
        const { id } = req.query;
        const { selectedCells } = req.body;

        logger.info(
            `[UPDATE] Request received | id: ${id} | selectedCells: ${JSON.stringify(selectedCells)}`
        );

        if (!id) {
            logger.warn("[UPDATE] Validation failed: id missing");
            return res.status(400).json({
                success: false,
                message: "id required",
            });
        }

        if (selectedCells === undefined || selectedCells === null) {
            logger.warn(`[UPDATE] Validation failed: selectedCells missing | id: ${id}`);
            return res.status(400).json({
                success: false,
                message: "selectedCells required",
            });
        }

        const parsedCells = parseSelectedCells(selectedCells);

        logger.info(
            `[UPDATE] Parsed selectedCells | id: ${id} | parsed: ${JSON.stringify(parsedCells)}`
        );

        const doc = await updatePostDeploymentService({
            imageId: id,
            selectedCells: parsedCells,
        });

        logger.info(
            `[UPDATE] selectedCells updated successfully | id: ${id} | docId: ${doc._id} | time: ${Date.now() - startTime}ms`
        );

        return res.status(200).json({
            success: true,
            message: "selectedCells updated successfully",
            data: doc,
        });
    } catch (error) {
        logger.error(`[UPDATE] Error: ${error.message}`);

        const statusCode = error.message === "Image not found" ? 404 : 500;

        return res.status(statusCode).json({
            success: false,
            message: error.message,
        });
    }
};
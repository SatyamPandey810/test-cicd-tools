import { setLogger } from "../logger/logs.js";
import { uploadToAzure } from "./azure.js";
const logger = setLogger()


function getLocalFileInfo(file) {
    return {
        fileName: file.filename,
        filePath: file.path,
        url: null
    };
}

export async function handleFileUpload(file) {
    const storageType = process.env.STORAGE_TYPE;
    logger.info(`[UPLOAD] Storage: ${storageType} | File: ${file.originalname}`);
    logger.debug(`[UPLOAD] file.path: ${file.path} | file.buffer: ${!!file.buffer}`); 

    if (storageType === "azure") {
        if (!file.buffer && !file.path) {
            throw new Error(`File data missing for: ${file.originalname}`);
        }
        const result = await uploadToAzure(file);
        return result;
    } else {
        if (!file.path) {
            throw new Error(`file.path missing for local storage: ${file.originalname}`);
        }
        return {
            fileName: file.filename,
            filePath: file.path,
            url: null
        };
    }

}
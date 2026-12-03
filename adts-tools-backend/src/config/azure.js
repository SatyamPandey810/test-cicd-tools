import dotenv from "dotenv"
import { setLogger } from "../logger/logs.js";
import { BlobServiceClient } from "@azure/storage-blob";
import path from "path"
import fs from "fs"
dotenv.config()
const logger = setLogger()

let connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
let containerName = process.env.AZURE_CONTAINER_NAME;

export async function uploadToAzure(file, customBlobPath = null) {
    if (!connectionString || !containerName) {
        throw new Error("Azure config missing in .env");
    }
    const blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);
    const containerClient = blobServiceClient.getContainerClient(containerName);
    const ext = path.extname(file.originalname).toLowerCase();
    const name = file.originalname.toLowerCase();
    const fileName = file.filename || `${Date.now()}-${file.originalname}`;

    let blobPath = customBlobPath;
    const isVideo = /\.(mp4|avi|mov|mkv|wmv|flv|webm)$/i.test(ext);
    const isImage = /\.(png|jpg|jpeg)$/i.test(ext); // post deploy

    if (!blobPath) {
        if (/\.log($|\.)/i.test(name)) {
            blobPath = `logsFile/${fileName}`;
        } else if (isVideo) {
            const videoFolder = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            blobPath = `videosFile/${videoFolder}/${fileName}`;
        } else if (isImage) {
            blobPath = `images/${fileName}`
        } else if (/\.(zip)$/i.test(ext)) {
            blobPath = `zipFile/${fileName}`;
        } else if (/\.(pdf|json|png|jpg|jpeg|text|txt)$/i.test(ext)) {
            blobPath = `mixed/${fileName}`;
        } else {
            blobPath = `mixed/${fileName}`;
        }
    }
    const blockBlobClient = containerClient.getBlockBlobClient(blobPath);
    if (file.buffer) {
        await blockBlobClient.uploadData(file.buffer, {
            blobHTTPHeaders: { blobContentType: file.mimetype }
        });
    } else if (file.path) {
        const stream = fs.createReadStream(file.path);
        await blockBlobClient.uploadStream(stream, 4 * 1024 * 1024, 20, {
            blobHTTPHeaders: { blobContentType: file.mimetype }
        });

        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
        const videoDir = path.dirname(file.path);

        if (isVideo && fs.existsSync(videoDir)) {
            fs.rmSync(videoDir, { recursive: true, force: true });
            logger.info(`[AZURE] Local video folder removed: ${videoDir}`);
        }
    } else {
        throw new Error(`No file data for: ${file.originalname}`);
    }
    logger.info(`[AZURE] Uploaded: ${blobPath} | URL: ${blockBlobClient.url}`);
    return {
        fileName,
        filePath: null,
        url: blockBlobClient.url
    };
}


async function readFromAzure(blobUrl) {
    const blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);
    const containerClient = blobServiceClient.getContainerClient(containerName);
    const blobName = blobUrl.split(`${containerName}/`)[1];
    const blobClient = containerClient.getBlobClient(blobName);
    const downloadResponse = await blobClient.download();
    const chunks = [];
    for await (const chunk of downloadResponse.readableStreamBody) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf-8");
}
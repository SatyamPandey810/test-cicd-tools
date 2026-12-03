import fs from 'fs';
import path from 'path';
import Ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';

import { getVideoStream } from '../streaming/stream.js';
import { setLogger } from '../logger/logs.js';
import dotenv from "dotenv"
dotenv.config()
const logger = setLogger()
Ffmpeg.setFfmpegPath(ffmpegPath)

export async function processVideoFile({ filePath, originalName, jobId, rtoCode, trackName, url: fileUrl }) {
    const storageType = process.env.STORAGE_TYPE;
    const VIDEO_EXT_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv|webm)$/i;

    if (storageType === "azure") {
        logger.info(`[VIDEO] Azure mode | Job: ${jobId}`);
        const  durationFormatted  = await getVideoDuration(fileUrl);
        return {
            success: true,
            videoId: jobId,
            originalName,
            processedPath: null,
            thumbnailPath: null,
            url: fileUrl,
            rtoCode,
            trackName,
            duration: durationFormatted,
            message: "Video uploaded to Azure successfully"
        };
    }

    const isVideo = VIDEO_EXT_REGEX.test(originalName);
    if (!isVideo) {
        logger.info(`Skipping thumbnail | Not a video file | Job: ${jobId} | File: ${originalName}`);
        return {
            success: true,
            videoId: jobId,
            originalName,
            processedPath: absoluteFilePath,
            thumbnailPath: null,
            url: null,
            rtoCode,
            trackName,
            message: "File processed successfully"
        };
    }
    if (!filePath) throw new Error(`filePath is null for Job: ${jobId}`);

    const absoluteFilePath = path.resolve(filePath);
    const uploadDir = path.dirname(absoluteFilePath);
    const thumbnailPath = path.join(uploadDir, 'thumbnail.jpg');
    logger.info(`Starting Video Processing | Job: ${jobId} | File: ${originalName}`);

    try {
        await generateThumbnail(absoluteFilePath, uploadDir, jobId);

        const thumbnailExists = fs.existsSync(thumbnailPath);
        logger.info(`Thumbnail exists: ${thumbnailExists} | Path: ${thumbnailPath}`);
        const durationFormatted = await getVideoDuration(absoluteFilePath);
        return {
            success: true,
            videoId: jobId,
            originalName,
            processedPath: absoluteFilePath,
            thumbnailPath: thumbnailExists ? thumbnailPath : null,
            url: null,
            rtoCode,
            duration: durationFormatted,
            trackName,
            message: "Video processed successfully"
        };
    } catch (error) {
        logger.error(`Video Processing Failed | Job: ${jobId}`, error.message);
        throw error;
    }
}
export async function generateThumbnail(filePath, outputDir, jobId) {
    return new Promise((resolve, reject) => {
        logger.debug(`Starting ffmpeg thumbnail extraction | Job: ${jobId}`);
        // logger.debug(`Input: ${filePath} | Output: ${outputDir}`);

        Ffmpeg(filePath)
            .screenshots({
                count: 1,
                timemarks: ['00:00:03'],
                folder: outputDir,
                filename: "thumbnail.jpg"
            })
            .on('end', () => {
                logger.info(`Thumbnail created | Job: ${jobId}`);
                resolve();
            })
            .on('error', (err) => {
                logger.warn(`Thumbnail failed | Job: ${jobId} | ${err.message}`);
                resolve(); // non-blocking
            });
    });
}

export async function getVideoDuration(source) {
    if (!source) return null;

    return new Promise((resolve) => {
        Ffmpeg.ffprobe(source, (err, metadata) => {
            if (err) {
                logger.warn(`ffprobe failed | Source: ${source} | Error: ${err.message}`);
                return resolve({ durationSeconds: null, durationFormatted: null });
            }

            const rawDuration = metadata?.format?.duration;
            if (!rawDuration || isNaN(rawDuration)) {
                return resolve({ durationSeconds: null, durationFormatted: null });
            }

            const durationSeconds = Math.round(Number(rawDuration));
            const durationFormatted = formatDuration(durationSeconds);

            resolve({
                durationSeconds,
                durationFormatted
            });
        });
    });
}
export function formatDuration(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined || isNaN(totalSeconds)) return null;

    const totalSecs = Math.round(Number(totalSeconds));
    const hours = Math.floor(totalSecs / 3600);
    const minutes = Math.floor((totalSecs % 3600) / 60);
    const seconds = totalSecs % 60;

    const pad = (num) => num.toString().padStart(2, '0');

    if (hours > 0) {
        return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
}
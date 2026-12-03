import fs from 'fs';
import path from 'path';
import { createInterface } from 'readline';
import { setLogger } from '../logger/logs.js';
const logger = setLogger();


export async function streamFiles(filePath) {
    return new Promise((resolve, reject) => {
        const lines = [];

        const fileStream = fs.createReadStream(filePath, {
            encoding: 'utf-8',
        });

        const rl = createInterface({
            input: fileStream,
            crlfDelay: Infinity
        });

        let lineCount = 0;
        let lastLoggedAt = 0;

        rl.on('line', (line) => {
            lines.push(line);
            lineCount++;

            // Monitor stream progress
            if (lineCount % 100 === 0) {
                // logger.debug("Stream processing progress", { linesProcessed: lineCount, memoryMB: (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2), });
                lastLoggedAt = lineCount;
            }
        });

        rl.on('close', () => {
            logger.info("File stream completed", { totalLines: lineCount, memoryMB: (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2) }, "MB");
            if (lines.length === 0) {
                logger.warn("Empty log file detected", { filePath, });
                const err = new Error("Empty log file");
                err.statusCode = 400;
                return reject(err);
            }

            resolve(lines.join('\n'));
        });

        rl.on('error', (err) => {
            logger.error("Readline stream error", { filePath, message: err.message });
            reject(err);
        });

        fileStream.on('error', (err) => {
            logger.error("File stream error", { filePath, message: err.message });
            reject(err);
        });
    });
}

export function getVideoStream(filePath) {
    console.log('Creating stream for:', filePath);
    const stream = fs.createReadStream(filePath, {
        highWaterMark: 128 * 1024, // 128KB chunks
    });

    stream.on('open', (fd) => {
        console.log('Stream opened. FD:', fd);
    });

    stream.on('data', (chunk) => {
        console.log('Chunk received:', chunk.length, 'bytes');
    });

    stream.on('end', () => {
        console.log('Stream ended');
    });

    stream.on('close', () => {
        console.log('Stream closed');
    });

    stream.on('error', (err) => {
        console.error('Stream error:', err.message);
    });

    return stream;
}

//  buffer 
export async function streamVideoFileToBuffer(filePath) {
    return new Promise((resolve, reject) => {
        console.log('Starting buffer conversion for:', filePath);

        const chunks = [];
        let totalSize = 0;

        const stream = getVideoStream(filePath);

        stream.on('data', (chunk) => {
            chunks.push(chunk);
            totalSize += chunk.length;
            console.log(`Received chunk: ${chunk.length} bytes | Total: ${totalSize} bytes`);
        });

        stream.on('end', () => {
            console.log(`All chunks received. Total size: ${totalSize} bytes`);

            const buffer = Buffer.concat(chunks);

            console.log(`Buffer created. Buffer size: ${buffer.length} bytes`);

            resolve(buffer);
        });

        stream.on('error', (err) => {
            console.error('Buffer conversion error:', err.message);
            reject(err);
        });
    });
}
import path from "path"
import fs from "fs"
import { fileURLToPath } from 'url';
import { extractfileDateAndTime } from "./index.js";
import { setLogger } from "../logger/logs.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logger = setLogger()

export async function saveRawContentToFile(originalFileName, rawContent, track_name, rto_code) {
    try {
        const RAW_LOGS_DIR = path.join(__dirname, '../../../uploads/raw-logs');

        // Create directory if not exists
        if (!fs.existsSync(RAW_LOGS_DIR)) {
            fs.mkdirSync(RAW_LOGS_DIR, { recursive: true });
            logger.info(`Created raw logs directory: ${RAW_LOGS_DIR}`);
        }
        const logDateTime = extractfileDateAndTime(rawContent);

        if (!logDateTime) {
            logger.warn(`Unable to extract date from raw content | File: ${originalFileName}`);
            throw new Error("Unable to extract date from log");
        }
        const logDate = logDateTime.split(" ")[0];

        const fileName = `${rto_code}_${track_name}_${logDate}.log`;
        const fullPath = path.join("uploads", "raw-logs", fileName);

        logger.info(`Saving raw log | RTO: ${rto_code} | Track: ${track_name} | Date: ${logDate} | Original: ${originalFileName}`);

        if (fs.existsSync(fullPath)) {
            await fs.promises.appendFile(
                fullPath,
                "\n" + rawContent,
                "utf8"
            );
            logger.info(`Raw log appended to existing file | Path: ${fullPath}`);
        } else {
            await fs.promises.writeFile(fullPath, rawContent, "utf8");
            logger.info(`New raw log file created | Path: ${fullPath}`);
        }

        return fullPath;
    } catch (error) {
        logger.error(`Failed to save raw content | File: ${originalFileName} | RTO: ${rto_code}`, error.message);
        throw error;
    }
}
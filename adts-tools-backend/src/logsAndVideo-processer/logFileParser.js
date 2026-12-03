import path from "path";
import {
    extractApplicantInfo,
    extractCamSource,
    extractCleanedTrackLines,
    extractDetectionTable,
    extractfileDateAndTime,
    extractRawLogSegment,
    extractResultBlock,
    extractSelfLines,
    extractTrackName,
    extractTestStartIndex,
    extractDetectionStats,
    extractTestResult,
    extractTrackLines
} from '../extraction-helper/index.js';
import { streamFiles } from "../streaming/stream.js";
import { setLogger } from "../logger/logs.js";
const logger = setLogger()


/**
 * @param {Object} options 
 * @param {string} [options.filePath] 
 * @param {string} [options.rawContent] 
 * @param {string} [options.fileName] 
 * @param {string} [options.rtoCode] 
 * @param {string} [options.trackName]
 */
export async function parseLogFile(options) {
    logger.info(`Starting parseLogFile | Mode: ${options.rawContent ? 'RAW' : 'FILE'} | File: ${options.fileName}`);
    // logger.info("RawContent Length:", options.rawContent ? options.rawContent.length : "N/A");
    try {
        let content = '';
        let fileName = options.fileName || 'unknown.log';
        let isRawMode = false;

        // ==================== DETERMINE INPUT MODE ====================
        if (options.filePath) {
            // logger.debug(`Reading file: ${options.filePath}`);
            // File Mode
            content = await streamFiles(options.filePath);
            fileName = options.fileName;
            logger.debug(`Processing raw content | Length: ${content.length} chars`);
        }
        else if (options.rawContent) {
            // Raw Content Mode
            content = options.rawContent;
            isRawMode = true;
            fileName = options.fileName;
        }
        else {
            throw new Error("Either filePath or rawContent must be provided");
        }

        if (!content || content.trim().length === 0) {
            throw new Error("Empty log content");
        }

        logger.info(`Content loaded successfully | Length: ${content.length} chars | File: ${fileName}`);

        // ==================== PARSING LOGIC (Same for both) ====================
        const isCompleteLog = content.includes("isPass") &&
            content.includes("Fetched user details") &&
            content.includes("DETECTIONS LIST TABLE");

        const selfLines = extractSelfLines(content);
        const filesDateTime = extractfileDateAndTime(content);

        if (!filesDateTime) {
            logger.warn("Date Time not found in log header");
            throw new Error("DateTime not found in log file header");
        }

        // ==================== PRIORITY LOGIC ====================

        const userRtoCode = options.rtoCode?.trim();
        const userTrackName = options.trackName?.trim();
        const extractedTrackName = extractTrackName(content);
        const finalTrackName = userTrackName || extractedTrackName;


        if (!finalTrackName) {
            logger.warn(`Track name could not be determined | User: ${userTrackName} | Extracted: ${extractedTrackName}`);
            throw new Error("Track name not found in log or provided by user");
        }
        logger.info(`Final Metadata | Track: ${finalTrackName} | RTO: ${userRtoCode} | Complete Log: ${isCompleteLog}`);
        const lines = content.split("\n");
        const applicantsData = new Map();
        let currentApplNo = null;
        let lastIsPassIndex = 0;
        let testStartLineIndex = 0;
        let lastPushedTestEntry = null;
        let lastPushedApplNo = null;
        let pendingCameras = {};

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            // let lastIsPassIndex = 0;

            if (line.includes("Tag found TESTING")) {
                testStartLineIndex = i;
            }
            // ==================== APPLICANT DETAILS ====================
            const applMatch = line.match(/Fetched user details (\d+) (.+?)(?=\s|$)/);
            if (applMatch) {
                currentApplNo = applMatch[1];
                lastIsPassIndex = testStartLineIndex;
                const applicantName = applMatch[2].trim();
                let applicantInfo = extractApplicantInfo(lines, i);
                let finalRtoCode = userRtoCode || applicantInfo.rtoCode;

                const cleanedTrackLines = extractCleanedTrackLines(lines, i);
                const trackLine = extractTrackLines(lines, i);

                if (!applicantsData.has(currentApplNo)) {
                    applicantsData.set(currentApplNo, {
                        cleanedTrackLines: cleanedTrackLines,
                        trackLine: trackLine,
                        applNo: currentApplNo,
                        name: applicantName,
                        rtoCode: finalRtoCode,
                        ...applicantInfo,
                        tests: [],
                        cameras: new Map()
                    });
                    logger.debug(`New Applicant | ApplNo: ${currentApplNo} | Name: ${applicantName}`);
                } else {
                    const existing = applicantsData.get(currentApplNo);
                    if (cleanedTrackLines && cleanedTrackLines.length > (existing.cleanedTrackLines?.length || 0)) {
                        existing.cleanedTrackLines = cleanedTrackLines;
                    }
                    if (trackLine && trackLine.length > (existing.trackLine?.length || 0)) {
                        existing.trackLine = trackLine;
                    }
                    logger.debug(`Existing Applicant Updated | ApplNo: ${currentApplNo}`);
                }
            }

            // ==================== TEST RESULT ====================
            if (/^isPass\s*:\s*(True|False)/i.test(line) && currentApplNo) {
                const resultBlock = extractResultBlock(lines, i);
                const { startIndex: testStartIndex, testTime } = extractTestStartIndex(lines, i, currentApplNo);
                const parsedResult = extractTestResult(resultBlock, finalTrackName, fileName, testTime);
                const applicant = applicantsData.get(currentApplNo);
                const newTestEntry = {
                    // trackName: finalTrackName,
                    ...parsedResult,
                    cameras: { ...pendingCameras }
                };
                applicant.tests.push(newTestEntry);
                lastPushedTestEntry = newTestEntry;
                lastPushedApplNo = currentApplNo;
                pendingCameras = {};
                logger.debug(`Test Result Parsed | Application number: ${currentApplNo} | isPass: ${parsedResult.isPass}`);
            }

            // ==================== DETECTIONS TABLE ====================
            if (line.includes("DETECTIONS LIST TABLE") && currentApplNo) {
                const camSource = extractCamSource(lines, i);
                const tableData = extractDetectionTable(lines, i);
                const stats = extractDetectionStats(tableData);
                const cameraEntry = { detections: tableData, ...stats };

                pendingCameras[camSource] = cameraEntry;

                const targetApplicant = applicantsData.get(currentApplNo);
                if (targetApplicant) {
                    targetApplicant.cameras.set(camSource, cameraEntry);
                    logger.debug(`Camera Detections Parsed | Application number: ${currentApplNo} | Camera: ${camSource} | Total: ${stats.totalDetections}`);
                } else {
                    logger.warn(`Detections table found but no matching applicant for currentApplNo=${currentApplNo} — skipping`);
                }
            }
        }

        const formattedData = prepareFormattedData(applicantsData, finalTrackName);
        logger.info(`Parsing Completed Successfully | Applicants: ${applicantsData.size} | File: ${fileName}`);
        return {
            trackName: finalTrackName,
            rtoCode: userRtoCode,
            isCompleteLog,
            selfLine: selfLines.selfLine,
            buildVersion: selfLines.buildVersion,
            buildDate: selfLines.buildDate,
            logGenerateDateTime: filesDateTime,
            rawContent: content,
            applicants: Array.from(applicantsData.values()),
            formattedApplicants: formattedData,
            fileName,
            isRawMode
        };

    } catch (error) {
        console.error("Parse Error:", error.message);
        logger.error(`Parse Failed | File: ${options.fileName || 'rawContent'} | Error: ${error.message}`);
        error.source = options.filePath || "rawContent";
        throw error;
    }
}

function prepareFormattedData(applicantsData, trackName) {
    logger.debug(`Preparing formatted data for ${applicantsData.size} applicants`);
    const applicantMap = new Map();

    for (const [applNo, data] of applicantsData) {
        if (!data.test || data.cameras.size === 0) continue;

        let camList = Array.from(data.cameras.keys()).sort((a, b) => {
            if (a === "main") return -1;
            if (b === "main") return 1;
            const ipA = a.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)/);
            const ipB = b.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)/);
            if (ipA && ipB) return parseInt(ipA[4]) - parseInt(ipB[4]);
            return a.localeCompare(b);
        });

        if (!applicantMap.has(applNo)) {
            applicantMap.set(applNo, {
                applicant_number: applNo,
                camSource: []
            });
        }
        applicantMap.get(applNo).camSource.push(...camList);
    }

    // remove duplicates
    for (const data of applicantMap.values()) {
        data.camSource = [...new Set(data.camSource)];
    }
    return Array.from(applicantMap.values());
}

import { setLogger } from "../logger/logs.js";
import { streamFiles } from "../streaming/stream.js";
import fs from "fs"
const logger = setLogger()

export function extractfileDateAndTime(content) {
    const firstFewLines = content.split('\n').slice(0, 5).join('\n');

    const match = firstFewLines.match(
        // /(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/
        /\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}(?:,\d+)?/g
    );
    return match ? match[0] : null;
}
export function extractTrackName(content) {
    const trackPatterns = [
        /Scanned at ['"](.*?)['"] track/i,
        /track name\s*:\s*([\w-]+)/i,
        /Track ([\w-]+)/i,
    ];

    const clean = (val) => {
        return val
            .trim()
            .toLowerCase()
            .replace(/\btrack\b/gi, '')
            .replace(/[\s_-]+$/g, '')
            .replace(/^[\s_-]+/g, '')
            .trim();
    };

    for (const regex of trackPatterns) {
        const match = content.match(regex);
        if (match && match[1]) {
            const result = clean(match[1]);
            if (result) return result;
        }
    }

    const fallbackMatch = content.match(/\b(serpentine|figure.?8|straight|eight|slalom|hairpin)\b/i);
    if (fallbackMatch) {
        return clean(fallbackMatch[1]);
    }

    return 'unknown';
}
export function extractResultBlock(lines, startIdx) {
    let block = '';
    for (let i = startIdx; i < Math.min(startIdx + 60, lines.length); i++) {
        block += lines[i] + '\n';
        if (lines[i].includes('formationType') || lines[i].includes('━━━━━━━━')) {
            break;
        }
    }
    return block;
}
const formationTypeMap = {
    'parallelParkingTrack': 'parallel parking',
    'serpentineTrack': 'serpentine',
    'eightTrack': 'eight',
    'reverseSTrack': 'reverse s',
    'gradientTrack': 'gradient',
};

export function extractTestResult(resultBlock, trackName, logPath, testTime) {
    const isPassMatch = resultBlock.match(/isPass\s*:\s*(True|False|true|false)/i);
    // const testTime = resultBlock.match(/^.*?(\d{2}:\d{2}:\d{2},\d{3}).*?(?:Starting Detection\.\.\.\.|Detection Started\.\.\.\.)/m)?.[1] || null;
    const rawFormationType = resultBlock.match(/formationType\s*:\s*(\w+)/)?.[1] || null;
    const normalizedFormationTrack = rawFormationType
        ? (formationTypeMap[rawFormationType] || rawFormationType)
        : null;

    // Priority: result block ka apna formationType (most reliable, per-test) > file-level/user-provided trackName fallback
    const resolvedTrackName = normalizedFormationTrack || trackName;
    return {
        trackName: resolvedTrackName,
        testTime,
        startTime: resultBlock.match(/startTime\s*:\s*([\d:]+)/)?.[1] || null,
        endTime: resultBlock.match(/endTime\s*:\s*([\d:]+)/)?.[1] || null,
        duration: parseFloat(resultBlock.match(/duration\s*:\s*([\d.]+)/)?.[1]) || 0,
        isPass: isPassMatch ? isPassMatch[1].toLowerCase() === "true" : false,
        tsv: /TSV\s*:\s*True/i.test(resultBlock),
        stdDirection: /stdDirection\s*:\s*True/i.test(resultBlock),
        rollback: /rollback\s*:\s*True/i.test(resultBlock),
        attemptedTest: /attemptedTest\s*:\s*True/i.test(resultBlock),
        improperTest: /improperTest\s*:\s*True/i.test(resultBlock),
        forwardCount: parseInt(resultBlock.match(/forward_count\s*:\s*(\d+)/)?.[1]) || 0,
        reverseCount: parseInt(resultBlock.match(/reverse_count\s*:\s*(\d+)/)?.[1]) || 0,
        kerbCount: parseInt(resultBlock.match(/kerb_count\s*:\s*(\d+)/)?.[1]) || 0,
        haltCount: parseInt(resultBlock.match(/halt_count\s*:\s*(\d+)/)?.[1]) || 0,
        rollbackInches: resultBlock.match(/rollbackInches\s*:\s*(.+)/)?.[1] || "0",
        formationType: resultBlock.match(/formationType\s*:\s*(\w+)/)?.[1] || trackName,
        image: resultBlock.match(/image\s*:\s*(.+)/)?.[1] || null,
        rawLogPath: logPath,
    };
}
export function extractCamSource(lines, startIdx) {
    for (let i = startIdx; i < Math.min(startIdx + 20, lines.length); i++) {
        const line = lines[i];

        if (line.includes('Cam Source:')) {
            return line.split(':')[1].trim();
        }

        // Alternative patterns from your log
        if (line.includes('rtsp://')) {
            const ipMatch = line.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
            if (ipMatch) return ipMatch[1];
        }

        if (line.includes('aux_')) {
            const auxMatch = line.match(/(aux_\d+)/i);
            if (auxMatch) return auxMatch[1];
        }
    }
    return 'main';
}
export function extractDetectionTable(lines, startIdx) {
    let table = '';
    let started = false;
    for (let i = startIdx; i < lines.length; i++) {
        const line = lines[i];
        // table start
        if (line.includes('+-------+') || line.includes('|     #')) {
            started = true;
        }
        if (started) {
            table += line + '\n';
        }
        // stop at next section
        if (started && line.includes('Application No.:') && i !== startIdx) {
            break;
        }
    }

    return table.trim();
}

export function extractCleanedTrackLines(lines, startIdx = 0) {
    for (let i = startIdx; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('CLEANED TRACK LINES')) {
            const match = line.match(/CLEANED TRACK LINES:\s*(\[[\s\S]*\])(?:\s*\(detection_pipeline\.py:\d+\))?$/);
            if (!match) {
                continue;
            }
            if (match[1].length > 500) {
                return match[1].trim();
            }
        }
    }
    logger.warn('[TRACK] No CLEANED TRACK LINES found');
    return '';
}
export function extractTrackLines(lines, startIdx = 0) {
    for (let i = startIdx; i < lines.length; i++) {
        const line = lines[i];

        if (line.includes('[TRACK-CONFIG]') && line.includes('TRACK LINES:') && !line.includes('CLEANED TRACK LINES')) {
            const match = line.match(/TRACK LINES:\s*(\[[\s\S]*\])(?:\s*\(detection_pipeline\.py:\d+\))?$/);
            if (!match) {
                continue;
            }
            if (match[1].length > 100) {
                return match[1].trim();
            }
        }
    }

    logger.warn('[TRACK-LINES] No TRACK LINES found');
    return '';
}

export function extractDetectionStats(tableData) {
    const rows = tableData
        .split("\n")
        .filter(r => r.trim());

    const rejectedCount =
        rows.filter(r => r.includes("|    Y")).length;

    const acceptedCount =
        rows.filter(r => r.includes("|    N")).length;

    return {
        totalDetections: rows.length,
        rejectedCount,
        acceptedCount
    };
}
export function extractSelfLines(content) {
    const cleanContent = content.replace(/\x1b\[[0-9;]*m/g, "");
    const match = cleanContent.match(/self\.lines:\s*(\[\[.*?\]\])/s);
    // if (!match) {
    //     return null;
    // }
    const selfLine = match?.[1]?.trim() || null;
    // const buildVersion = cleanContent.match(/BUILD VERSION\s*:\s*(.+?)\s*│/)?.[1]?.trim() || null;
    const buildVersion = cleanContent.match(/BUILD VERSION\s*:\s*(.+?)\s*│/)?.[1]?.trim() || cleanContent.match(/\d{4}-\d{2}-\d{2}.*?-\s*([^\s]+?\.(?:exe|py|jar))\s*-/)?.[1]?.trim();
    const buildDate = cleanContent.match(/BUILD DATE\s*:\s*(.+?)\s*│/)?.[1]?.trim() || null;
    return {
        selfLine,
        buildVersion,
        buildDate
    };
}
// Find approximate start of this test
export function extractTestStartIndex(lines, currentIndex, applNo) {
    let testTime = null;
    let startIndex = null;

    const startIndexLowerBound = Math.max(0, currentIndex - 400);
    // testTime ke liye zyada bada window — ya "New Applicant" tak jaane do
    // const testTimeLowerBound = Math.max(0, currentIndex - 2000);

    for (let j = currentIndex; j >= 0; j--) {
        if (!testTime &&
            (lines[j].includes("Starting Detection....") || lines[j].includes("Detection Started...."))) {
            // Capture only HH:MM:SS — milliseconds (,mmm) are matched but not captured
            const timeMatch = lines[j].match(/\d{4}-\d{2}-\d{2}\s+(\d{2}:\d{2}:\d{2})(?:,\d{3})?/);
            testTime = timeMatch ? timeMatch[1] : null;
        }

        if (startIndex === null && j >= startIndexLowerBound) {
            if (lines[j].includes("Tag found TESTING:")) {
                startIndex = Math.max(0, j - 5);
            }
            if (lines[j].includes("Fetched user details") && lines[j].includes(applNo)) {
                startIndex = Math.max(0, j - 30);
            }
        }

        // Stop early if we hit the previous applicant's boundary —
        // don't let testTime search bleed into a different applicant's data
        if (lines[j].includes("New Applicant") || lines[j].includes("Fetched user details")) {
            if (!lines[j].includes(applNo)) {
                break;
            }
        }

        if (startIndex !== null && testTime !== null) {
            break;
        }
    }

    if (startIndex === null) {
        startIndex = startIndexLowerBound;
    }

    return { startIndex, testTime };
}
// Extract raw log segment for this test
export function extractRawLogSegment(lines, startIdx, endIdx) {
    const safeEnd = Math.min(endIdx + 100, lines.length);
    return lines.slice(startIdx, safeEnd).join("\n");
}
//--------------------
export function extractApplicantInfo(lines, startIndex, applNo = null) {
    let rtoCode = null, cardHex = null, cardNumber = null, category = null, testDate = null;
    let unassignedCard = false, unassignedCardReason = null;

    const backwardStart = Math.max(0, startIndex - 50);

    const forwardCap = Math.min(lines.length, startIndex + 500);
    let forwardEnd = forwardCap;
    for (let k = startIndex + 1; k < forwardCap; k++) {
        if (lines[k].includes("Fetched user details") || lines[k].includes("Tag found TESTING")) {
            forwardEnd = k;
            break;
        }
    }

    for (let j = backwardStart; j < forwardEnd; j++) {
        const line = lines[j];

        if (!category && line.includes("STATUS API Request payload")) {
            const categoryMatch = line.match(/Coverage Type\s*:\s*(\w+)/) || line.match(/'type'\s*:\s*'(\w+)'/);
            if (categoryMatch) {
                category = categoryMatch[1];
            }
        }

        if (!rtoCode && line.includes("ADTS")) {
            const match = line.match(/ADTS\/([A-Z]{2}\d{2})\//i);
            if (match && match[1]) {
                rtoCode = match[1].toUpperCase();
            }
        }

        if (!rtoCode && line.includes("RTO CODE")) {
            const rtoSummaryMatch = line.match(/RTO\s*CODE\s*:\s*([A-Z]{2}\d{2})/i);
            if (rtoSummaryMatch && rtoSummaryMatch[1]) {
                rtoCode = rtoSummaryMatch[1].toUpperCase();
            }
        }

        // Fallback: rtoCode + cardNumber from JSON-style response body, e.g. 'rtoCode': 'GJ20', 'cardNumber': 'GJ20-0003'
        if (line.includes("rtoCode") || line.includes("cardNumber")) {
            if (!rtoCode) {
                const rtoJsonMatch = line.match(/['"]rtoCode['"]\s*:\s*['"]([A-Z]{2}\d{2})['"]/i);
                if (rtoJsonMatch && rtoJsonMatch[1]) {
                    rtoCode = rtoJsonMatch[1].toUpperCase();
                }
            }
            if (!cardNumber) {
                const cardNumberMatch = line.match(/['"]cardNumber['"]\s*:\s*['"]([^']+)['"]/i);
                if (cardNumberMatch && cardNumberMatch[1]) {
                    cardNumber = cardNumberMatch[1];
                }
            }
        }
        // Test Date from path
        if (!testDate && line.includes("D:/ADTS/")) {
            const dateMatch = line.match(/(\d{2}-\d{2}-\d{4})/);
            if (dateMatch) {
                testDate = dateMatch[1];
            }
        }
        // Unassigned-card detection (404: card not linked to any applicant)
        if (!unassignedCard && line.includes("not assigned to any user")) {
            unassignedCard = true;
            unassignedCardReason = "RFID card is not assigned to any user";

            // In this scenario applicant lookup failed, so try to still capture rtoCode/cardNumber/hexCode from this same line
            if (!rtoCode) {
                const rtoJsonMatch = line.match(/['"]rtoCode['"]\s*:\s*['"]([A-Z]{2}\d{2})['"]/i);
                if (rtoJsonMatch && rtoJsonMatch[1]) {
                    rtoCode = rtoJsonMatch[1].toUpperCase();
                }
            }
            if (!cardNumber) {
                const cardNumberMatch = line.match(/['"]cardNumber['"]\s*:\s*['"]([^']+)['"]/i);
                if (cardNumberMatch && cardNumberMatch[1]) {
                    cardNumber = cardNumberMatch[1];
                }
            }
            if (!cardHex) {
                const hexCodeMatch = line.match(/['"]hexCode['"]\s*:\s*['"]([^']+)['"]/i);
                if (hexCodeMatch && hexCodeMatch[1]) {
                    cardHex = hexCodeMatch[1];
                }
            }
        }

        if (!testDate) {
            const timestampMatch = line.match(/^(\d{4}-\d{2}-\d{2})/);
            if (timestampMatch) {
                const [year, month, day] = timestampMatch[1].split('-');
                testDate = `${day}-${month}-${year}`;
            }
        }

        if (!cardHex && line.includes("Tag found TESTING")) {
            const cardHexMatch = line.match(/\{'([^']+)'\}/);
            if (cardHexMatch) {
                cardHex = cardHexMatch[1];
            }
        }
    }

    return { rtoCode, cardHex, cardNumber, category, testDate };
}
//= ============================  Read file from upload file  =========================================



import { setLogger } from "../logger/logs.js";
import { testSchema, uploadJob } from "../schema/test.schema.js";
import { testReportSchema } from "../schema/testReport.schema.js";
import { streamFiles } from "../streaming/stream.js";
const logger = setLogger()


export async function extractRawLogSegmentLive(filePath, targetApplNo, testStartTime, testTime) {
    let content;
    if (filePath.startsWith("http")) {
        const response = await fetch(filePath);
        if (!response.ok) throw new Error(`Azure fetch failed: ${response.status}`);
        content = await response.text();
    } else {
        content = await streamFiles(filePath);
    }

    if (!content) {
        console.log("DEBUG File content is empty");
        return null;
    }

    const lines = content.split(/\r?\n/);

    // 1. Identify Detection Start Lines
    const startIndices = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.includes("Starting Detection....") || line.includes("Detection Started....") || line.includes("Detection Started")) {
            startIndices.push(i);
        }
    }

    // Fallback: Agar "Starting Detection" marker nahi milta, toh pooray file content ko 1 segment maano
    if (startIndices.length === 0) {
        console.log("DEBUG No detection-start markers found, treating whole file as single segment");
        startIndices.push(0);
    }

    // 2. Build Segments Array
    const segments = startIndices.map((startIdx, idx) => {
        const nextStartIdx = startIndices[idx + 1];
        const endIdx = nextStartIdx !== undefined ? nextStartIdx - 1 : lines.length - 1;
        return {
            startIdx,
            endIdx,
            text: lines.slice(startIdx, nextStartIdx !== undefined ? nextStartIdx : lines.length).join("\n")
        };
    });

    const cleanAppNo = targetApplNo ? String(targetApplNo).trim() : null;

    // 3. Filter Segments containing target Applicant Number
    let candidateSegments = segments;
    if (cleanAppNo) {
        const appMatched = segments.filter(seg => seg.text.includes(cleanAppNo));
        if (appMatched.length > 0) {
            candidateSegments = appMatched;
            console.log(`DEBUG Filtered ${candidateSegments.length} segment(s) matching ApplNo: ${cleanAppNo}`);
        } else {
            console.log(`DEBUG ApplNo ${cleanAppNo} direct search failed in individual segments. Searching across file.`);
        }
    }

    const cleanStartTime = testStartTime ? String(testStartTime).trim() : null;
    const cleanTestTime = testTime ? String(testTime).trim() : null;
    const timeTarget = cleanStartTime || cleanTestTime;

    // ================= Priority 1: Full / Partial Time Matching =================
    if (timeTarget) {
        const hhmmss = timeTarget.split(".")[0]; // "17:10:08"
        const hhmm = hhmmss.slice(0, 5);         // "17:10"

        // Step A: Check for Exact HH:MM:SS anywhere in segment text
        for (const seg of candidateSegments) {
            if (seg.text.includes(hhmmss)) {
                console.log("DEBUG matched segment by HH:MM:SS time string:", hhmmss);
                return seg.text;
            }
        }

        // Step B: Check for HH:MM fallback anywhere in segment text
        for (const seg of candidateSegments) {
            if (seg.text.includes(hhmm)) {
                console.log("DEBUG matched segment by HH:MM fallback time string:", hhmm);
                return seg.text;
            }
        }
    }

    // ================= Priority 2: Fallback to Candidate Segment for Applicant =================
    if (candidateSegments.length > 0 && cleanAppNo) {
        console.log("DEBUG time match failed, falling back to first candidate segment for ApplNo:", cleanAppNo);
        return candidateSegments[0].text;
    }

    // ================= Priority 3: Fallback to whole matching lines for Applicant =================
    if (cleanAppNo) {
        const applicantLines = lines.filter(l => l.includes(cleanAppNo));
        if (applicantLines.length > 0) {
            console.log(`DEBUG Returning ${applicantLines.length} raw lines matching applicant number`);
            return applicantLines.join("\n");
        }
    }

    console.log("DEBUG no segment matched after all fallbacks");
    return null;
}
export function extractApplicantsBasicInfoForMiddleware(lines) {
    const applicants = [];
    let currentApplNo = null;
    let currentTestTime = null;
    let currentStartTimeFallback = null;
    let pendingTestTime = null;

    function flushCurrentApplicant() {
        if (!currentApplNo) return;

        const finalTestTime = currentTestTime || currentStartTimeFallback || null;

        if (finalTestTime) {
            applicants.push({ applNo: currentApplNo, testTime: finalTestTime });
        } else {
            // Neither detection timestamp nor startTime found for this applicant.
            // Treat as corrupt — skip entirely, do not include in results.
            logger.warn(`Skipping applicant ${currentApplNo} — no detection time or startTime found (treated as corrupt)`);
        }
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Detection timestamp — always belongs to whichever applNo comes NEXT
        if (line.includes("Starting Detection....") || line.includes("Detection Started....")) {
            const timeMatch = line.match(/\d{4}-\d{2}-\d{2}\s+(\d{2}:\d{2}:\d{2},\d{3})/);
            if (timeMatch) {
                pendingTestTime = timeMatch[1];
            }
        }

        // Fallback: startTime field inside the current applicant's own result block
        // (only capture the first one seen, and only if no detection time is already assigned)
        if (currentApplNo && !currentTestTime && !currentStartTimeFallback) {
            const startTimeMatch = line.match(/\bstartTime\s*:\s*([\d:]+)/i);
            if (startTimeMatch) {
                currentStartTimeFallback = startTimeMatch[1];
            }
        }

        const applNoMatch = line.match(/ApplNo\s*[:=]\s*(\d+)/i);
        if (applNoMatch) {
            const foundApplNo = applNoMatch[1];

            // Only act when applNo actually changes — repeated mentions of the
            // same applNo (Fetched user details, camera detection lines, etc.)
            // must NOT reset or reassign anything.
            if (foundApplNo !== currentApplNo) {
                // Flush the previous applicant (detection time, or startTime fallback, or skip if neither)
                flushCurrentApplicant();

                currentApplNo = foundApplNo;
                // Assign the detection time that occurred just before this applNo
                currentTestTime = pendingTestTime;
                currentStartTimeFallback = null;
                pendingTestTime = null;
            }
        }
    }

    // Flush the last applicant in the file
    flushCurrentApplicant();

    return applicants;
}

export function timeMatchesHHMMSS(dbTime, queryTime) {
    if (!dbTime || !queryTime) return false;
    const dbPart = dbTime.toString().slice(0, 8);
    const queryPart = queryTime.toString().slice(0, 8)
    return dbPart === queryPart;
}

// ==================== HELPER: normalize any local path to start from "uploads/" ====================
function normalizeToUploadsPath(fullPath) {
    if (!fullPath) return null;
    const normalized = fullPath.replace(/\\/g, '/'); // windows backslash safety
    const uploadsIndex = normalized.indexOf('uploads/');
    if (uploadsIndex === -1) return null;
    return `/${normalized.substring(uploadsIndex)}`;
}

// ==================== HELPER: extract camera number from camSource (e.g. "*.*.*.19" -> "19", "main" -> "main") ====================
function extractCamNumberFromCamSource(camSource) {
    if (!camSource) return null;
    const trimmed = camSource.trim();

    if (trimmed.toLowerCase() === 'main') {
        return 'main';
    }

    const parts = trimmed.split('.');
    const last = parts[parts.length - 1];
    return /^\d+$/.test(last) ? last : null;
}

// ==================== HELPER: extract camera number/key from video filename ====================
function extractCamNumberFromFileName(fileName) {
    if (!fileName) return null;

    if (/cam_footage/i.test(fileName)) {
        return 'main';
    }

    const match = fileName.match(/_cam_(\d+)_/i);
    return match ? match[1] : null;
}

// ==================== HELPER: build thumbnailUrl for a job, local or azure ====================
function buildThumbnailUrl(job) {
    if (!job) return null;

    // Azure case — thumbnailUrl already a full blob URL
    if (job.thumbnailUrl && job.uploadType !== 'local') {
        return job.thumbnailUrl;
    }

    // Local case — thumbnailPath 
    if (job.thumbnailPath) {
        return normalizeToUploadsPath(job.thumbnailPath);
    }

    if (job.thumbnailUrl) {
        return job.thumbnailUrl;
    }

    return null;
}

// ==================== MAIN REUSABLE HELPER: attach thumbnailUrl to a list of detection docs ====================
/**
 * @param {Array} detections 
 * @param {Object} applicant 
 * @param {String} applicant_no 
 * @returns {Promise<Array>} 
 */
export async function attachThumbnailsToDetections(detections, applicant, applicant_no) {
    if (!detections || detections.length === 0) return detections;

    try {
        let testReportId = null;

        const sampleVideoJob = await uploadJob.findOne({
            fileName: new RegExp(`^${applicant_no}_`),
            testReportId: { $ne: null }
        }).select('testReportId').lean();

        if (sampleVideoJob?.testReportId) {
            testReportId = sampleVideoJob.testReportId;
            logger.debug(`TestReportId matched via video filename | Applicant: ${applicant_no} | TestReportId: ${testReportId}`);
        }

        if (!testReportId && applicant.logFileId) {
            const testReport = await testReportSchema.findOne({ logFileId: applicant.logFileId }).select('_id').lean();
            if (testReport) testReportId = testReport._id;
        }

        if (!testReportId && applicant.rtoCode && applicant.testDate) {
            let normalizedDate = null;
            const parts = applicant.testDate.split('-');
            if (parts.length === 3) {
                normalizedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
            if (normalizedDate) {
                const testReport = await testReportSchema
                    .findOne({ rtoCode: applicant.rtoCode, date: normalizedDate })
                    .select('_id')
                    .lean();
                if (testReport) {
                    testReportId = testReport._id;
                    logger.debug(`TestReport matched via rtoCode+date fallback (least reliable) | Applicant: ${applicant_no}`);
                }
            }
        }

        if (!testReportId) {
            logger.warn(`No testReportId resolved for applicant ${applicant_no} — thumbnails skipped`);
            return detections.map(doc => ({ ...doc, thumbnailUrl: null }));
        }

        const VIDEO_EXT_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv|webm)$/i;
        const videoJobs = await uploadJob.find({
            testReportId: testReportId
        }).select('fileName thumbnailPath thumbnailUrl uploadType').lean();

        const relevantVideoJobs = videoJobs.filter(job => VIDEO_EXT_REGEX.test(job.fileName));

        const camNumberToJob = {};
        for (const job of relevantVideoJobs) {
            const camNum = extractCamNumberFromFileName(job.fileName);
            if (!camNum) continue;

            const existing = camNumberToJob[camNum];
            if (!existing || (!existing.thumbnailUrl && !existing.thumbnailPath && (job.thumbnailUrl || job.thumbnailPath))) {
                camNumberToJob[camNum] = job;
            }
        }

        return detections.map(doc => {
            const camNum = extractCamNumberFromCamSource(doc.camSource);
            const matchedJob = camNum ? camNumberToJob[camNum] : null;
            return {
                ...doc,
                thumbnailUrl: matchedJob ? buildThumbnailUrl(matchedJob) : null
            };
        });
    } catch (thumbErr) {
        logger.warn(`Failed to attach thumbnails for applicant ${applicant_no}: ${thumbErr.message}`);
        return detections.map(doc => ({ ...doc, thumbnailUrl: null }));
    }
}
export async function recomputeTotalAttempts(applicantId) {
    // 1. Fetch startTime, testTime, and trackName
    const tests = await testSchema
        .find({ applicantId })
        .select('_id startTime testTime trackName')
        .lean();

    if (!tests || tests.length === 0) return;

    const parseTimeToSeconds = (timeStr) => {
        if (!timeStr) return null;

        const parts = String(timeStr).trim().split(':');
        if (parts.length === 3) {
            const h = parseInt(parts[0], 10);
            const m = parseInt(parts[1], 10);
            const s = parseInt(parts[2], 10);
            if (!isNaN(h) && !isNaN(m) && !isNaN(s)) {
                return (h * 3600) + (m * 60) + s;
            }
        }

        const parsedTimestamp = Date.parse(timeStr);
        if (!isNaN(parsedTimestamp)) return parsedTimestamp;

        return null;
    };

    // 2. Track-wise grouping 
    const testsByTrack = tests.reduce((acc, test) => {
        const trackKey = test.trackName || "unknown_track";
        if (!acc[trackKey]) acc[trackKey] = [];
        acc[trackKey].push(test);
        return acc;
    }, {});

    const bulkOps = [];

    for (const trackKey of Object.keys(testsByTrack)) {
        const trackTests = testsByTrack[trackKey];


        trackTests.sort((a, b) => {
            const timeA = parseTimeToSeconds(a.startTime) ?? parseTimeToSeconds(a.testTime) ?? 0;
            const timeB = parseTimeToSeconds(b.startTime) ?? parseTimeToSeconds(b.testTime) ?? 0;
            return timeA - timeB;
        });

        const totalCount = trackTests.length;

        trackTests.forEach((test, index) => {
            bulkOps.push({
                updateOne: {
                    filter: { _id: test._id },
                    update: {
                        $set: {
                            testAttemptNumber: index + 1,
                            totalTestAttempts: totalCount
                        }
                    }
                }
            });
        });
    }

    if (bulkOps.length > 0) {
        await testSchema.bulkWrite(bulkOps);
    }

    logger.info(`Attempt numbers recomputed (track-wise) | ApplicantId: ${applicantId} | Tracks: ${Object.keys(testsByTrack).length}`);
}

export const getTestTimestampSeconds = (test) => {
    const timeStr = test?.startTime || test?.testTime;
    if (!timeStr) return 0;

    const parts = String(timeStr).trim().split(':');
    if (parts.length === 3) {
        const h = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const s = parseInt(parts[2], 10);
        if (!isNaN(h) && !isNaN(m) && !isNaN(s)) {
            return (h * 3600) + (m * 60) + s;
        }
    }
    return 0;
};
// export const processAndSortTests = (tests = []) => {
//     if (!Array.isArray(tests) || tests.length === 0) return [];

//     // 1. Group by trackName
//     const testsByTrack = tests.reduce((acc, test) => {
//         const testObj = test.toObject ? test.toObject() : { ...test };
//         const trackKey = testObj.trackName || "unknown_track";
//         if (!acc[trackKey]) acc[trackKey] = [];
//         acc[trackKey].push(testObj);
//         return acc;
//     }, {});

//     const processedTests = [];

//     // 2. Track-wise sorting & attempts indexing
//     for (const trackKey of Object.keys(testsByTrack)) {
//         // Track ke andar Time sequence sort
//         const sortedTrackTests = testsByTrack[trackKey].sort((a, b) =>
//             getTestTimestampSeconds(a) - getTestTimestampSeconds(b)
//         );

//         const totalCount = sortedTrackTests.length;

//         sortedTrackTests.forEach((testObj, index) => {
//             processedTests.push({
//                 ...testObj,
//                 testAttemptNumber: index + 1,       
//                 totalTestAttempts: totalCount,        
//                 isFinalTest: index === totalCount - 1  
//             });
//         });
//     }

//     return processedTests.sort((a, b) => 
//         getTestTimestampSeconds(a) - getTestTimestampSeconds(b)
//     );
// };

// Helper to sort tests chronologically and assign track-wise attempt details
export const processAndSortTests = (tests = []) => {
    if (!Array.isArray(tests) || tests.length === 0) return [];

    // 1. Group tests by trackName
    const testsByTrack = tests.reduce((acc, test) => {
        const testObj = test.toObject ? test.toObject() : { ...test };
        const trackKey = testObj.trackName || "unknown_track";
        if (!acc[trackKey]) acc[trackKey] = [];
        acc[trackKey].push(testObj);
        return acc;
    }, {});

    const processedTests = [];

    // 2. Assign attempt numbers isolated per track
    for (const trackKey of Object.keys(testsByTrack)) {
        const sortedTrackTests = testsByTrack[trackKey].sort((a, b) =>
            getTestTimestampSeconds(a) - getTestTimestampSeconds(b)
        );

        const totalCount = sortedTrackTests.length;

        sortedTrackTests.forEach((testObj, index) => {
            processedTests.push({
                ...testObj,
                testAttemptNumber: index + 1,          // Current attempt in this specific track
                totalTestAttempts: totalCount,          // Total attempts in this specific track
                isFinalTest: index === totalCount - 1   // Final test in this specific track
            });
        });
    }

    // 3. Keep final output sorted chronologically by overall time
    return processedTests.sort((a, b) => 
        getTestTimestampSeconds(a) - getTestTimestampSeconds(b)
    );
};

export function normalizeTimeString(timeVal) {
    if (!timeVal) return "";
    let str = String(timeVal).trim();
    if (str.includes("T")) {
        // Extract time part from ISO string e.g. "2026-08-05T10:28:43.000Z" -> "10:28:43"
        str = str.split("T")[1].split(".")[0];
    }
    return str;
}

export function timeMatches(timeA, timeB) {
    const normA = normalizeTimeString(timeA);
    const normB = normalizeTimeString(timeB);
    if (!normA || !normB) return false;

    // Exact match or partial match (e.g., "10:28:43" includes "10:28:43" or "10:28")
    return normA === normB || normA.includes(normB) || normB.includes(normA);
}
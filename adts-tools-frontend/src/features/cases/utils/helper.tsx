import toast from "react-hot-toast";
import JSZip from "jszip";
import type { Case, CaseData } from "../types/types";
import {
  fetchCaseSummaryV2,
  fetchCaseReportSummary,
  fetchFilterLogs,
  fetchApplicantListByRtoAndDate,
  saveCaseReport,
  updateCaseIssue,
  updateLogFilePinStatus,
} from "../../../services/analyser-service";
import type { VideoItem } from "../components/VideoUploader";
import type { NavigateFunction } from "react-router-dom";
export const handleCopy = (text: string | undefined, message: string) => {
  if (!text) {
    toast.error("Nothing to copy!");
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(message))
    .catch(() => toast.error("Failed to copy!"));
};

export const resolveDownloadUrl = (file: any): string => {
  const API_URL = import.meta.env.VITE_API_UPLOAD_URL;
  const SERVER_URL = new URL(API_URL).origin;

  let url = file.downloadUrl || "";
  if (file.streamUrl) {
    if (file.streamUrl.startsWith("http")) {
      url = file.streamUrl;
    } else {
      url = `${API_URL}/testreport${file.streamUrl}`;
    }
  }

  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  return `${SERVER_URL}${url}`;
};

export const handleDownload = async (url: string, fileName: string) => {
  const toastId = toast.loading(`Downloading ${fileName}...`);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Network response was not ok.");
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
    toast.success("Download started!", { id: toastId });
  } catch (error) {
    console.error("Download error:", error);
    toast.error("Download failed. Opening in new tab as fallback.", {
      id: toastId,
    });
    window.open(url, "_blank");
  }
};

export const handleDownloadAsZip = async (caseData: any) => {
  const files = caseData.files;
  if (!files || files.length === 0) {
    toast.error("No files to zip.");
    return;
  }

  const toastId = toast.loading("Creating ZIP file...");
  const zip = new JSZip();

  const downloadPromises = files.map((file: any) => {
    const url = resolveDownloadUrl(file);
    return fetch(url)
      .then((response) => {
        if (!response.ok) {
          console.error(`Failed to fetch ${file.fileName}`);
          return null;
        }
        return response.blob();
      })
      .then((blob) => {
        if (blob) {
          zip.file(file.fileName, blob);
        }
      });
  });

  await Promise.all(downloadPromises);

  if (Object.keys(zip.files).length === 0) {
    toast.error("Could not fetch any files to create ZIP.", { id: toastId });
    return;
  }

  try {
    const zipBlob = await zip.generateAsync({ type: "blob" });
    const rtoCode = caseData.testReportId?.rtoCode || "RTO";
    const appNo = caseData.applicant_no || "Applicant";
    const date = caseData.testReportId?.date
      ? new Date(caseData.testReportId.date).toISOString().split("T")[0]
      : "Date";
    const zipFileName = `${rtoCode}_${appNo}_${date}.zip`;

    const link = document.createElement("a");
    link.href = URL.createObjectURL(zipBlob);
    link.download = zipFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    toast.success("ZIP file downloaded!", { id: toastId });
  } catch (error) {
    toast.error("Failed to create ZIP file.", { id: toastId });
    console.error("ZIP creation error:", error);
  }
};

export const getSummary = (iss: Case) => {
  const parts = [];
  if (iss.data.applicantNo) parts.push(`App No: ${iss.data.applicantNo}`);
  if (iss.data.fg) parts.push(iss.data.fg);
  if (iss.data.track) parts.push(iss.data.track);
  if (iss.data.reason && iss.data.reason.length > 0)
    parts.push(iss.data.reason.join(", "));
  return parts.join(" · ");
};

export const getVideoMimeType = (url: string) => {
  const ext = url.split(".").pop()?.toLowerCase();

  switch (ext) {
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "ogg":
    case "ogv":
      return "video/ogg";
    case "mov":
      return "video/quicktime";
    case "m4v":
      return "video/x-m4v";
    case "3gp":
      return "video/3gpp";
    case "avi":
      return "video/x-msvideo";
    case "mkv":
      return "video/x-matroska";
    case "wmv":
      return "video/x-ms-wmv";
    case "flv":
      return "video/x-flv";
    case "mpeg":
    case "mpg":
      return "video/mpeg";
    default:
      return "";
  }
};

export const fetchSummary = async (
  setIssueSummary: React.Dispatch<React.SetStateAction<any>>,
) => {
  try {
    const response = await fetchCaseSummaryV2();
    const summaryData = response.data.data || {};

    const datesWithIssues = new Set<string>();
    const dateToRtoMapping = new Map<string, Set<string>>();
    const dateToStatusMap = new Map<
      string,
      { resolved: number; rejected: number; total: number }
    >();

    Object.entries(summaryData).forEach(([date, rtoData]) => {
      const formattedDate = new Date(date).toISOString().split("T")[0];
      datesWithIssues.add(formattedDate);
      const rtoCodes = Object.keys(rtoData as object);
      dateToRtoMapping.set(formattedDate, new Set(rtoCodes));

      if (response.data.success) {
        let dailyTotal = 0;
        let dailyResolved = 0;
        Object.values(rtoData as object).forEach((rtoStats) => {
          dailyTotal += rtoStats.total || 0;
          dailyResolved += rtoStats.resolved || 0;
        });
        dateToStatusMap.set(formattedDate, {
          resolved: dailyResolved,
          rejected: Math.max(0, dailyTotal - dailyResolved),
          total: dailyTotal,
        });
      }
    });

    setIssueSummary({
      dates: datesWithIssues,
      dateToRtoMap: dateToRtoMapping,
      v2Data: summaryData,
      dateToStatusMap,
    });
  } catch (error) {
    console.error("V2 summary API failed, falling back to V1:", error);
    try {
      const response = await fetchCaseReportSummary();
      const summaryData = response.data.data || {};

      const datesWithIssues = new Set<string>();
      const dateToRtoMapping = new Map<string, Set<string>>();

      Object.entries(summaryData).forEach(([date, rtoCodes]) => {
        const formattedDate = new Date(date).toISOString().split("T")[0];
        datesWithIssues.add(formattedDate);
        dateToRtoMapping.set(formattedDate, new Set(rtoCodes as string[]));
      });
      setIssueSummary({
        dates: datesWithIssues,
        dateToRtoMap: dateToRtoMapping,
        v2Data: null,
        dateToStatusMap: new Map(),
      });
    } catch (v1Error) {
      console.error("Failed to fetch V1 issue summary as well:", v1Error);
    }
  }
};

export const handleAnalyze = async (
  {
    analyzeRto,
    analyzeTrack,
    analyzeDate,
    applicantNo,
    startTime,
  }: {
    analyzeRto: string;
    analyzeTrack: string;
    analyzeDate: string;
    applicantNo?: string;
    startTime?: string;
  },
  navigate: NavigateFunction,
) => {
  if (!analyzeRto || !analyzeTrack || !analyzeDate || !startTime) {
    toast.error("Missing RTO, Track, or Date to analyze.");
    return;
  }

  const formattedDate = analyzeDate.split("T")[0];
  const toastId = toast.loading("Fetching analyzed logs...");

  try {
    const response = await fetchFilterLogs(
      analyzeRto,
      analyzeTrack,
      formattedDate,
    );
    const data = response.data;

    if (
      !data ||
      data.length === 0 ||
      data.success === false ||
      (Array.isArray(data.data) && data.data.length === 0)
    ) {
      toast.error(
        data?.message || "No logs found matching the applied filters",
        { id: toastId },
      );
      return;
    }

    toast.success(data.message || "Logs fetched successfully!", { id: toastId });

    let plotterUrl = `/plotter?rto=${encodeURIComponent(analyzeRto)}&track=${encodeURIComponent(analyzeTrack)}&testDate=${encodeURIComponent(formattedDate)}${startTime ? `&startTime=${encodeURIComponent(startTime)}` : ""}`;
    if (applicantNo) {
      plotterUrl += `&applicant_no=${encodeURIComponent(applicantNo)}`;
    }

    navigate(plotterUrl, { state: { analysisPayload: data } });
  } catch (error: any) {
    toast.error(
      error.response?.data?.error ||
        error.response?.data?.message ||
        error.message ||
        "Failed to fetch analyzed logs.",
      { id: toastId },
    );
  }
};

export const fetchApplicants = async (
  rto: string,
  date: string,
  setApplicants: React.Dispatch<React.SetStateAction<any[]>>,
) => {
  try {
    const response = await fetchApplicantListByRtoAndDate(rto, date);
    let data = response.data;
    let appList: any[] = [];
    if (data && data.success === false) {
      setApplicants([]);
      toast.error(data.message || "Failed to fetch applicant list");
      return;
    }

    toast.success(
      response.data.message || "Applicant list fetched successfully!",
    );

    // ... (rest of the complex parsing logic remains the same)
    if (data?.data?.[0]?.applicants && Array.isArray(data.data[0].applicants)) {
      appList = data.data[0].applicants;
    } else if (data?.data?.[0]?.applicant_data && Array.isArray(data.data[0].applicant_data)) {
      appList = data.data[0].applicant_data;
    } else if (Array.isArray(data)) {
      appList = data;
    } else if (data && typeof data === "object") {
        const possibleArray = data.data || data.applicant_data || data.Applicant_data || data.applicants || [];
        if (Array.isArray(possibleArray)) {
            appList = possibleArray.flatMap((a: any) => {
                if (a.applicants && Array.isArray(a.applicants)) return a.applicants;
                if (a.applicant_data && Array.isArray(a.applicant_data)) return a.applicant_data;
                return a;
            });
        } else if (data.data && Array.isArray(data.data.data)) {
            appList = data.data.data;
        }
    }

    const formattedApps = appList
      .map((a: any) =>
        typeof a === "string"
          ? { applicant_number: a }
          : {
              applicant_number: a.applicant_number || a.applicant_no || a.applicantNo,
              name: a.name,
              testDate: a.testDate,
              startTime: a.startTime,
              trackName: a.trackName,
            },
      )
      .filter((a) => a.applicant_number);

    const uniqueApps = Array.from(
      new Map(formattedApps.map((item) => [item.applicant_number, item])).values(),
    );
    setApplicants(uniqueApps);
  } catch (error) {
    console.error("Failed to fetch applicant list:", error);
    setApplicants([]);
  }
};

export const handleApplicantSelect = (
  caseId: number,
  selectedApp: any,
  updateCase: (id: number, updateFn: (data: CaseData) => CaseData) => void,
  setActiveDropdown: React.Dispatch<React.SetStateAction<number | null>>,
) => {
  let fg: "TW" | "LMV" | undefined;
  const track: string | undefined = selectedApp.trackName;

  if (track && ["Serpentine"].includes(track)) {
    fg = "TW";
  } else if (
    track &&
    ["Parallel parking", "Gradient", "English eight", "Reverse S"].includes(
      track,
    )
  ) {
    fg = "LMV";
  }

  updateCase(caseId, (data) => ({
    ...data,
    applicantNo: selectedApp.applicant_number,
    fg,
    track,
    vehicle: undefined,
  }));
  setActiveDropdown(null);
};

export const handleUpdateCaseStatus = async (
  caseId: string,
  status: "Resolved" | "Rejected",
  state: {
    reports: any[];
    resolutionState: {
      [key: string]: { reason: string; mode: "resolving" | "rejecting" | null };
    };
    resultsTab: "all" | "pending" | "resolved" | "rejected" | "pinned";
  },
  setters: {
    setReports: React.Dispatch<React.SetStateAction<any[]>>;
    setResolutionState: React.Dispatch<React.SetStateAction<any>>;
    setActiveActionCaseId: React.Dispatch<React.SetStateAction<string | null>>;
    setExpandedReports: React.Dispatch<React.SetStateAction<Set<string>>>;
    fetchSummary: () => void;
  },
) => {
  const reason = state.resolutionState[caseId]?.reason;
  if (!reason) {
    toast.error("A reason is required to proceed.");
    return;
  }

  const toastId = toast.loading(`Updating Case to ${status}...`);
  try {
    const formData = new FormData();
    formData.append(
      "action",
      JSON.stringify({ status, reason, remarks: "" }),
    );

    const response = await updateCaseIssue(caseId, formData);
    const data = response.data;

    if (data && data.success) {
      toast.success(data.message || "Case status updated successfully!", {
        id: toastId,
      });
      setters.setReports((prevReports) =>
        prevReports.map((report) =>
          report._id === caseId
            ? { ...report, action: { status, reason, remarks: "" } }
            : report,
        ),
      );
      setters.setResolutionState((prev: any) => {
        const newState = { ...prev };
        delete newState[caseId];
        return newState;
      });
      setters.setActiveActionCaseId(null);
      setters.fetchSummary();

      let currentFilteredReports = state.reports;
      if (state.resultsTab === "pinned") {
        currentFilteredReports = state.reports.filter(
          (report) => report.testReportId?.logFileId?.isPinned,
        );
      } else if (state.resultsTab !== "all") {
        currentFilteredReports = state.reports.filter(
          (report) =>
            (report.action?.status || "pending").toLowerCase() ===
            state.resultsTab,
        );
      }

      const currentIndex = currentFilteredReports.findIndex(
        (r) => r._id === caseId,
      );

      if (
        currentIndex > -1 &&
        currentIndex < currentFilteredReports.length - 1
      ) {
        const nextReport = currentFilteredReports[currentIndex + 1];
        setters.setExpandedReports(new Set([nextReport._id]));
      }
    } else {
      throw new Error(data.message || "Failed to update status.");
    }
  } catch (error: any) {
    const errorMessage =
      error.response?.data?.message ||
      error.message ||
      "An error occurred while updating the Case.";
    toast.error(errorMessage, { id: toastId });
  }
};

export const togglePin = async (
  caseData: any,
  setReports: React.Dispatch<React.SetStateAction<any[]>>,
) => {
  const logFileId = caseData.testReportId?.logFileId?._id;
  if (!logFileId) {
    toast.error("Log file ID not found for this Case.");
    return;
  }

  const isCurrentlyPinned = caseData.testReportId?.logFileId?.isPinned;
  const newPinStatus = !isCurrentlyPinned;
  const action = newPinStatus ? "Pinning" : "Unpinning";

  const toastId = toast.loading(`${action} Case...`);

  try {
    // updateLogFilePinStatus expects a string for the pin status, convert boolean to string
    await updateLogFilePinStatus(logFileId, String(newPinStatus));
    toast.success(`Case ${action.toLowerCase()} successful!`, {
      id: toastId,
    });
    setReports((prevReports) =>
      prevReports.map((report) =>
        report._id === caseData._id
          ? {
              ...report,
              testReportId: {
                ...report.testReportId,
                logFileId: {
                  ...report.testReportId.logFileId,
                  isPinned: newPinStatus,
                },
              },
            }
          : report,
      ),
    );
  } catch (error: any) {
    toast.error(
      error.response?.data?.message ||
        `Failed to ${action.toLowerCase()} Case.`,
      { id: toastId },
    );
  }
};

export const toggleReport = (
  id: string,
  setExpandedReports: React.Dispatch<React.SetStateAction<Set<string>>>,
) => {
  setExpandedReports((prev) => {
    const next = new Set<string>();
    if (!prev.has(id)) {
      next.add(id);
    }
    return next;
  });
};

export const handleDownloadAll = async (files: any[]) => {
  if (!files?.length) return;

  const toastId = toast.loading(`Downloading ${files.length} file(s)...`);

  const downloadPromises = files.map((f) => {
    const url = resolveDownloadUrl(f);
    return fetch(url)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Network response was not ok for ${f.fileName}`);
        }
        return response.blob();
      })
      .then((blob) => {
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = f.fileName || "download";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(blobUrl);
        return { status: "fulfilled", value: f.fileName };
      })
      .catch((error) => {
        console.error(`Download failed for ${f.fileName}:`, error);
        window.open(url, "_blank");
        return {
          status: "rejected",
          reason: `Failed to download ${f.fileName}`,
        };
      });
  });

  const results = await Promise.allSettled(downloadPromises);
  const successfulDownloads = results.filter(
    (r) => r.status === "fulfilled" && r.value.status === "fulfilled",
  ).length;

  if (successfulDownloads === files.length) {
    toast.success(`All ${files.length} files downloaded successfully.`, {
      id: toastId,
    });
  } else {
    toast.error(
      `Downloaded ${successfulDownloads} of ${files.length} files. Some downloads may have failed or opened in a new tab.`,
      { id: toastId, duration: 5000 },
    );
  }
};

export const saveForm = async (
  { rto, date, totalLmv, totalTw, Cases }: { rto: string; date: string; totalLmv: string; totalTw: string; Cases: Case[] },
  setters: {
    setIsSaving: React.Dispatch<React.SetStateAction<boolean>>;
    setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
    setCases: React.Dispatch<React.SetStateAction<Case[]>>;
    setCaseCounter: React.Dispatch<React.SetStateAction<number>>;
    setTotalLmv: React.Dispatch<React.SetStateAction<string>>;
    setTotalTw: React.Dispatch<React.SetStateAction<string>>;
    fetchSummary: () => void;
    fetchCases: (cursor: string | null) => void;
  },
) => {
  if (!rto || !date) {
    toast.error("Please fill in the required Session Details.");
    return;
  }

  setters.setIsSaving(true);

  const formData = new FormData();
  formData.append("rtoCode", rto);
  formData.append("date", date);
  formData.append("lmvTest", (parseInt(totalLmv) || 0).toString());
  formData.append("twTest", (parseInt(totalTw) || 0).toString());

  const casesArray = Cases.map((iss) => {
    const vehicleColor = [
      iss.data.colors.c1 ? iss.data.colorVals.c1 : null,
      iss.data.colors.c2 ? iss.data.colorVals.c2 : null,
    ]
      .filter(Boolean)
      .join(", ");

    let reason = iss.data.reason?.join(", ") || "";
    if (iss.data.reason?.includes("Other") && iss.data.otherReason) {
      reason = reason.replace("Other", `Other: ${iss.data.otherReason}`);
    }

    if (iss.data.videos && iss.data.videos.length > 0) {
      iss.data.videos.forEach((v) => {
        formData.append("files", v.file);
      });
    }

    return {
      applicant_no: iss.data.applicantNo || "",
      formation_group: {
        group: iss.data.fg || "",
        tracks: iss.data.track ? [iss.data.track] : [],
      },
      comments: iss.data.comments || "",
      reason: reason,
      result_affected: iss.data.resultAffected || "",
      restest_no: iss.data.retests || "",
      vehicle_used: iss.data.vehicle || "",
      vehicle_color: vehicleColor,
    };
  });

  formData.append("issues", JSON.stringify(casesArray));

  const toastId = toast.loading("Saving report...");

  try {
    const response = await saveCaseReport(formData);
    const data = response.data;

    if (data && data.success === false) {
      toast.error(data.message || `Failed to save report`, { id: toastId });
      return;
    }

    toast.success(data.message || "Test report created successfully", {
      id: toastId,
    });
    setters.fetchSummary();
    setters.setCases([]);
    setters.setCaseCounter(0);
    setters.setTotalLmv("");
    setters.setTotalTw("");
    setters.setIsDirty(false);
    setters.fetchCases(null);
  } catch (error: any) {
    toast.error(
      `Failed to save form: ${error.response?.data?.error || error.response?.data?.message || error.message}`,
      { id: toastId },
    );
    setters.fetchCases(null);
  } finally {
    setters.setIsSaving(false);
  }
};

export const addCase = (
  state: { rto: string; date: string; Cases: Case[]; CaseCounter: number },
  setters: {
    setCaseCounter: React.Dispatch<React.SetStateAction<number>>;
    setCases: React.Dispatch<React.SetStateAction<Case[]>>;
    setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  },
) => {
  if (!state.rto || !state.date) {
    toast.error("Please select RTO and Date before adding a case.");
    return;
  }

  const newId = state.CaseCounter + 1;
  setters.setCaseCounter(newId);
  setters.setCases([
    ...state.Cases,
    {
      id: newId,
      collapsed: false,
      data: { colors: { c1: false, c2: false }, colorVals: {} },
    },
  ]);
  setters.setIsDirty(true);
};

export const handleUpdateCase = async (
  caseData: any,
  newFiles: VideoItem[],
  callbacks: {
    onSuccess: () => void;
    onClose: () => void;
  }
) => {
  const toastId = toast.loading("Updating case...");
  const { newComment } = caseData;
  
  const formData = new FormData();

  // Append only new files (which have a size > 0)
  if (newFiles && newFiles.length > 0) {
    newFiles.forEach((videoItem) => {
      // Only append actual new files selected from the computer
      if (videoItem.file instanceof File && videoItem.file.size > 0) {
        formData.append("files", videoItem.file);
      }
    });
  }

  const issuePayload = {
    // Only include the new comment if it exists.
    ...(newComment && {
      comments:  newComment,
    }),
  };
  formData.append("issues", JSON.stringify(issuePayload));

  try {
    await updateCaseIssue(caseData._id, formData);
    toast.success("Case updated successfully!", { id: toastId });
    callbacks.onSuccess();
  } catch (error: any) {
    toast.error(error.response?.data?.message || "Failed to update case.", { id: toastId, duration: 4000 });
  } finally {
    callbacks.onClose();
  }
};
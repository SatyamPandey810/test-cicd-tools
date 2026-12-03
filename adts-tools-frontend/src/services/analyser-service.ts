import axios from "axios";

const API_BASE_URL = `${import.meta.env.VITE_API_UPLOAD_URL}`;

export const uploadLogFile = async (
  file: File,
  // rtoCode?: string,
  // trackName?: string,
) => {
  const formData = new FormData();
  formData.append("file", file);

  // if (rtoCode) formData.append("rtoCode", rtoCode);
  // if (trackName) formData.append("trackName", trackName);

  return axios.post(`${API_BASE_URL}/logs/v1`, formData);
};

export const uploadLogFileOnly = async (file: File) => {
  const formData = new FormData();
  formData.append("file", file);

  return axios.post(`${API_BASE_URL}/logs/v2`, formData);
};

export const fetchLogsData = async (
  applicantNo: string,
  camSource: string,
  startTime: string,
) => {
  return axios.get(`${API_BASE_URL}/logs/v1`, {
    params: {
      applicant_no: applicantNo,
      camSource,
      startTime,
    },
  });
};

export const fetchApplicantDetails = async (
  applicantNo: string,
  startTime?: string,
  date?: string,
) => {
  // console.log({
  //     applicant_no: applicantNo,
  //     startTime: startTime,
  //     date: date
  //   })
  return axios.get(`${API_BASE_URL}/logs/applicant/v2`, {
    params: {
      applicant_no: applicantNo,
      testTime: startTime,
      testDate: date,
    },
  });
};

export const fetchRawTestLogs = async (
  applicantNo: string,
  startTime: string,
) => {
  return axios.get(`${API_BASE_URL}/logs/raw-test/v2`, {
    params: {
      applicant_no: applicantNo,
      startTime: startTime,
    },
  });
};

export const fetchFilterLogs = async (
  rtoCode: string,
  trackName: string,
  date: string,
) => {
  return axios.get(`${API_BASE_URL}/logs/filter/v2`, {
    params: {
      rtoCode,
      trackName,
      date,
    },
  });
};

export const fetchApplicantListByRtoAndDate = async (
  rtoCode: string,
  date: string,
) => {
  return axios.get(`${API_BASE_URL}/logs/filter/v1`, {
    params: {
      rtoCode,
      date,
    },
  });
};

export const fetchCasesReport = async (
  rtoCode?: string,
  date?: string,
  cursor?: string | null,
  limit?: number,
  status?: string,
  isPinned?: boolean | undefined,
) => {
  const params: Record<string, string | number | boolean> = {};

  if (rtoCode) {
    params.rtoCode = rtoCode;
  }

  if (date) {
    params.date = date;
  }

  if (cursor) {
    params.cursor = cursor;
  }

  if (limit) {
    params.limit = limit;
  }
  if (status) {
    params.status = status;
  }
  // Only send the isPinned flag if it's explicitly true
  if (isPinned === true) {
    params.isPinned = isPinned;
  }

  return axios.get(`${API_BASE_URL}/testreport`, {
    params,
  });
};

export const fetchPinnedCasesReport = async (
  rtoCode?: string,
  date?: string,
  cursor?: string | null,
  limit?: number,
) => {
  const params: Record<string, string | number> = {};

  if (rtoCode) {
    params.rtoCode = rtoCode;
  }

  if (date) {
    params.date = date;
  }

  if (cursor) {
    params.cursor = cursor;
  }

  if (limit) {
    params.limit = limit;
  }

  return axios.get(`${API_BASE_URL}/testreport/pinned`, {
    params,
  });
};

export const fetchCaseReportSummary = async () => {
  return axios.get(`${API_BASE_URL}/testreport/summary`);
};

export const fetchCaseSummaryV2 = async () => {
  return axios
    .get(`${API_BASE_URL}/testreport/summary/v2`)
    .then((response) => ({ ...response, source: "v2" }));
};

export const saveCaseReport = async (payload: any) => {
  return axios.post(`${API_BASE_URL}/testreport`, payload);
};

export const saveRawLogEntry = async (data: {
  file_name: string;
  track_name: string;
  rto_code: string;
  rawContent: string;
}) => {
  const formData = new FormData();

  formData.append("file_name", data.file_name);
  formData.append("track_name", data.track_name);
  formData.append("rto_code", data.rto_code);
  formData.append("rawContent", data.rawContent);

  return axios.post(`${API_BASE_URL}/logs/raw/v2`, formData);
};

export const fetchHealth = async () => {
  return axios.get(`${API_BASE_URL}/health`);
};

export const fetchApplicantByApplNo = async (applNo: string) => {
  return axios.get(`${API_BASE_URL}/logs/applicant/search`, {
    params: {
      applNo,
    },
  });
};

export const updateLogFilePinStatus = async (
  isPinned: boolean,
  applicantNo: string | undefined,
) => {
  const url = `${API_BASE_URL}/logs/file?applicant_no=${applicantNo}`;
  return axios.put(url, { isPinned, applicantNo });
};

export const updateCaseStatus = async (
  CaseId: string,
  status: "Resolved" | "Rejected",
  reason: string,
  remarks: string,
) => {
  const url = `${API_BASE_URL}/testreport/status?id=${CaseId}`;
  return axios.put(url, { status, reason, remarks });
};

export const updateCaseIssue = async (issueId: string, payload: FormData) => {
  return axios.put(
    `${API_BASE_URL}/testreport/update-issue?issueId=${issueId}`,
    payload,
    {
      headers: {
        // Axios will set the correct multipart boundary
        "Content-Type": "multipart/form-data",
      },
    },
  );
};

export const downloadFile = async (url: string, fileName: string) => {
  try {
    const response = await axios.get(url, { responseType: "blob" });
    const blob = new Blob([response.data]);
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
    return { success: true };
  } catch (error) {
    console.error("Download error:", error);
    // Fallback for CORS issues or other errors: open in new tab
    window.open(url, "_blank");
    return { success: false, error };
  }
};

export { API_BASE_URL };

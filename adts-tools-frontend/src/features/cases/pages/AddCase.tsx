import React, { useState, useEffect, useMemo, useRef } from "react";
import { Tabs, type TabsProps } from "antd";
import {
  FileText,
  Plus,
  Trash2,
  Check,
  Save,
  Film,
  Download,
  FileArchive,
  Copy,
  Play,
  X,
  PanelLeftClose,
  PanelRightClose,
  PlusSquareIcon,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  saveCaseReport,
  fetchApplicantListByRtoAndDate,
  fetchCasesReport,
  fetchCaseReportSummary,
  fetchCaseSummaryV2,
  updateLogFilePinStatus,
  fetchFilterLogs,
  updateCaseStatus,
} from "../../../services/analyser-service"; // Assuming fetchCaseById is here
import JSZip from "jszip";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FilterControls } from "../../../components/FilterControls";
import { VideoUploader, type VideoItem } from "../components/VideoUploader";
import { ResultsTab } from "../components/ResultsTab";
import { VideoPlayer } from "../../../components/VideoPlayer";
// import { AttachedFilesListView } from "../components/AttachedFilesListView";

const COLORS = [
  { name: "Black", hex: "#1a1a1a" },
  { name: "Grey", hex: "#9ca3af" },
  { name: "Silver", hex: "#d1d5db" },
  { name: "White", hex: "#f9fafb" },
  { name: "Red", hex: "#dc2626" },
  { name: "Maroon", hex: "#7f1d1d" },
  { name: "Blue", hex: "#1d4ed8" },
  { name: "Navy", hex: "#1e3a5f" },
  { name: "Green", hex: "#15803d" },
  { name: "Yellow", hex: "#ca8a04" },
  { name: "Orange", hex: "#ea580c" },
  { name: "Brown", hex: "#78350f" },
];

const TRACKS_TW = ["Serpentine"];
const normalizeTrack = (track: string) =>
  track.trim().toLowerCase().replace(/[\s_-]+/g, "");

const VEHICLES_TW = ["Bike", "Scooty"];
const VEHICLES_LMV = ["Car", "SUV", "Auto", "Tractor", "Chota hathi"];
const REASONS = [
  "False Kerb Hit",
  "Missed Kerb Hit",
  "Exit Error",
  "TSV Error",
  "SDV Error",
  "Traffic Signal Error",
  "Parking Error",
  "Improper Graph",
  "False Rollback",
  "Rollback Not Detected",
  "Timing Issue",
  "Halt Issue",
  "Software Delay Issue",
  "Software Stuck/Crash Issue",
  "Video Created But No Result",
  "Video Not Created",
  "Stitching Issue",
  "Other",
];

interface CaseData {
  applicantNo?: string;
  fg?: string;
  track?: string;
  reason?: string[];
  otherReason?: string;
  resultAffected?: string;
  retests?: string;
  vehicle?: string;
  colors: { c1: boolean; c2: boolean };
  colorVals: { c1?: string; c2?: string };
  comments?: string;
  videos?: VideoItem[];
}

interface Case {
  id: number;
  collapsed: boolean;
  data: CaseData;
}

interface DateStatusCounts {
  resolved: number;
  rejected: number;
  pending: number;
  total: number;
}

export function AddCase() {
  const [rto, setRto] = useState("");
  const [date, setDate] = useState("");
  const [totalLmv, setTotalLmv] = useState("");
  const [totalTw, setTotalTw] = useState("");
  const [Cases, setCases] = useState<Case[]>([]);
  const [CaseCounter, setCaseCounter] = useState(0);
  const [isDirty, setIsDirty] = useState(false);
  const [applicants, setApplicants] = useState<any[]>([]);
  const tracksLmv = useMemo(
    () => Array.from(new Set<string>(
      applicants
        .map((applicant) => applicant.trackName)
        .filter((track): track is string =>
          typeof track === "string" && track.trim().length > 0 &&
          normalizeTrack(track) !== "unknown" &&
          !TRACKS_TW.some((name) => normalizeTrack(name) === normalizeTrack(track)),
        ),
    )),
    [applicants],
  );

  const getFormationGroup = (track: string): "TW" | "LMV" | undefined => {
    if (!track.trim()) return undefined;
    return TRACKS_TW.some((name) => normalizeTrack(name) === normalizeTrack(track))
      ? "TW"
      : "LMV";
  };
  const resolveFormationGroup = (data: CaseData): "TW" | "LMV" | undefined => {
    // A selected track determines its group, including backend spelling changes.
    const trackGroup = getFormationGroup(data.track || "");
    if (trackGroup) return trackGroup;
    const selectedGroup = data.fg?.trim().toUpperCase();
    if (selectedGroup === "TW" || selectedGroup === "LMV") {
      return selectedGroup;
    }
    return undefined;
  };
  console.log("Applicants list:", applicants);
  const [activeTab, setActiveTab] = useState<"case" | "results">("results");
  const [activeDropdown, setActiveDropdown] = useState<number | null>(null);
  const [appSearchTerm, setAppSearchTerm] = useState("");
  const [activeVideoUploadCaseId, setActiveVideoUploadCaseId] = useState<
    number | null
  >(null);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedReports, setExpandedReports] = useState<Set<string>>(
    new Set(),
  );
  const [activeDownloadMenu, setActiveDownloadMenu] = useState<string | null>(
    null,
  );

  const [pagination, setPagination] = useState<{
    totalPages: number;
    currentPage: number;
    hasPrevPage: any;
    limit: number;
    hasNextPage: boolean;
    nextCursor: string | null;
  } | null>(null);

  const [reports, setReports] = useState<any[]>([]);
  const navigate = useNavigate();
  const [hasProcessedShareLink, setHasProcessedShareLink] = useState(false);
  const [searchParams] = useSearchParams();
  const [selectedVideo, setSelectedVideo] = useState<{
    src: string;
    poster: string;
    fileName: string;
    caseFiles: any[];
  } | null>(null);
  const [selectedImage, setSelectedImage] = useState<{
    src: string;
    fileName: string;
    caseFiles: any[];
  } | null>(null);

  // console.log("video url", selectedVideo);
  const [resultsTab, setResultsTab] = useState<
    "all" | "pending" | "resolved" | "rejected" | "pinned"
  >("all");
  const [resolutionState, setResolutionState] = useState<{
    [key: string]: { reason: string; mode: "resolving" | "rejecting" | null };
  }>({});
  const [activeActionCaseId, setActiveActionCaseId] = useState<string | null>(
    null,
  );
  const [issueSummary, setIssueSummary] = useState<{
    dates: Set<string>;
    dateToRtoMap: Map<string, Set<string>>;
    v2Data?: any;
    dateToStatusMap?: Map<string, DateStatusCounts>;
  }>({ dates: new Set(), dateToRtoMap: new Map(), dateToStatusMap: new Map() });
  const [viewedMonth, setViewedMonth] = useState(new Date().getMonth());
  const [viewedYear, setViewedYear] = useState(new Date().getFullYear());
  const [isLeftSidebarCollapsed, setIsLeftSidebarCollapsed] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  // State for inline editing in ResultsTab
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editingCaseData, setEditingCaseData] = useState<any | null>(null);
  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    pending: 0,
    resolved: 0,
    rejected: 0,
    pinned: 0,
  });
  const [editingCaseFiles, setEditingCaseFiles] = useState<VideoItem[]>([]);

  const ADD_Case_SESSION_KEY = "adts_add_Case_session";
  const SCROLL_POSITION_KEY = "adts_results_scroll_position";
  const requestIdRef = useRef(0);
  useEffect(() => {
    const expandedCaseId = sessionStorage.getItem("adts_expanded_case_id");
    if (expandedCaseId && reports.length > 0) {
      // Ensure the results tab is active to see the expanded case
      if (activeTab !== "results") {
        setActiveTab("results");
      }

      const caseExists = reports.some(
        (report) => report._id === expandedCaseId,
      );

      if (caseExists) {
        // Expand the case and scroll to it
        setExpandedReports(new Set([expandedCaseId]));
        setTimeout(() => {
          const caseElement = document.getElementById(`case-${expandedCaseId}`);
          if (caseElement) {
            caseElement.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            // Clear the item from session storage after use
            sessionStorage.removeItem("adts_expanded_case_id");
            sessionStorage.removeItem(SCROLL_POSITION_KEY);
          }
        }, 500); // Delay to allow render
      }
    }

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue =
          "You have unsaved changes. Are you sure you want to leave?";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, reports, activeTab]);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (activeDropdown !== null) {
        const target = event.target as Element;
        if (!target.closest(".app-dropdown-container")) {
          setActiveDropdown(null);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [activeDropdown]);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (activeDownloadMenu !== null) {
        const target = event.target as Element;
        if (!target.closest(".download-menu-container")) {
          setActiveDownloadMenu(null);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [activeDownloadMenu]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedVideo) {
          setSelectedVideo(null);
        }
        if (selectedImage) {
          setSelectedImage(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedVideo, selectedImage]);
  const fetchSummary = async () => {
    try {
      // First, try to fetch

      const response = await fetchCaseSummaryV2();
      const summaryData = response.data.data || {}; // Expecting an object now

      const datesWithIssues = new Set<string>();
      const dateToRtoMapping = new Map<string, Set<string>>();
      const dateToStatusMap = new Map<string, DateStatusCounts>();

      const summaryCountsByRto: Record<
        string,
        {
          all: number;
          pending: number;
          resolved: number;
          rejected: number;
          pinned: number;
        }
      > = {
        allRtos: {
          all: 0,
          pending: 0,
          resolved: 0,
          rejected: 0,
          pinned: 0,
        },
      };

      // Process V2 data
      Object.entries(summaryData).forEach(([date, rtoData]) => {
        const formattedDate = new Date(date).toISOString().split("T")[0];
        datesWithIssues.add(formattedDate);
        const rtoCodes = Object.keys(rtoData as object);
        dateToRtoMapping.set(formattedDate, new Set(rtoCodes));

        let dailyTotal = 0;
        let dailyResolved = 0;
        let dailyRejected = 0;
        let dailyPending = 0;
        let dailyPinned = 0;

        Object.entries(rtoData as object).forEach(
          ([rtoCode, rtoStats]: [string, any]) => {
            if (!summaryCountsByRto[rtoCode]) {
              summaryCountsByRto[rtoCode] = {
                all: 0,
                pending: 0,
                resolved: 0,
                rejected: 0,
                pinned: 0,
              };
            }
            dailyTotal += rtoStats.total || 0;
            dailyResolved += rtoStats.resolved || 0;
            dailyRejected += rtoStats.rejected || 0;
            dailyPending += rtoStats.pending || 0;
            dailyPinned += rtoStats.isPinned || 0;

            summaryCountsByRto[rtoCode].all += rtoStats.total || 0;
            summaryCountsByRto[rtoCode].pending += rtoStats.pending || 0;
            summaryCountsByRto[rtoCode].resolved += rtoStats.resolved || 0;
            summaryCountsByRto[rtoCode].rejected += rtoStats.rejected || 0;
            summaryCountsByRto[rtoCode].pinned += rtoStats.isPinned || 0;
          },
        );

        dateToStatusMap.set(formattedDate, {
          resolved: dailyResolved,
          rejected: dailyRejected,
          pending: dailyPending,

          total: dailyTotal,
        });
        summaryCountsByRto.allRtos.all += dailyTotal;
        summaryCountsByRto.allRtos.pending += dailyPending;
        summaryCountsByRto.allRtos.resolved += dailyResolved;
        summaryCountsByRto.allRtos.rejected += dailyRejected;
        summaryCountsByRto.allRtos.pinned += dailyPinned;
      });

      setIssueSummary({
        dates: datesWithIssues,
        dateToRtoMap: dateToRtoMapping,
        v2Data: summaryData,
        dateToStatusMap,
      });

      console.log("V2 summary data processed:", summaryCountsByRto);
      // Store detailed counts in localStorage
      localStorage.setItem(
        "adts_status_counts_by_rto",
        JSON.stringify(summaryCountsByRto),
      );

      // Set initial counts for the current RTO selection
      const currentRtoCounts =
        summaryCountsByRto[rto === "ALL" ? "allRtos" : rto] ||
        summaryCountsByRto.allRtos;

      console.log("-------------", currentRtoCounts);
      setStatusCounts(currentRtoCounts);
      setStatusCounts((prev) => ({ ...prev, ...currentRtoCounts }));
    } catch (error) {
      console.error("V2 summary API failed, falling back to V1:", error);
      try {
        // Fallback to the old V1 summary API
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
        // Clear old counts if V2 fails and V1 is used
        localStorage.removeItem("adts_status_counts_by_rto");
      } catch (v1Error) {
        console.error("Failed to fetch V1 issue summary as well:", v1Error);
      }
    }
  };
  useEffect(() => {
    try {
      const saved = localStorage.getItem(ADD_Case_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.rto) setRto(parsed.rto);
        if (parsed?.date) setDate(parsed.date);
      }
      const savedCounts = localStorage.getItem("adts_status_counts_by_rto");
      if (savedCounts) {
        const parsedCounts = JSON.parse(savedCounts);
        const initialRto = JSON.parse(saved || "{}").rto || "ALL";
        setStatusCounts(
          parsedCounts[initialRto === "ALL" ? "allRtos" : initialRto] ||
            parsedCounts.allRtos ||
            {},
        );
      }
      // Always fetch summary on load to get latest data
      fetchSummary();
    } catch (error) {
      console.error(
        "Failed to restore Add Case session from local storage",
        error,
      );
    }
  }, []);

  useEffect(() => {
    try {
      const session = { rto, date };
      localStorage.setItem(ADD_Case_SESSION_KEY, JSON.stringify(session));
    } catch (error) {
      console.error(
        "Failed to persist Add Case session to local storage",
        error,
      );
    }
  }, [rto, date]);

  useEffect(() => {
    const savedCountsStr = localStorage.getItem("adts_status_counts_by_rto");
    if (savedCountsStr) {
      const savedCounts = JSON.parse(savedCountsStr);
      const rtoKey = rto === "ALL" || !rto ? "allRtos" : rto;
      let counts = savedCounts[rtoKey] ||
        savedCounts.allRtos || {
          all: 0,
          pending: 0,
          resolved: 0,
          rejected: 0,
          pinned: 0,
        };

      // If a date is selected, filter counts for that date
      if (date && issueSummary.v2Data) {
        const dailyCounts = {
          all: 0,
          pending: 0,
          resolved: 0,
          rejected: 0,
          pinned: 0,
        };
        const rtoDataForDate = issueSummary.v2Data[date];

        if (rtoDataForDate) {
          if (rto === "ALL" || !rto) {
            // Sum up all RTOs for that date
            Object.values(rtoDataForDate).forEach((stats: any) => {
              dailyCounts.all += stats.total || 0;
              dailyCounts.pending += stats.pending || 0;
              dailyCounts.resolved += stats.resolved || 0;
              dailyCounts.rejected += stats.rejected || 0;
              dailyCounts.pinned += stats.isPinned || 0;
            });
          } else if (rtoDataForDate[rto]) {
            // Get counts for the specific RTO on that date
            const stats = rtoDataForDate[rto];

            dailyCounts.all = stats.total || 0;
            dailyCounts.pending = stats.pending || 0;
            dailyCounts.resolved = stats.resolved || 0;
            dailyCounts.rejected = stats.rejected || 0;
            dailyCounts.pinned = stats.isPinned || 0;
          }
        }
        counts = dailyCounts;
      }

      setStatusCounts(counts);
    }
  }, [rto, date, issueSummary.v2Data]);

  const handleAnalyze = async (
    analyzeRto: string,
    analyzeTrack: string,
    analyzeDate: string,
    caseId: string,
    applicantNo?: string,
    startTime?: string,
  ) => {
    if (!analyzeRto || !analyzeTrack || !analyzeDate || !startTime) {
      toast.error("Missing RTO, Track, or Date to analyze.");
      return;
    }
    sessionStorage.setItem("adts_expanded_case_id", caseId);

    // if (applicantNo) {
    //   console.log(`Coordinate Plotter for applicant: ${applicantNo}`);
    // }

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

      toast.success(data.message || "Logs fetched successfully!", {
        id: toastId,
      });

      let plotterUrl = `/plotter?rto=${encodeURIComponent(analyzeRto)}&track=${encodeURIComponent(analyzeTrack)}&date=${encodeURIComponent(formattedDate)}${startTime ? `&startTime=${encodeURIComponent(startTime)}` : ""}`;
      if (applicantNo) {
        plotterUrl += `&applicantNo=${encodeURIComponent(applicantNo)}`;
      }

      navigate(plotterUrl, {
        state: { analysisPayload: data },
      });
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

  const fetchApplicants = async () => {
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

      if (
        data?.data?.[0]?.applicants &&
        Array.isArray(data.data[0].applicants)
      ) {
        appList = data.data[0].applicants;
      } else if (
        data?.data?.[0]?.applicant_data &&
        Array.isArray(data.data[0].applicant_data)
      ) {
        appList = data.data[0].applicant_data;
      } else if (Array.isArray(data)) {
        appList = data;
      } else if (data && typeof data === "object") {
        const possibleArray =
          data.data ||
          data.applicant_data ||
          data.Applicant_data ||
          data.applicants ||
          [];
        if (Array.isArray(possibleArray)) {
          appList = possibleArray.flatMap((a: any) => {
            if (a.applicants && Array.isArray(a.applicants))
              return a.applicants;
            if (a.applicant_data && Array.isArray(a.applicant_data))
              return a.applicant_data;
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
                applicant_number:
                  a.applicant_number || a.applicant_no || a.applicantNo,
                name: a.name,
                testDate: a.testDate,
                startTime: a.startTime,
                trackName: a.trackName,
                isFinalTest: a.isFinalTest,
              },
        )
        .filter((a) => a.applicant_number);

      // const uniqueApps = Array.from(
      //   new Map(
      //     formattedApps.map((item) => [item.applicant_number, item]),
      //   ).values(),
      // );
      setApplicants(formattedApps);
    } catch (error) {
      console.error("Failed to fetch applicant list:", error);
      setApplicants([]);
    }
  };

  const handleApplicantSelect = (caseId: number, selectedApp: any) => {
    const track = selectedApp.trackName || "";
    const fg = getFormationGroup(track);

    updateCase(caseId, (data) => ({
      ...data,
      applicantNo: selectedApp.applicant_number,
      fg,
      track,
      // Reset vehicle when FG/Track changes
      vehicle: undefined,
    }));
    setActiveDropdown(null);
  };

  const fetchCases = async (
    cursor: string | null = null,
    status?: string,
    overrideRto?: string,
    overrideDate?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    const isInitialFetch = !cursor;

    if (isInitialFetch) {
      setReports([]);
      setPagination(null);
    }

    setIsFetchingMore(true);

    const toastId = isInitialFetch ? toast.loading("Fetching Cases...") : null;

    let currentStatus = status;
    let isPinnedFlag: boolean | undefined = undefined;

    if (status === "pinned") {
      currentStatus = "";
      isPinnedFlag = true;
    } else if (status === "all") {
      currentStatus = "";
    }

    try {
      const response = await fetchCasesReport(
        overrideRto ?? (rto === "ALL" ? "" : rto),
        overrideDate ?? date,
        cursor ?? undefined,
        10,
        currentStatus,
        isPinnedFlag,
      );

      // Ignore stale responses
      if (requestId !== requestIdRef.current) {
        return;
      }

      const data = response.data;

      if (!data || data.success === false) {
        if (toastId) {
          toast.error(
            data?.message || "No Cases found matching the applied filters",
            { id: toastId },
          );
        }

        setReports([]);
        setPagination(null);
        return;
      }

      const fetchedReports = data.data || [];

      setReports((prevReports) => {
        if (isInitialFetch) {
          return fetchedReports;
        }

        // Remove duplicates
        const existingIds = new Set(prevReports.map((item: any) => item._id));

        const uniqueReports = fetchedReports.filter(
          (item: any) => !existingIds.has(item._id),
        );

        return [...prevReports, ...uniqueReports];
      });

      setPagination(data.pagination || null);

      if (toastId) {
        toast.success(data.message || "Cases fetched successfully", {
          id: toastId,
        });
      }
    } catch (error: any) {
      if (requestId !== requestIdRef.current) {
        return;
      }

      if (toastId) {
        toast.error(
          error.response?.data?.error ||
            error.response?.data?.message ||
            error.message ||
            "Failed to fetch Cases.",
          {
            id: toastId,
          },
        );
      }

      setReports([]);
      setPagination(null);
    } finally {
      if (requestId === requestIdRef.current) {
        setIsFetchingMore(false);
      }
    }
  };
  const caseIdFromUrl = searchParams.get("caseId");
  const rtoFromUrl = searchParams.get("rtoCode");
  const dateFromUrl = searchParams.get("date");
  const applicantNoFromUrl = searchParams.get("applicantNo");

  useEffect(() => {
    console.log(
      "Fetching cases with RTO:",
      rto,
      "Date:",
      date,
      "Results Tab:",
      resultsTab,
    );
    if (!caseIdFromUrl) {
      fetchCases(null, resultsTab);
    }
  }, [rto, date, resultsTab]);

  // Effect to handle opening a case from a URL

  useEffect(() => {
    if (!caseIdFromUrl || hasProcessedShareLink) return;

    setActiveTab("results");
    setResultsTab("all");

    // URL wale filters set karo
    if (rtoFromUrl) {
      setRto(rtoFromUrl);
    }

    if (dateFromUrl) {
      setDate(dateFromUrl);
    }
  }, []);

  useEffect(() => {
    if (!caseIdFromUrl || hasProcessedShareLink) return;

    const loadSharedCases = async () => {
      await fetchCases(null, "all", rtoFromUrl || "", dateFromUrl || "");
    };

    loadSharedCases();
  }, []);

  useEffect(() => {
    if (!caseIdFromUrl) return;

    const report = reports.find(
      (r) => r._id === caseIdFromUrl || r.applicant_no === applicantNoFromUrl,
    );

    if (!report) return;

    setExpandedReports(new Set([report._id]));

    setTimeout(() => {
      document.getElementById(`case-${report._id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });

      setHasProcessedShareLink(true);
    }, 500);
  }, [reports]);
  // useEffect(() => {
  //   // http://localhost:6786/logger-dev/cases?caseId=6a5e0a29f4b317dab930a605?rtoCode=GJ18?applicantNo=2465331226?date=2026-07-20
  //   const caseIdFromUrl = searchParams.get("caseId");
  //   const rtoFromUrl = searchParams.get("rtoCode");
  //   const dateFromUrl = searchParams.get("date");
  //   const applicantNoFromUrl = searchParams.get("applicantNo");
  //   if (caseIdFromUrl && !hasProcessedShareLink) {
  //     // Clear potentially conflicting filters from localStorage to ensure the shared case loads
  //     const saved = localStorage.getItem(ADD_Case_SESSION_KEY);
  //     if (saved) {
  //       setRto("");
  //       setDate("");
  //     }

  //     // Immediately switch to the results tab
  //     if (activeTab !== "results") {
  //       setActiveTab("results");
  //     }
  //     if (resultsTab !== "all") {
  //       setResultsTab("all");
  //     }

  //     const reportExists = reports.find((r) => r._id === caseIdFromUrl);

  //     if (reportExists) {
  //       setExpandedReports(new Set([caseIdFromUrl]));
  //       setTimeout(() => {
  //         document
  //           .getElementById(`case-${caseIdFromUrl}`)
  //           ?.scrollIntoView({ behavior: "smooth", block: "center" });
  //       }, 500);
  //       setHasProcessedShareLink(true); // Mark as processed
  //     } else if (pagination?.hasNextPage && !isFetchingMore) {
  //       // If the case is not found and there are more pages, fetch them.
  //       fetchCases(pagination.nextCursor, "all");
  //     }
  //   }
  // }, [
  //   reports,
  //   searchParams,
  //   hasProcessedShareLink,
  //   pagination,
  //   isFetchingMore,
  //   activeTab,
  //   resultsTab,
  // ]);
  useEffect(() => {
    if (activeTab === "case" && (rto || date)) {
      fetchApplicants();
    }
  }, [rto, date, activeTab]);

  const handleUpdateStatus = async (
    CaseId: string,
    status: "Resolved" | "Rejected",
  ) => {
    const reason = resolutionState[CaseId]?.reason;
    if (!reason) {
      toast.error("A reason is required to proceed.");
      return;
    }

    const toastId = toast.loading(`Updating Case to ${status}...`);
    try {
      const response = await updateCaseStatus(CaseId, status, reason, "");

      const data = response.data;

      if (data && data.success) {
        toast.success(data.message || "Case status updated successfully!", {
          id: toastId,
        });

        // Re-fetch cases and summary to reflect the status change
        fetchCases(null, resultsTab);
        fetchSummary();

        // Reset resolution state for this Case
        setResolutionState((prev) => {
          const newState = { ...prev };
          delete newState[CaseId];
          return newState;
        });
        setActiveActionCaseId(null);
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

  const togglePin = async (Case: any) => {
    // const logFileId = Case.testReportId?.logFileId?._id;
    // if (!logFileId) {
    //   toast.error("Log file ID not found for this Case.");
    //   return;
    // }

    const isCurrentlyPinned = Case.testReportId?.logFileId?.isPinned;
    const newPinStatus = !isCurrentlyPinned;
    const applicantNo = Case.applicant_no; // Assuming applicantNo is part of the Case object
    const action = newPinStatus ? "Pinning" : "Unpinning";

    const toastId = toast.loading(`${action} Case...`);
    console.log("data is", Case);

    try {
      await updateLogFilePinStatus(newPinStatus, applicantNo);
      toast.success(`Case ${action.toLowerCase()} successful!`, {
        id: toastId,
      });

      // Re-fetch cases and summary to reflect the pin status change
      fetchCases(null, resultsTab);
      fetchSummary();
    } catch (error: any) {
      toast.error(
        error.response?.data?.message ||
          `Failed to ${action.toLowerCase()} Case.`,
        { id: toastId },
      );
    }
  };

  const handleCopy = (text: string | undefined, message: string) => {
    if (!text) {
      toast.error("Nothing to copy!");
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(message))
      .catch(() => toast.error("Failed to copy!"));
  };

  const toggleReport = (id: string) => {
    setExpandedReports((prev) => {
      const next = new Set<string>();
      // If the clicked one is not already open, open it.
      // If it is already open, the new set will be empty, effectively closing it.
      if (!prev.has(id)) {
        next.add(id);
      }
      return next;
    });
  };

  // Collapse all reports when the results tab changes
  useEffect(() => {
    setExpandedReports(new Set());
  }, [resultsTab]);

  const resolveDownloadUrl = (file: any): string => {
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

  const handleDownloadAll = async (files: any[]) => {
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
          // Fallback for CORS Cases or other errors: open in new tab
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

  const rtosForCurrentView = useMemo(() => {
    const rtos = new Set<string>();
    if (issueSummary.dateToRtoMap.size === 0) {
      return rtos;
    }

    for (const [date, rtoSet] of issueSummary.dateToRtoMap.entries()) {
      const d = new Date(date);
      if (d.getFullYear() === viewedYear && d.getMonth() === viewedMonth) {
        rtoSet.forEach((rto) => rtos.add(rto));
      }
    }
    return rtos;
  }, [viewedMonth, viewedYear, issueSummary.dateToRtoMap]);

  const rtoStatusMapForView = useMemo(() => {
    const map = new Map<
      string,
      { resolved: number; rejected: number; total: number }
    >();
    if (issueSummary.v2Data) {
      Object.entries(issueSummary.v2Data).forEach(([dateStr, rtoData]) => {
        const d = new Date(dateStr);
        if (d.getFullYear() === viewedYear && d.getMonth() === viewedMonth) {
          Object.entries(rtoData as object).forEach(([rtoCode, stats]) => {
            const current = map.get(rtoCode) || {
              resolved: 0,
              rejected: 0,
              total: 0,
            };
            const {
              resolved = 0,
              rejected = 0,
              total = 0,
            } = stats as {
              resolved: number;
              rejected: number;
              total: number;
            };
            map.set(rtoCode, {
              resolved: current.resolved + resolved,
              rejected: current.rejected + rejected,
              total: current.total + total,
            });
          });
        }
      });
    }
    return map;
  }, [viewedMonth, viewedYear, issueSummary.v2Data]);

  const handleDownload = async (url: string, fileName: string) => {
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

  const handleDownloadAsZip = async (Case: any) => {
    const files = Case.files;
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
      const rtoCode = Case.testReportId?.rtoCode || "RTO";
      const appNo = Case.applicant_no || "Applicant";
      const date = Case.testReportId?.date
        ? new Date(Case.testReportId.date).toISOString().split("T")[0]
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

  const markDirty = () => setIsDirty(true);

  const addCase = () => {
    if (!rto || !date) {
      toast.error("Please select RTO and Date before adding a case.");
      return;
    }

    const newId = CaseCounter + 1;
    setCaseCounter(newId);
    setCases([
      ...Cases,
      {
        id: newId,
        collapsed: false,
        data: { colors: { c1: false, c2: false }, colorVals: {} },
      },
    ]);
    markDirty();
  };

  const removeCase = (id: number) => {
    setCases(Cases.filter((i) => i.id !== id));
    markDirty();
  };

  const toggleCase = (id: number) => {
    setCases(
      Cases.map((i) => (i.id === id ? { ...i, collapsed: !i.collapsed } : i)),
    );
  };

  const updateCase = (
    id: number,
    updateFn: (CaseData: CaseData) => CaseData,
  ) => {
    setCases((prev) =>
      prev.map((iss) => {
        if (iss.id === id) {
          const newData = updateFn(iss.data);
          const updated = { ...iss, data: newData };
          // Reset dependent fields when Formation Group changes
          if (newData.fg !== iss.data.fg) {
            if (newData.track === undefined) {
              updated.data.track = undefined;
            }
            updated.data.vehicle = undefined;

            // Auto-select track if there's only one option for the new FG
            if (newData.fg === "TW" && !newData.track) {
              updated.data.track = TRACKS_TW[0];
            }
          } else if (newData.track && !iss.data.track) {
            // If a track is selected for the first time, clear the vehicle
            updated.data.vehicle = undefined;
          }
          return updated;
        }
        return iss;
      }),
    );
    markDirty();
  };

  // Compute accuracy stats
  // const lmvCaseCount = Cases.filter((iss) => iss.data.fg === "LMV").length;
  // const twCaseCount = Cases.filter(
  //   (iss) => iss.data.fg === "Two Wheeler",
  // ).length;
  // const lmvTotalNum = parseInt(totalLmv) || 0;
  // const twTotalNum = parseInt(totalTw) || 0;

  const getSummary = (iss: Case) => {
    const parts = [];
    if (iss.data.applicantNo) parts.push(`App No: ${iss.data.applicantNo}`);
    const formationGroup = resolveFormationGroup(iss.data);
    if (formationGroup) parts.push(formationGroup);
    if (iss.data.track) parts.push(iss.data.track);
    if (iss.data.reason && iss.data.reason.length > 0)
      parts.push(iss.data.reason.join(", "));
    return parts.join(" · ");
  };

  const readAllEntries = async (dirReader: any): Promise<any[]> => {
    let entries: any[] = [];
    let readEntries = await new Promise<any[]>((resolve) =>
      dirReader.readEntries(resolve),
    );
    while (readEntries.length > 0) {
      entries = entries.concat(readEntries);
      readEntries = await new Promise<any[]>((resolve) =>
        dirReader.readEntries(resolve),
      );
    }
    return entries;
  };

  const getFilesFromEntry = async (entry: any): Promise<File[]> => {
    if (!entry) return [];
    if (entry.isFile) {
      return new Promise((resolve) => {
        entry.file((file: File) => {
          if (
            file.type.startsWith("video/") ||
            file.name.match(
              /\.(mp4|webm|ogg|mov|mkv|avi|pdf|png|jpeg|jpg|zip|txt|json)$/i,
            )
          ) {
            resolve([file]);
          } else {
            resolve([]);
          }
        });
      });
    } else if (entry.isDirectory) {
      const dirReader = entry.createReader();
      const entries = await readAllEntries(dirReader);
      const promises = entries.map((e) => getFilesFromEntry(e));
      const filesArrays = await Promise.all(promises);
      return filesArrays.flat();
    }
    return [];
  };

    const saveForm = async () => {
      if (!rto || !date) {
        toast.error("Please fill in the required Session Details.");
        return;
      }

      const invalidCaseIndex = Cases.findIndex(
        (iss) => !resolveFormationGroup(iss.data),
      );
      if (invalidCaseIndex !== -1) {
        toast.error(`Please select a formation group for Case ${invalidCaseIndex + 1}.`);
        return;
      }

      setIsSaving(true);

      const formData = new FormData();
      formData.append("rtoCode", rto);
      formData.append("date", date);
      formData.append("lmvTest", (parseInt(totalLmv) || 0).toString());
      formData.append("twTest", (parseInt(totalTw) || 0).toString());

      const CasesArray = Cases.map((iss) => {
        const formationGroup = resolveFormationGroup(iss.data);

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

        const videoNames: string[] = [];
        if (iss.data.videos && iss.data.videos.length > 0) {
          iss.data.videos.forEach((v) => {
            formData.append("files", v.file);
            videoNames.push(v.file.name);
          });
        }

        return {
          applicant_no: iss.data.applicantNo || "",
          formation_group: {
            group: formationGroup,
            tracks: iss.data.track ? [iss.data.track] : [],
          },
          comments: iss.data.comments || "",
          reason: reason,
          result_affected: iss.data.resultAffected || "",
          restest_no: iss.data.retests || "",
          vehicle_used: iss.data.vehicle || "",
          vehicle_color: vehicleColor,
          // videos: videoNames,
        };
      });

      formData.append("issues", JSON.stringify(CasesArray));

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
        fetchSummary();
        setCases([]);
        setCaseCounter(0);
        // setRto("");
        // setDate("");
        setTotalLmv("");
        setTotalTw("");
        setIsDirty(false);
        fetchCases();
      } catch (error: any) {
        toast.error(
          `Failed to save form: ${error.response?.data?.error || error.response?.data?.message || error.message}`,
          { id: toastId },
        );
        fetchCases();
      } finally {
        setIsSaving(false);
      }
    };

  const resetForm = () => {
    if (
      window.confirm(
        "Are you sure you want to reset the form? All unsaved changes will be lost.",
      )
    ) {
      setCases([]);
      setCaseCounter(0);
      setRto("");
      setDate("");
      setTotalLmv("");
      setTotalTw("");
      setIsDirty(false);
    }
  };

  const renderGallery = (files: any[], currentSrc: string) => {
    if (!files || files.length <= 1) return null;

    const handleGalleryClick = (file: any) => {
      const fileUrl = resolveDownloadUrl(file);
      const isVideo =
        file.contentType?.startsWith("video/") ||
        file.fileName?.match(/\.(mp4|webm|ogg|mov|mkv|avi)$/i);
      const isImage =
        file.contentType?.startsWith("image/") ||
        file.fileName?.match(/\.(jpg|jpeg|png|gif|webp)$/i);

      if (isImage) {
        setSelectedImage({
          src: fileUrl,
          fileName: file.fileName,
          caseFiles: files,
        });
        setSelectedVideo(null);
      } else if (isVideo) {
        setSelectedVideo({
          src: fileUrl,
          poster: file.thumbnailUrl
            ? resolveDownloadUrl({ downloadUrl: file.thumbnailUrl })
            : "",
          fileName: file.fileName,
          caseFiles: files,
        });
        setSelectedImage(null);
      }
    };

    return (
      <div className="bg-slate-900/80 p-2 rounded-b-lg backdrop-blur-sm">
        <div className="flex gap-2 overflow-x-auto custom-scrollbar pb-2">
          {files.map((file) => {
            const fileUrl = resolveDownloadUrl(file);
            const isCurrent = fileUrl === currentSrc;
            const isVideo =
              file.contentType?.startsWith("video/") ||
              file.fileName?.match(/\.(mp4|webm|ogg|mov|mkv|avi)$/i);
            const isImage =
              file.contentType?.startsWith("image/") ||
              file.fileName?.match(/\.(jpg|jpeg|png|gif|webp)$/i);
            const posterUrl = file.thumbnailUrl
              ? resolveDownloadUrl({ downloadUrl: file.thumbnailUrl })
              : "";

            if (!isImage && !isVideo) return null;

            return (
              <button
                key={file.fileName}
                onClick={() => handleGalleryClick(file)}
                className={`w-24 h-16 rounded-md overflow-hidden shrink-0 relative border-2 transition-all ${isCurrent ? "border-indigo-500" : "border-transparent hover:border-slate-500"}`}
              >
                {isImage ? (
                  <img
                    src={fileUrl}
                    alt={file.fileName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    {posterUrl ? (
                      <img
                        src={posterUrl}
                        alt={file.fileName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-black flex items-center justify-center">
                        <Film className="w-6 h-6 text-slate-500" />
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <Play
                        className="w-5 h-5 text-white"
                        fill="currentColor"
                      />
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-slate-800 border border-slate-700  shadow-md relative overflow-hidden text-slate-200">
      <header className="sticky top-0 left-0 right-0 z-30 w-full bg-slate-900/95 backdrop-blur-xl border-b border-slate-700 p-6 flex flex-wrap items-center justify-between gap-4 select-none">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-white flex items-center gap-3">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            RTO Case Report
          </h2>
          <p className="mt-1 text-xs text-slate-400 max-w-2xl">
            Log software or hardware Cases encountered during vehicle track
            testing
          </p>
        </div>
        {Cases.length > 0 && (
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={resetForm}
              className="px-5 py-3 text-sm font-bold text-slate-300 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-full shadow-lg transition-all hover:scale-105 focus:outline-none focus:ring-2 focus:ring-slate-500"
              title="Reset Form"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={saveForm}
              className="flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-full shadow-[0_0_20px_rgba(79,70,229,0.5)] transition-all hover:scale-105 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900"
              title="Save Report"
            >
              <Save className="w-4 h-4" /> Save Report
            </button>
          </div>
        )}
      </header>

      <div className="p-6 grid grid-cols-1 xl:grid-cols-[auto_1fr] gap-6 items-start pb-24 overflow-y-auto max-h-[calc(100vh-7rem)] relative">
        {/* Left Column: Session Info & Stats */}
        <div
          className={`xl:sticky xl:top-0 transition-all duration-300 ease-in-out ${isLeftSidebarCollapsed ? "w-0 opacity-0" : "w-[26rem]"}`}
        >
          <div className="flex flex-col gap-6 w-[26rem]">
            {/* Session Details */}
            <div>
              <div className="flex justify-between items-center mb-3">
                <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                  Session details
                </div>
                <button
                  onClick={() => setIsLeftSidebarCollapsed(true)}
                  className="p-1.5 text-slate-500 hover:text-white hover:bg-slate-700 rounded-md transition-colors"
                  title="Collapse Sidebar"
                >
                  <PanelLeftClose size={16} />
                </button>
              </div>
              <div className="space-y-4">
                <FilterControls
                  rto={rto}
                  setRto={(val) => {
                    setRto(val);
                    markDirty();
                  }}
                  date={date}
                  setDate={(val) => {
                    setDate(val);
                    markDirty();
                  }}
                  onViewChange={(month, year) => {
                    setViewedMonth(month);
                    setViewedYear(year);
                  }}
                  highlightedRtos={rtosForCurrentView}
                  highlightedDates={issueSummary.dates}
                  issueMap={issueSummary.dateToRtoMap}
                  rtoStatusMap={rtoStatusMapForView}
                  dateToStatusMap={issueSummary.dateToStatusMap}
                  required
                  theme="indigo"
                />
              </div>
            </div>
            {/* Test Volumes */}
            <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400 mb-3">
                Test Volumes
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide">
                    Total LMV tests
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={totalLmv}
                    onChange={(e) => {
                      setTotalLmv(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. 20"
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide">
                    Total TW tests
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={totalTw}
                    onChange={(e) => {
                      setTotalTw(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. 40"
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Accuracy Stats */}
            {/* <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400 mb-3 text-center md:text-left">
                Accuracy Stats
              </div>
              <div className="flex items-center justify-around bg-slate-900/50 border border-slate-700/50 p-4 rounded-xl h-[162px]">
                <CircularProgress
                  percentage={lmvAcc}
                  label="LMV"
                  CaseCount={lmvCaseCount}
                  total={lmvTotalNum}
                />
                <CircularProgress
                  percentage={twAcc}
                  label="Two Wheeler"
                  CaseCount={twCaseCount}
                  total={twTotalNum}
                />
              </div>
            </div> */}
          </div>
        </div>

        {/* Right Column: Cases List */}
        <div className="flex flex-col gap-3 min-w-0">
          {isLeftSidebarCollapsed && (
            <button
              onClick={() => setIsLeftSidebarCollapsed(false)}
              className="absolute top-0 left-0 p-1.5 text-slate-400 bg-slate-800 border border-slate-700 hover:text-white hover:bg-slate-700 rounded-md transition-colors z-10"
              title="Expand Sidebar"
            >
              <PanelRightClose size={16} />
            </button>
          )}
          <div className="flex justify-between items-center border-b border-slate-700 mb-2">
            <button
              className={`pb-2 text-sm font-semibold transition-colors relative ${activeTab === "results" ? "text-indigo-400" : "text-slate-400 hover:text-slate-300"}`}
              onClick={() => setActiveTab("results")}
            >
              Results
              {activeTab === "results" && (
                <span className="absolute bottom-0 left-0 w-full h-0.5 bg-indigo-400 rounded-t-md" />
              )}
            </button>
            <button
              className={`pb-2 text-sm font-semibold transition-colors relative ${activeTab === "case" ? "text-indigo-400" : "text-slate-400 hover:text-slate-300"}`}
              onClick={() => setActiveTab("case")}
            >
              <div className="flex gap-1 items-center">
                <PlusSquareIcon className="w-5 h-5" /> <span> Add Case</span>
              </div>
              {activeTab === "case" && (
                <span className="absolute bottom-0 left-0 w-full h-0.5 bg-indigo-400 rounded-t-md" />
              )}
            </button>

            {/* {activeTab === "results" &&
              pagination &&
              pagination.totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePageChange(pagination.currentPage - 1)}
                    disabled={!pagination.hasPrevPage}
                    className="px-2 py-1 text-xs font-semibold bg-slate-800 border border-slate-600 rounded-md hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Prev
                  </button>
                  <span className="text-xs font-mono text-slate-400">
                    {pagination.currentPage} / {pagination.totalPages}
                  </span>
                  <button
                    onClick={() => handlePageChange(pagination.currentPage + 1)}
                    disabled={!pagination.hasNextPage}
                    className="px-2 py-1 text-xs font-semibold bg-slate-800 border border-slate-600 rounded-md hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              )} */}
          </div>

          {activeTab === "results" && (
            <ResultsTab
              reports={reports}
              pagination={pagination}
              resultsTab={resultsTab}
              setResultsTab={setResultsTab}
              expandedReports={expandedReports}
              toggleReport={toggleReport}
              activeActionCaseId={activeActionCaseId}
              setActiveActionCaseId={setActiveActionCaseId}
              resolutionState={resolutionState}
              setResolutionState={setResolutionState}
              handleUpdateStatus={handleUpdateStatus}
              handleAnalyze={handleAnalyze}
              togglePin={togglePin}
              handleCopy={handleCopy}
              activeDownloadMenu={activeDownloadMenu}
              setActiveDownloadMenu={setActiveDownloadMenu}
              handleDownloadAll={handleDownloadAll}
              handleDownloadAsZip={handleDownloadAsZip}
              setSelectedImage={setSelectedImage}
              setSelectedVideo={setSelectedVideo}
              resolveDownloadUrl={resolveDownloadUrl}
              handleDownload={handleDownload}
              fetchSummary={fetchSummary}
              fetchMoreCases={fetchCases}
              isFetchingMore={isFetchingMore}
              editingCaseId={editingCaseId}
              setEditingCaseId={setEditingCaseId}
              editingCaseData={editingCaseData}
              setEditingCaseData={setEditingCaseData}
              editingCaseFiles={editingCaseFiles}
              setEditingCaseFiles={setEditingCaseFiles}
              statusCounts={statusCounts}
            />
          )}

          {activeTab === "case" && (
            <>
              {Cases.length === 0 ? (
                <div className="border border-dashed border-slate-600 rounded-xl p-10 flex flex-col items-center justify-center text-slate-500 text-sm h-full min-h-[300px]">
                  No Cases added yet.{" "}
                  <button
                    disabled={rto === "ALL" || !date}
                    onClick={addCase}
                    className="w-full flex items-center justify-center gap-2 p-3 text-sm font-semibold text-indigo-400 border border-dashed border-slate-600 hover:border-indigo-500 hover:bg-slate-900 rounded-xl transition-all mt-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-slate-600"
                  >
                    <Plus className="w-4 h-4" /> Add Case
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {Cases.map((iss) => {
                    const summary = getSummary(iss);
                    const formationGroup = resolveFormationGroup(iss.data);
                    const tracks =
                      formationGroup === "TW"
                        ? [iss.data.track || TRACKS_TW[0]]
                        : formationGroup === "LMV"
                          ? Array.from(new Set([
                              ...tracksLmv,
                              ...(iss.data.track && normalizeTrack(iss.data.track) !== "unknown"
                                ? [iss.data.track]
                                : []),
                            ]))
                          : [];
                    const vehicles =
                      formationGroup === "TW"
                        ? VEHICLES_TW
                        : formationGroup === "LMV"
                          ? VEHICLES_LMV
                          : [];

                    return (
                      <div
                        id={`case-${iss.id}`}
                        key={iss.id}
                        className={`border rounded-lg overflow-hidden bg-slate-900/50 transition-all ${!iss.collapsed ? "border-indigo-500" : "border-slate-600"}`}
                      >
                        {/* Accordion Header */}
                        <div
                          className="flex items-center gap-3 p-3 bg-slate-800/80 cursor-pointer select-none border-b border-slate-700/50"
                          onClick={() => toggleCase(iss.id)}
                        >
                          <span className="text-[10px] font-bold bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-500/30">
                            Case {iss.id}
                          </span>
                          <span className="text-sm font-semibold flex-1 truncate">
                            {iss.collapsed
                              ? summary || "Click to expand"
                              : "Case details"}
                          </span>
                          <span
                            className={`text-slate-400 transition-transform ${iss.collapsed ? "" : "rotate-180"}`}
                          >
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </span>
                        </div>

                        {/* Accordion Body */}
                        {!iss.collapsed && (
                          <div className="p-4 space-y-5">
                            {/* Applicant Number */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-2">
                                Applicant number{" "}
                                <span className="text-red-400">*</span>
                              </label>
                              {/* ========================================================= */}
                              {/* Applicant Number */}
                              {/* ========================================================= */}

                              <div>
                                <label className="block text-xs font-semibold text-slate-300 mb-2">
                                  Applicant number{" "}
                                  <span className="text-red-400">*</span>
                                </label>

                                <div className="flex items-center gap-2">
                                  {applicants.length > 0 ? (
                                    <div className="relative w-full sm:w-1/2 md:w-1/3 lg:w-1/4 app-dropdown-container">
                                      {/* ================================================= */}
                                      {/* SELECTED APPLICANT BUTTON */}
                                      {/* ================================================= */}

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveDropdown(
                                            activeDropdown === iss.id
                                              ? null
                                              : iss.id,
                                          );

                                          setAppSearchTerm("");
                                        }}
                                        className="flex items-center justify-between w-full text-xs font-semibold text-slate-200 bg-slate-900 border border-slate-600 rounded-lg pl-3 pr-2.5 py-2 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 cursor-pointer hover:bg-slate-800 transition-colors"
                                      >
                                        <span className="truncate">
                                          {iss.data.applicantNo ||
                                            "Select applicant"}
                                        </span>

                                        <svg
                                          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                                            activeDropdown === iss.id
                                              ? "rotate-180"
                                              : ""
                                          }`}
                                          viewBox="0 0 20 20"
                                          fill="currentColor"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 010-1.414z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </button>

                                      {/* ================================================= */}
                                      {/* DROPDOWN */}
                                      {/* ================================================= */}

                                      {activeDropdown === iss.id && (
                                        <div className="absolute left-0 mt-1 w-80 bg-slate-800 border border-slate-600 rounded-md shadow-xl z-50 overflow-hidden">
                                          {/* ================================================= */}
                                          {/* SEARCH */}
                                          {/* ================================================= */}

                                          <div className="p-2 border-b border-slate-700 bg-slate-900">
                                            <input
                                              type="text"
                                              className="w-full bg-slate-950 border border-slate-700 rounded text-xs text-slate-200 px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 placeholder-slate-500"
                                              placeholder="Search App No..."
                                              value={appSearchTerm}
                                              onChange={(e) =>
                                                setAppSearchTerm(e.target.value)
                                              }
                                              autoFocus
                                            />
                                          </div>

                                          {/* ================================================= */}
                                          {/* APPLICANT LIST */}
                                          {/* ================================================= */}

                                          <div className="max-h-80 overflow-y-auto">
                                            {/*
                IMPORTANT:

                applicants contains ALL backend records.

                We create unique applicant numbers ONLY
                for displaying the applicant once.

                We DON'T modify applicants itself.
              */}

                                            {Array.from(
                                              new Map(
                                                applicants.map((app: any) => [
                                                  app.applicant_number,
                                                  app,
                                                ]),
                                              ).values(),
                                            )
                                              .filter((app: any) =>
                                                String(
                                                  app.applicant_number || "",
                                                )
                                                  .toLowerCase()
                                                  .includes(
                                                    appSearchTerm.toLowerCase(),
                                                  ),
                                              )
                                              .map((app: any) => {
                                                {
                                                  /* ========================================= */
                                                }
                                                {
                                                  /* GET ALL TRACKS FOR THIS APPLICANT */
                                                }
                                                {
                                                  /* ========================================= */
                                                }

                                                const applicantTracks =
                                                  applicants.filter(
                                                    (item: any) =>
                                                      item.applicant_number ===
                                                      app.applicant_number,
                                                  );

                                                return (
                                                  <div
                                                    key={app.applicant_number}
                                                    className="border-b border-slate-700/50 last:border-0"
                                                  >
                                                    {/* ===================================== */}
                                                    {/* APPLICANT HEADER */}
                                                    {/* ===================================== */}

                                                    <div
                                                      className={`px-3 py-2 transition-colors ${
                                                        app.applicant_number ===
                                                        iss.data.applicantNo
                                                          ? "bg-slate-700/50"
                                                          : "hover:bg-slate-700"
                                                      }`}
                                                    >
                                                      <div className="flex justify-between items-center">
                                                        {/* Applicant Number */}

                                                        <span
                                                          className={`font-bold text-sm ${
                                                            app.applicant_number ===
                                                            iss.data.applicantNo
                                                              ? "text-white"
                                                              : "text-indigo-300"
                                                          }`}
                                                        >
                                                          {app.applicant_number}
                                                        </span>

                                                        {/* Name */}

                                                        <div className="flex flex-col text-right">
                                                          {app.name && (
                                                            <span
                                                              className={`text-xs font-medium truncate ${
                                                                app.applicant_number ===
                                                                iss.data
                                                                  .applicantNo
                                                                  ? "text-indigo-100"
                                                                  : "text-slate-300"
                                                              }`}
                                                            >
                                                              {app.name}
                                                            </span>
                                                          )}
                                                        </div>
                                                      </div>

                                                      {/* Date */}

                                                      <div className="flex justify-between items-center text-[10px] font-mono mt-1.5">
                                                        <span
                                                          className={
                                                            app.applicant_number ===
                                                            iss.data.applicantNo
                                                              ? "text-indigo-200"
                                                              : "text-slate-400"
                                                          }
                                                        >
                                                          {app.testDate}
                                                        </span>

                                                        <span className="text-slate-500">
                                                          {
                                                            applicantTracks.length
                                                          }{" "}
                                                          {applicantTracks.length ===
                                                          1
                                                            ? "Track"
                                                            : "Tracks"}
                                                        </span>
                                                      </div>
                                                    </div>

                                                    {/* ===================================== */}
                                                    {/* ALL TRACKS */}
                                                    {/* ===================================== */}

                                                    <div className="px-3 pb-2 pt-1 space-y-1">
                                                      {applicantTracks.map(
                                                        (
                                                          track: any,
                                                          index: number,
                                                        ) => {
                                                          /*
                              THIS IS THE IMPORTANT PART.

                              Highlight only when:

                              applicant number matches
                              AND
                              track name matches
                            */

                                                          const isSelected =
                                                            app.applicant_number ===
                                                              iss.data
                                                                .applicantNo &&
                                                            normalizeTrack(track.trackName || "") ===
                                                              normalizeTrack(iss.data.track || "");

                                                          return (
                                                            <div
                                                              key={`${track.trackName}-${index}`}
                                                              onClick={() => {
                                                                handleApplicantSelect(
                                                                  iss.id,
                                                                  {
                                                                    ...app,
                                                                    ...track,
                                                                    applicant_number:
                                                                      app.applicant_number,
                                                                  },
                                                                );
                                                              }}
                                                              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded cursor-pointer border transition-all ${
                                                                isSelected
                                                                  ? "bg-indigo-600 border-indigo-400 shadow-sm"
                                                                  : "bg-slate-900/60 border-slate-700 hover:bg-slate-700 hover:border-slate-600"
                                                              }`}
                                                            >
                                                              {/* Track name */}

                                                              <div className="flex items-center gap-2 min-w-0">
                                                                {/* Selected indicator */}

                                                                {isSelected && (
                                                                  <span className="text-white text-[10px]">
                                                                    ✓
                                                                  </span>
                                                                )}

                                                                <span
                                                                  className={`text-[10px] font-semibold truncate ${
                                                                    isSelected
                                                                      ? "text-white"
                                                                      : "text-slate-300"
                                                                  }`}
                                                                >
                                                                  {
                                                                    track.trackName
                                                                  }
                                                                </span>
                                                              </div>

                                                              {/* Time */}

                                                              {track.startTime && (
                                                                <span
                                                                  className={`text-[9px] font-mono whitespace-nowrap ${
                                                                    isSelected
                                                                      ? "text-indigo-100"
                                                                      : "text-slate-500"
                                                                  }`}
                                                                >
                                                                  {
                                                                    track.startTime
                                                                  }
                                                                </span>
                                                              )}
                                                            </div>
                                                          );
                                                        },
                                                      )}
                                                    </div>
                                                  </div>
                                                );
                                              })}

                                            {/* ================================================= */}
                                            {/* NO RESULTS */}
                                            {/* ================================================= */}

                                            {Array.from(
                                              new Map(
                                                applicants.map((app: any) => [
                                                  app.applicant_number,
                                                  app,
                                                ]),
                                              ).values(),
                                            ).filter((app: any) =>
                                              String(app.applicant_number || "")
                                                .toLowerCase()
                                                .includes(
                                                  appSearchTerm.toLowerCase(),
                                                ),
                                            ).length === 0 && (
                                              <div className="px-3 py-3 text-xs text-slate-500 italic text-center">
                                                No results found
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    /* ===================================================== */
                                    /* MANUAL INPUT WHEN NO APPLICANTS */
                                    /* ===================================================== */

                                    <input
                                      type="text"
                                      placeholder="Enter applicant number"
                                      value={iss.data.applicantNo || ""}
                                      onChange={(e) =>
                                        updateCase(iss.id, (data) => ({
                                          ...data,
                                          applicantNo: e.target.value,
                                        }))
                                      }
                                      className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-all"
                                    />
                                  )}

                                  {/* ======================================================= */}
                                  {/* COPY BUTTON */}
                                  {/* ======================================================= */}

                                  <button
                                    onClick={() => {
                                      if (iss.data.applicantNo) {
                                        handleCopy(
                                          iss.data.applicantNo,
                                          `Copied: ${iss.data.applicantNo}`,
                                        );
                                      }
                                    }}
                                    disabled={!iss.data.applicantNo}
                                    className="p-2 text-slate-400 bg-slate-800 border border-slate-600 rounded-lg hover:bg-slate-700 hover:text-indigo-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    title="Copy Applicant Number"
                                  >
                                    <Copy size={16} />
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="grid md:grid-cols-2 gap-5">
                              {/* Formation Group */}
                              <div>
                                <label className="block text-md font-semibold  text-slate-400 mb-2">
                                  Formation group{" "}
                                  <span className="text-red-400">*</span>
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  {["TW", "LMV"].map((fg) => (
                                    <label
                                      key={fg}
                                      className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg text-sm transition-colors ${
                                        formationGroup === fg
                                          ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                                          : "border-slate-600 text-slate-300"
                                      } ${(iss.data.applicantNo && formationGroup) ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:bg-slate-700"}`}
                                    >
                                      <input
                                        type="radio"
                                        name={`fg-${iss.id}`}
                                        value={fg}
                                        disabled={!!iss.data.applicantNo && !!formationGroup}
                                        className="hidden"
                                        checked={formationGroup === fg}
                                        onChange={() =>
                                          updateCase(iss.id, (data) => ({
                                            ...data,
                                            fg,
                                            track: undefined,
                                            vehicle: undefined,
                                          }))
                                        }
                                      />
                                      {fg}
                                    </label>
                                  ))}
                                </div>
                              </div>
                              {/* Track */}
                              <div>
                                <label className="block text-md font-semibold text-slate-400 mb-2">
                                  Track <span className="text-red-400">*</span>
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  {tracks.length > 0 ? (
                                    tracks.map((t) => (
                                      <label
                                        key={t}
                                        className={`flex items-center justify-center text-center gap-2 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors ${
                                          iss.data.track === t
                                            ? "border-indigo-500 bg-indigo-500/20 text-indigo-300 shadow-[0_0_10px_rgba(79,70,229,0.3)]"
                                            : "border-slate-600 bg-slate-900 text-slate-400"
                                        } ${iss.data.applicantNo ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:bg-slate-800 hover:text-indigo-300 hover:border-indigo-500/50"}`}
                                      >
                                        <input
                                          type="radio"
                                          name={`tr-${iss.id}`}
                                          value={t}
                                          disabled={!!iss.data.applicantNo}
                                          className="hidden"
                                          checked={iss.data.track === t}
                                          onChange={() => {
                                            const newFg = getFormationGroup(t);
                                            updateCase(iss.id, (data) => ({
                                              ...data,
                                              track: t,
                                              
                                              fg: newFg,
                                            }));
                                          }}
                                        />
                                        {t}
                                      </label>
                                    ))
                                  ) : (
                                    <span className="text-xs text-slate-500 mt-1">
                                      Select formation group first
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Reason */}
                            <div>
                              <label className="block text-md font-semibold text-slate-400 mb-2">
                                Reason <span className="text-red-400">*</span>
                              </label>
                              <div className="flex flex-wrap gap-2 mb-2">
                                {REASONS.map((r) => {
                                  const isSelected = (
                                    iss.data.reason || []
                                  ).includes(r);
                                  return (
                                    <label
                                      key={r}
                                      className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg cursor-pointer text-sm transition-colors ${isSelected ? "border-indigo-500 bg-indigo-500/20 text-indigo-300" : "border-slate-600 hover:bg-slate-700 text-slate-300"}`}
                                    >
                                      <input
                                        type="checkbox"
                                        name={`rs-${iss.id}`}
                                        value={r}
                                        className="hidden"
                                        checked={isSelected}
                                        onChange={(e) => {
                                          const current = iss.data.reason || [];
                                          const newReason = e.target.checked
                                            ? [...current, r]
                                            : current.filter((x) => x !== r);
                                          updateCase(iss.id, (data) => ({
                                            ...data,
                                            reason: newReason,
                                          }));
                                        }}
                                      />
                                      {r}
                                    </label>
                                  );
                                })}
                              </div>
                              {iss.data.reason?.includes("Other") && (
                                <input
                                  type="text"
                                  placeholder="Describe the reason..."
                                  value={iss.data.otherReason || ""}
                                  onChange={(e) =>
                                    updateCase(iss.id, (data) => ({
                                      ...data,
                                      otherReason: e.target.value,
                                    }))
                                  }
                                  className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                                />
                              )}
                            </div>

                            <hr className="border-t border-slate-700/50" />

                            <div className="grid md:grid-cols-2 gap-6">
                              {/* Result Affected */}
                              <div>
                                <label className="block text-md font-semibold text-slate-400 mb-3">
                                  Result affected ?
                                </label>
                                <div className="flex flex-col gap-2">
                                  {[
                                    "Yes – passed, software failed",
                                    "Yes – failed, software passed",
                                    "No",
                                  ].map((ra) => (
                                    <label
                                      key={ra}
                                      className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg cursor-pointer text-sm transition-colors ${iss.data.resultAffected === ra ? "border-indigo-500 bg-indigo-500/20 text-indigo-300" : "border-slate-600 hover:bg-slate-700 text-slate-300"}`}
                                    >
                                      <input
                                        type="radio"
                                        name={`ra-${iss.id}`}
                                        value={ra}
                                        className="hidden"
                                        checked={iss.data.resultAffected === ra}
                                        onChange={() =>
                                          updateCase(iss.id, (data) => ({
                                            ...data,
                                            resultAffected: ra,
                                          }))
                                        }
                                      />
                                      {ra}
                                    </label>
                                  ))}
                                </div>
                              </div>
                              {/* Vehicle Used */}
                              <div className="flex flex-col gap-5">
                                <div>
                                  <label className="block text-md font-semibold text-slate-400 mb-3">
                                    Vehicle used
                                  </label>
                                  <div className="flex flex-wrap gap-2">
                                    {vehicles.length > 0 ? (
                                      vehicles.map((v) => (
                                        <label
                                          key={v}
                                          className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg cursor-pointer text-sm transition-colors ${iss.data.vehicle === v ? "border-indigo-500 bg-indigo-500/20 text-indigo-300" : "border-slate-600 hover:bg-slate-700 text-slate-300"}`}
                                        >
                                          <input
                                            type="radio"
                                            name={`veh-${iss.id}`}
                                            value={v}
                                            className="hidden"
                                            checked={iss.data.vehicle === v}
                                            onChange={() =>
                                              updateCase(iss.id, (data) => ({
                                                ...data,
                                                vehicle: v,
                                              }))
                                            }
                                          />
                                          {v}
                                        </label>
                                      ))
                                    ) : (
                                      <span className="text-xs text-slate-500 mt-1">
                                        Select formation group first
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {/* Retests */}
                                <div>
                                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                                    Retests done to get correct result
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="0"
                                    value={iss.data.retests || ""}
                                    onChange={(e) =>
                                      updateCase(iss.id, (data) => ({
                                        ...data,
                                        retests: e.target.value,
                                      }))
                                    }
                                    className="w-full max-w-[120px] bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                                  />
                                </div>
                              </div>
                            </div>
                            <hr className="border-t border-slate-700/50" />
                            <div className="grid md:grid-cols-2 gap-6 items-start">
                              {/* Vehicle Color */}
                              <div className="md:col-span-1">
                                <label className="block text-md font-semibold mb-2 text-slate-400">
                                  Vehicle color
                                </label>
                                <Tabs
                                  items={[
                                    {
                                      label: (
                                        <span className="text-white transition-colors duration-200">
                                          Primary Color
                                        </span>
                                      ),
                                      key: "c1",
                                      children: (
                                        <div className="p-3 bg-slate-800/50 rounded-b-lg -mt-3 border-slate-700">
                                          <div className="flex flex-wrap gap-2">
                                            {COLORS.map((c) => (
                                              <label
                                                key={c.name}
                                                className={`flex items-center gap-2 px-2.5 py-1.5 border rounded-lg cursor-pointer text-xs transition-all duration-200 hover:scale-105 ${iss.data.colorVals?.c1 === c.name ? "border-indigo-500 bg-indigo-500/20 text-indigo-200" : "border-slate-600 hover:bg-slate-700 text-slate-300"}`}
                                              >
                                                <input
                                                  type="radio"
                                                  name={`col1-${iss.id}`}
                                                  value={c.name}
                                                  className="hidden"
                                                  checked={
                                                    iss.data.colorVals?.c1 ===
                                                    c.name
                                                  }
                                                  onChange={() =>
                                                    updateCase(
                                                      iss.id,
                                                      (data) => ({
                                                        ...data,
                                                        colorVals: {
                                                          ...data.colorVals,
                                                          c1: c.name,
                                                        },
                                                      }),
                                                    )
                                                  }
                                                />
                                                <span
                                                  className="w-3.5 h-3.5 rounded-sm inline-block border border-slate-500"
                                                  style={{ background: c.hex }}
                                                ></span>
                                                {c.name}
                                              </label>
                                            ))}
                                          </div>
                                          {iss.data.colorVals?.c1 && (
                                            <button
                                              onClick={() =>
                                                updateCase(iss.id, (data) => ({
                                                  ...data,
                                                  colorVals: {
                                                    ...data.colorVals,
                                                    c1: undefined,
                                                  },
                                                }))
                                              }
                                              className="mt-3 text-xs text-rose-400 hover:text-rose-300 hover:underline transition-colors"
                                            >
                                              Clear Primary Color
                                            </button>
                                          )}
                                        </div>
                                      ),
                                    },
                                    {
                                      label: (
                                        <span className="text-white transition-colors duration-200">
                                          Secondary Color
                                        </span>
                                      ),
                                      key: "c2",
                                      children: (
                                        <div className="p-3 bg-slate-800/50 -mt-3 border-slate-700">
                                          <div className="flex flex-wrap gap-2">
                                            {COLORS.map((c) => (
                                              <label
                                                key={c.name}
                                                className={`flex items-center gap-2 px-2.5 py-1.5 border rounded-lg cursor-pointer text-xs transition-all duration-200 hover:scale-105 ${iss.data.colorVals?.c2 === c.name ? "border-indigo-500 bg-indigo-500/20 text-indigo-200" : "border-slate-600 hover:bg-slate-700 text-slate-300"}`}
                                              >
                                                <input
                                                  type="radio"
                                                  name={`col2-${iss.id}`}
                                                  value={c.name}
                                                  className="hidden"
                                                  checked={
                                                    iss.data.colorVals?.c2 ===
                                                    c.name
                                                  }
                                                  onChange={() =>
                                                    updateCase(
                                                      iss.id,
                                                      (data) => ({
                                                        ...data,
                                                        colorVals: {
                                                          ...data.colorVals,
                                                          c2: c.name,
                                                        },
                                                      }),
                                                    )
                                                  }
                                                />
                                                <span
                                                  className="w-3.5 h-3.5 rounded-sm inline-block border border-slate-500"
                                                  style={{ background: c.hex }}
                                                ></span>
                                                {c.name}
                                              </label>
                                            ))}
                                          </div>
                                          {iss.data.colorVals?.c2 && (
                                            <button
                                              onClick={() =>
                                                updateCase(iss.id, (data) => ({
                                                  ...data,
                                                  colorVals: {
                                                    ...data.colorVals,
                                                    c2: undefined,
                                                  },
                                                }))
                                              }
                                              className="mt-3 text-xs text-rose-400 hover:text-rose-300 hover:underline transition-colors"
                                            >
                                              Clear Secondary Color
                                            </button>
                                          )}
                                        </div>
                                      ),
                                    },
                                  ]}
                                />
                              </div>
                              {/* Comments */}
                              <div className="md:col-span-1">
                                <label className="block text-xs font-semibold text-slate-300 mb-2">
                                  Case Description
                                </label>
                                <textarea
                                  value={iss.data.comments || ""}
                                  onChange={(e) =>
                                    updateCase(iss.id, (data) => ({
                                      ...data,
                                      comments: e.target.value,
                                    }))
                                  }
                                  placeholder="Add case description here..."
                                  className="w-full h-full min-h-[210px] resize-none overflow-y-auto bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-all custom-scrollbar"
                                />
                              </div>
                            </div>

                            {/* Attached Files */}
                            <div className="space-y-3">
                              <div className="flex justify-between items-center">
                                <label className="block text-xs font-semibold text-slate-300">
                                  Attached Files
                                </label>
                                {iss.data.videos &&
                                  iss.data.videos.length > 0 && (
                                    <div className="relative download-menu-container">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDownloadMenu(
                                            activeDownloadMenu ===
                                              `case-${iss.id}`
                                              ? null
                                              : `case-${iss.id}`,
                                          );
                                        }}
                                        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded-md transition-colors"
                                      >
                                        <svg
                                          className="w-4 h-4"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                                        </svg>
                                      </button>
                                      {activeDownloadMenu ===
                                        `case-${iss.id}` && (
                                        <div className="absolute right-0 mt-2 w-48 bg-slate-800 border border-slate-700 rounded-md shadow-lg z-10">
                                          <div className="py-1">
                                            <button
                                              onClick={() => {
                                                handleDownloadAll(
                                                  iss.data.videos?.map((v) => ({
                                                    ...v,
                                                    fileName: v.file.name,
                                                    downloadUrl: v.url,
                                                  })) || [],
                                                );
                                                setActiveDownloadMenu(null);
                                              }}
                                              className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
                                            >
                                              <Download className="w-4 h-4" />
                                              Download All
                                            </button>
                                            <button
                                              onClick={() => {
                                                handleDownloadAsZip({
                                                  applicant_no:
                                                    iss.data.applicantNo,
                                                  files: iss.data.videos?.map(
                                                    (v) => ({
                                                      ...v,
                                                      fileName: v.file.name,
                                                      downloadUrl: v.url,
                                                    }),
                                                  ),
                                                });
                                                setActiveDownloadMenu(null);
                                              }}
                                              className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
                                            >
                                              <FileArchive className="w-4 h-4" />
                                              Download as ZIP
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                              </div>

                              {iss.data.videos &&
                                iss.data.videos.length > 0 && (
                                  <Tabs
                                    className="custom-tabs"
                                    defaultActiveKey="all"
                                    items={(() => {
                                      const videos =
                                        iss.data.videos?.filter(
                                          (v) =>
                                            v.file.type?.startsWith("video/") ||
                                            v.file.name?.match(
                                              /\.(mp4|webm|ogg|mov|mkv|avi)$/i,
                                            ),
                                        ) || [];
                                      const images =
                                        iss.data.videos?.filter(
                                          (v) =>
                                            v.file.type?.startsWith("image/") ||
                                            v.file.name?.match(
                                              /\.(jpg|jpeg|png|gif|webp)$/i,
                                            ),
                                        ) || [];
                                      const others =
                                        iss.data.videos?.filter(
                                          (v) =>
                                            !videos.includes(v) &&
                                            !images.includes(v),
                                        ) || [];

                                      const renderFileCard = (v: VideoItem) => {
                                        const isVideo = videos.includes(v);
                                        const isImage = images.includes(v);
                                        const isZip =
                                          v.file.type?.startsWith(
                                            "application/zip",
                                          ) ||
                                          v.file.name?.match(
                                            /\.(zip|rar|7z|tar)$/i,
                                          );

                                        return (
                                          <div
                                            key={v.id}
                                            className="bg-slate-950 border border-slate-700 rounded-lg overflow-hidden flex flex-col"
                                          >
                                            <div className="w-full h-28 bg-black flex items-center justify-center relative overflow-hidden">
                                              {isVideo ? (
                                                <div
                                                  className="w-full h-full flex items-center justify-center relative group cursor-pointer"
                                                  onClick={() =>
                                                    setSelectedVideo({
                                                      src: v.url,
                                                      poster: "",
                                                      fileName: v.file.name,
                                                      caseFiles:
                                                        iss.data.videos || [],
                                                    })
                                                  }
                                                >
                                                  <Film className="w-8 h-8 text-indigo-400 opacity-50" />
                                                  <div className="absolute inset-0 flex items-center justify-center">
                                                    <div className="w-10 h-10 bg-indigo-600/80 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                                                      <Play
                                                        className="w-4 h-4 text-white ml-0.5"
                                                        fill="currentColor"
                                                      />
                                                    </div>
                                                  </div>
                                                </div>
                                              ) : isImage ? (
                                                <img
                                                  src={v.url}
                                                  alt={v.file.name}
                                                  className="w-full h-full object-contain bg-black"
                                                  onError={(e) => {
                                                    e.currentTarget.src =
                                                      "https://placehold.co/400x300?text=Preview+Error";
                                                  }}
                                                />
                                              ) : isZip ? (
                                                <div className="flex flex-col items-center gap-2">
                                                  <FileArchive className="w-8 h-8 text-amber-400" />
                                                  <span className="text-xs text-slate-400">
                                                    ZIP Archive
                                                  </span>
                                                </div>
                                              ) : (
                                                <div className="flex flex-col items-center gap-2">
                                                  <FileText className="w-8 h-8 text-indigo-400" />
                                                  <span className="text-xs text-slate-400">
                                                    Document
                                                  </span>
                                                </div>
                                              )}
                                            </div>
                                            <div className="p-2 border-t border-slate-800">
                                              <span
                                                className="text-[10px] text-slate-400 break-all"
                                                title={v.file.name}
                                              >
                                                {v.file.name}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      };

                                      const tabItems: TabsProps["items"] = [
                                        {
                                          key: "all",
                                          label: (
                                            <span className="capitalize text-white">
                                              All (
                                              {iss.data.videos?.length || 0})
                                            </span>
                                          ),
                                          children: (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                              {iss.data.videos?.map(
                                                renderFileCard,
                                              )}
                                            </div>
                                          ),
                                        },
                                      ];

                                      if (videos.length > 0) {
                                        tabItems.push({
                                          key: "videos",
                                          label: (
                                            <span className="capitalize text-white">
                                              Videos ({videos.length})
                                            </span>
                                          ),
                                          children: (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                              {videos.map(renderFileCard)}
                                            </div>
                                          ),
                                        });
                                      }
                                      if (images.length > 0) {
                                        tabItems.push({
                                          key: "images",
                                          label: (
                                            <span className="capitalize text-white">
                                              Images ({images.length})
                                            </span>
                                          ),
                                          children: (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                              {images.map(renderFileCard)}
                                            </div>
                                          ),
                                        });
                                      }
                                      if (others.length > 0) {
                                        tabItems.push({
                                          key: "others",
                                          label: (
                                            <span className="capitalize text-white">
                                              Other ({others.length})
                                            </span>
                                          ),
                                          children: (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                              {others.map(renderFileCard)}
                                            </div>
                                          ),
                                        });
                                      }

                                      return tabItems.filter(
                                        (item) =>
                                          item.children &&
                                          React.isValidElement(item.children) &&
                                          Array.isArray(item.children) &&
                                          item.children.length > 0,
                                      );
                                    })()}
                                  />
                                )}

                              <button
                                type="button"
                                onClick={() =>
                                  setActiveVideoUploadCaseId(iss.id)
                                }
                                className="flex items-center justify-center w-full gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-dashed border-indigo-500/50 rounded-lg text-xs font-semibold text-indigo-300 transition-colors"
                              >
                                <Film className="w-4 h-4" />
                                {iss.data.videos?.length
                                  ? `Manage Attachments (${iss.data.videos.length})`
                                  : "Attach Files"}
                              </button>
                            </div>

                            {/* Actions */}
                            <div className="flex justify-end gap-3 mt-4">
                              <button
                                type="button"
                                onClick={() => removeCase(iss.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleCase(iss.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-700 hover:bg-slate-600 border border-slate-500 rounded-md transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" /> Done
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {Cases.length > 0 && (
                <button
                  onClick={addCase}
                  className="w-full flex items-center justify-center gap-2 p-3 text-sm font-semibold text-indigo-400 border border-dashed border-slate-600 hover:border-indigo-500 hover:bg-slate-900 rounded-xl transition-all mt-2"
                >
                  <Plus className="w-4 h-4" /> Add Case
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Video Uploader Modal */}
      {activeVideoUploadCaseId !== null && (
        <VideoUploader
          isOpen={true}
          initialVideos={
            Cases.find((i) => i.id === activeVideoUploadCaseId)?.data.videos ||
            []
          }
          onClose={() => setActiveVideoUploadCaseId(null)}
          onSave={(videos) => {
            // console.log(
            //   `Saving videos for Case ${activeVideoUploadCaseId}:`,
            //   videos.map((v) => v.url)
            // );
            updateCase(activeVideoUploadCaseId!, (data) => ({
              ...data,
              videos,
            }));
            setActiveVideoUploadCaseId(null);
          }}
          selectedApplicant={
            activeVideoUploadCaseId !== null
              ? applicants.find(
                  (app) =>
                    app.applicant_number ===
                    Cases.find((c) => c.id === activeVideoUploadCaseId)?.data
                      .applicantNo,
                )
              : undefined
          }
        />
      )}

      {/* Video Popup Modal */}
      {selectedVideo && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setSelectedVideo(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-4xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-800">
              <h3 className="text-sm font-bold text-slate-200 truncate pr-4">
                {selectedVideo.fileName}
              </h3>
            </div>
            <div className="bg-black w-full aspect-video flex items-center justify-center">
              <VideoPlayer
                src={selectedVideo.src}
                poster={selectedVideo.poster}
                fileName={selectedVideo.fileName}
                className="w-full h-full object-contain"
              />
            </div>
            {renderGallery(selectedVideo.caseFiles, selectedVideo.src)}
          </div>
        </div>
      )}

      {/* Full-screen saving loader */}
      {isSaving && (
        <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-slate-900/70 backdrop-blur-sm">
          <svg
            className="animate-spin h-10 w-10 text-indigo-400"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            ></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          <span className="mt-4 text-lg font-semibold text-slate-200">
            Saving Report...
          </span>
        </div>
      )}

      {selectedVideo && (
        <div
          className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-lg flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedVideo(null);
          }}
        >
          <div
            className="relative w-full max-w-6xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedVideo(null)}
              className="absolute -top-2 -right-2 z-20 p-2 bg-slate-800/80 rounded-full text-white hover:bg-rose-600 transition-colors"
            >
              <X size={24} />
            </button>
            <div className="flex-1 min-h-0">
              <VideoPlayer
                src={selectedVideo.src}
                poster={selectedVideo.poster}
                fileName={selectedVideo.fileName}
                className="w-full h-full rounded-lg shadow-2xl"
              />
            </div>
            {renderGallery(selectedVideo.caseFiles, selectedVideo.src)}
          </div>
        </div>
      )}
      {selectedImage && (
        <div
          className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-lg flex items-center justify-center p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="relative w-full max-w-6xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedImage(null)}
              className="absolute -top-2 -right-2 z-20 p-2 bg-slate-800/80 rounded-full text-white hover:bg-rose-600 transition-colors"
            >
              <X size={24} />
            </button>
            <div className="flex-1 min-h-0 bg-black flex items-center justify-center rounded-t-lg">
              <img
                src={selectedImage.src}
                alt={selectedImage.fileName}
                className="max-w-full max-h-full object-contain"
              />
            </div>
            {renderGallery(selectedImage.caseFiles, selectedImage.src)}
          </div>
        </div>
      )}
    </div>
  );
}

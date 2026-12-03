import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { Tabs, Spin } from "antd";
import { VideoUploader, type VideoItem } from "../components/VideoUploader";
import {
  Copy,
  Download,
  FileArchive,
  Pin,
  Activity,
  CheckCircle,
  XCircle,
  ZoomIn,
  Film,
  Play,
  FileText,
  DownloadIcon,
  VideoIcon,
  X,
  Edit2Icon,
  Save,
  Share2,
  FileTerminal,
  Grid,
  Search,
  List,
  ChevronDown,
} from "lucide-react";
import { handleUpdateCase as performUpdateCase } from "../utils/helper";
import { Link } from "react-router-dom";
import { RTO_OPTIONS } from "../../../components/RtoProvider";
import toast from "react-hot-toast";

type ResultsTabKey = "all" | "pending" | "resolved" | "rejected" | "pinned";

interface ResultsTabProps {
  reports: any[];
  pagination: {
    hasNextPage: boolean;
    nextCursor: string | null;
  } | null;
  expandedReports: Set<string>;
  toggleReport: (id: string) => void;
  activeActionCaseId: string | null;
  setActiveActionCaseId: (id: string | null) => void;
  resolutionState: {
    [key: string]: { reason: string; mode: "resolving" | "rejecting" | null };
  };
  setResolutionState: React.Dispatch<React.SetStateAction<any>>;
  handleUpdateStatus: (
    caseId: string,
    status: "Resolved" | "Rejected",
  ) => Promise<void>;
  handleAnalyze: (
    rto: string,
    track: string,
    date: string,
    caseId: string,
    appNo?: string,
    startTime?: string,
  ) => void;
  togglePin: (caseData: any) => void;
  handleCopy: (text: string | undefined, message: string) => void;
  activeDownloadMenu: string | null;
  setActiveDownloadMenu: (id: string | null) => void;
  handleDownloadAll: (files: any[]) => void;
  handleDownloadAsZip: (caseData: any) => void;
  resolveDownloadUrl: (file: any) => string;
  handleDownload: (url: string, fileName: string) => void;
  setSelectedImage: (
    image: { src: string; fileName: string; caseFiles: any[] } | null,
  ) => void;
  setSelectedVideo: (
    video: {
      src: string;
      poster: string;
      fileName: string;
      caseFiles: any[];
    } | null,
  ) => void;
  fetchSummary: () => void;
  fetchMoreCases: (cursor: string | null, status?: string) => void;
  setResultsTab: (tab: ResultsTabKey) => void;
  resultsTab: ResultsTabKey;
  isFetchingMore: boolean;
  editingCaseId: string | null;
  setEditingCaseId: (id: string | null) => void;
  editingCaseData: any | null;
  setEditingCaseData: (data: any | null) => void;
  editingCaseFiles: VideoItem[];
  setEditingCaseFiles: (files: VideoItem[]) => void;
  statusCounts: {
    all: number;
    pending: number;
    resolved: number;
    rejected: number;
    pinned: number;
  };
}

export const ResultsTab: React.FC<ResultsTabProps> = ({
  reports,
  pagination,
  resultsTab,
  setResultsTab,
  expandedReports,
  toggleReport,
  activeActionCaseId,
  setActiveActionCaseId,
  resolutionState,
  setResolutionState,
  handleUpdateStatus,
  handleAnalyze,
  togglePin,
  handleCopy,
  activeDownloadMenu,
  setActiveDownloadMenu,
  handleDownloadAll,
  handleDownloadAsZip,
  setSelectedImage,
  setSelectedVideo,
  resolveDownloadUrl,
  handleDownload,
  fetchMoreCases,
  isFetchingMore,
  editingCaseId,
  setEditingCaseId,
  editingCaseData,
  setEditingCaseData,
  editingCaseFiles,
  setEditingCaseFiles,
  statusCounts,
}) => {
  const [attachedFilesTab, setAttachedFilesTab] = useState<
    "all" | "videos" | "images" | "others"
  >("all");
  const [newComment, setNewComment] = useState("");
  const [openAttachments, setOpenAttachments] = useState<Set<string>>(
    new Set(),
  );
  const [attachmentView, setAttachmentView] = useState<"card" | "list">("card");
  const [isUploaderOpen, setIsUploaderOpen] = useState(false);

  const handlePreview = (file: any, caseFiles: any[]) => {
    const fileUrl = resolveDownloadUrl(file);
    const isVideo =
      file.contentType?.startsWith("video/") ||
      file.fileName?.match(/\.(mp4|webm|ogg|mov|mkv|avi)$/i);
    const isImage =
      file.contentType?.startsWith("image/") ||
      file.fileName?.match(/\.(jpg|jpeg|png|gif|webp)$/i);

    if (isImage) {
      setSelectedImage({ src: fileUrl, fileName: file.fileName, caseFiles });
    } else if (isVideo) {
      setSelectedVideo({
        src: fileUrl,
        poster: file.thumbnailUrl
          ? resolveDownloadUrl({ downloadUrl: file.thumbnailUrl })
          : "",
        fileName: file.fileName,
        caseFiles,
      });
    } else {
      // Fallback for other file types
      handleDownload(fileUrl, file.fileName);
    }
  };

  const [applicantNoSearch, setApplicantNoSearch] = useState("");

  const [groupFilters, setGroupFilters] = useState<("LMV" | "TW")[]>([]);
  const [vehicleFilters, setVehicleFilters] = useState<
    ("Car" | "Bike" | "Scooty" | "Tractor"  | "Chhota hathi")[]
  >([]);

  const handleGroupFilterChange = (group: "LMV" | "TW") => {
    setGroupFilters((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group],
    );
  };

  const handleVehicleFilterChange = (
    vehicle: "Car" | "Bike" | "Scooty" | "Tractor" | "Chhota hathi",
  ) => {
    setVehicleFilters((prev) =>
      prev.includes(vehicle)
        ? prev.filter((v) => v !== vehicle)
        : [...prev, vehicle],
    );
  };
  const handleCommentSubmit = (Case: any) => {
    if (!newComment.trim()) {
      return; // Don't submit empty comments
    }

    // Use the existing performUpdateCase function to submit the comment
    performUpdateCase(
      { ...Case, newComment }, // Pass case data with the new comment
      [], // Pass an empty array for files since we are only adding a comment
      {
        onSuccess: () => {
          setNewComment(""); // Clear the input box
          toast.success("Comment added successfully!");
          // Refresh the case list to show the new comment
          fetchMoreCases(null, resultsTab);
        },
        onClose: () => {
          // Optional: handle closure if needed
        },
      },
    );
  };

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const handleEditClick = (caseData: any) => {
    setEditingCaseId(caseData._id);
    // Keep comments as an array for chat-like display
    setEditingCaseData({ ...caseData });
    setNewComment(""); // Reset new comment input

    // When starting an edit, clear the files list to only show newly added ones.
    setEditingCaseFiles([]);
  };

  const handleCancelEdit = () => {
    setEditingCaseId(null);
    setEditingCaseData(null);
    setEditingCaseFiles([]);
    setNewComment("");
  };

  const toggleAttachments = (caseId: string) => {
    setOpenAttachments((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) {
        next.delete(caseId);
      } else {
        next.add(caseId);
      }
      return next;
    });
  };

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // --- Start: Logic from the working HTML example ---
  const isLoadingRef = useRef(false);

  useEffect(() => {
    // When the parent component signals
    //  fetch is complete, unlock the local guard.
    if (!isFetchingMore) {
      isLoadingRef.current = false;
    }
  }, [isFetchingMore]);

  const loadNextChunk = useCallback(() => {
    if (isLoadingRef.current) return;
    if (!pagination?.hasNextPage) return;
    if (!pagination?.nextCursor) return;

    isLoadingRef.current = true;

    fetchMoreCases(pagination.nextCursor, resultsTab);
  }, [
    pagination?.nextCursor,
    pagination?.hasNextPage,
    resultsTab,
    fetchMoreCases,
  ]);

  // 1. IntersectionObserver to watch the sentinel element
  useEffect(() => {
    const scrollArea = scrollContainerRef.current;
    if (!scrollArea) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            loadNextChunk();
          }
        });
      },
      { root: scrollArea, threshold: 0.1 },
    ); // Use scrollArea as root

    const currentSentinel = sentinelRef.current;
    if (currentSentinel) {
      observer.observe(currentSentinel);
    }

    return () => {
      if (currentSentinel) {
        observer.unobserve(currentSentinel);
      }
    };
  }, [loadNextChunk, resultsTab]);

  // 2. Backup scroll listener for edge cases
  useEffect(() => {
    const handleScrollSave = (e: Event) => {
      const target = e.target as HTMLDivElement;
      sessionStorage.setItem(
        "adts_results_scroll_position",
        String(target.scrollTop),
      );
    };

    const scrollArea = scrollContainerRef.current;
    if (!scrollArea) return;

    const onScroll = () => {
      const nearBottom =
        scrollArea.scrollTop + scrollArea.clientHeight >=
        scrollArea.scrollHeight - 40;
      if (nearBottom) {
        loadNextChunk();
      }
    };

    scrollArea.addEventListener("scroll", handleScrollSave);
    scrollArea.addEventListener("scroll", onScroll);
    return () => {
      scrollArea.removeEventListener("scroll", onScroll);
      scrollArea.removeEventListener("scroll", handleScrollSave);
    };
  }, [loadNextChunk, resultsTab]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      // When the page is about to be unloaded, save the currently open case.
      if (expandedReports.size > 0) {
        const expandedCaseId = expandedReports.values().next().value;
        if (expandedCaseId) {
          sessionStorage.setItem("adts_expanded_case_id", expandedCaseId);
        }
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [expandedReports]);

  // 3. "Top-up" logic: if content doesn't fill the screen, load more.
  const filteredReports = useMemo(() => {
    let tempReports = reports;

    if (groupFilters.length > 0) {
      tempReports = tempReports.filter(
        (report) =>
          report.formation_group?.group &&
          groupFilters.includes(report.formation_group.group),
      );
    }

    if (vehicleFilters.length > 0) {
      tempReports = tempReports.filter(
        (report) =>
          report.vehicle_used && vehicleFilters.includes(report.vehicle_used),
      );
    }

    // Applicant number search
    if (applicantNoSearch.trim()) {
      tempReports = tempReports.filter((report) =>
        report.applicant_no
          ?.toLowerCase()
          .includes(applicantNoSearch.trim().toLowerCase()),
      );
    }

    // Build version search

    return tempReports;
  }, [reports, groupFilters, applicantNoSearch, vehicleFilters]);

  useEffect(() => {
    if (isFetchingMore) return;

    const timeoutId = setTimeout(() => {
      const scrollArea = scrollContainerRef.current;

      if (
        scrollArea &&
        pagination?.hasNextPage &&
        scrollArea.scrollHeight <= scrollArea.clientHeight
      ) {
        loadNextChunk();
      }
    }, 150);

    return () => clearTimeout(timeoutId);
  }, [
    reports.length,
    pagination?.nextCursor,
    pagination?.hasNextPage,
    isFetchingMore,
    loadNextChunk,
  ]);

  const filterContent = (
    <div className="flex items-center gap-4 p-1 flex-wrap">
      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Search Applicant No..."
          value={applicantNoSearch}
          onChange={(e) => setApplicantNoSearch(e.target.value)}
          className="form-input h-8 w-48 rounded-md border-slate-600 bg-slate-800 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:ring-indigo-500 pl-8"
        />
      </div>

      <div className="h-5 w-px bg-slate-700" />

      {/* Vehicle Filter */}
      <div className="relative">
        <details className="group">
          <summary className="list-none cursor-pointer flex items-center justify-between min-w-[150px] px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-200 hover:border-indigo-500">
            <span>
              {vehicleFilters.length
                ? `${vehicleFilters.length} Vehicle(s)`
                : "Select Vehicles"}
            </span>
            <ChevronDown
              size={16}
              className="transition-transform group-open:rotate-180"
            />
          </summary>

          <div className="absolute z-50 mt-2 w-48 rounded-lg border border-slate-700 bg-slate-900 shadow-xl p-3 space-y-2">
            {(["Car", "Bike" , "Scooty", "Tractor",  "Chhota hathi"] as const).map(
              (vehicle) => (
                <label
                  key={vehicle}
                  className="flex items-center gap-2 cursor-pointer hover:bg-slate-800 rounded px-2 py-1"
                >
                  <input
                    type="checkbox"
                    checked={vehicleFilters.includes(vehicle)}
                    onChange={() => handleVehicleFilterChange(vehicle)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-indigo-600"
                  />
                  <span className="text-sm text-slate-300">{vehicle}</span>
                </label>
              ),
            )}
          </div>
        </details>
      </div>

      {/* Group Filter */}
      <div className="relative">
        <details className="group">
          <summary className="list-none cursor-pointer flex items-center justify-between min-w-[150px] px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-200 hover:border-indigo-500">
            <span>
              {groupFilters.length
                ? `${groupFilters.length} Group(s)`
                : "Select Groups"}
            </span>
            <ChevronDown
              size={16}
              className="transition-transform group-open:rotate-180"
            />
          </summary>

          <div className="absolute z-50 mt-2 w-48 rounded-lg border border-slate-700 bg-slate-900 shadow-xl p-3 space-y-2">
            {(["LMV", "TW"] as const).map((group) => (
              <label
                key={group}
                className="flex items-center gap-2 cursor-pointer hover:bg-slate-800 rounded px-2 py-1"
              >
                <input
                  type="checkbox"
                  checked={groupFilters.includes(group)}
                  onChange={() => handleGroupFilterChange(group)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-indigo-600"
                />
                <span className="text-sm text-slate-300">{group}</span>
              </label>
            ))}
          </div>
        </details>
      </div>

      {(vehicleFilters.length > 0 || groupFilters.length > 0) && (
        <>
          <div className="h-5 w-px bg-slate-700" />

          <button
            onClick={() => {
              setVehicleFilters([]);
              setGroupFilters([]);
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 hover:border-red-400 transition-all text-sm font-medium"
          >
            <X size={16} />
            Clear
          </button>
        </>
      )}
    </div>
  );
  const renderFileIcon = (file: any) => {
    const isVideo =
      file.contentType?.startsWith("video/") ||
      file.fileName?.match(/\.(mp4|webm|ogg|mov|mkv|avi)$/i);
    const isImage =
      file.contentType?.startsWith("image/") ||
      file.fileName?.match(/\.(jpg|jpeg|png|gif|webp)$/i);
    const isZip =
      file.contentType?.startsWith("application/zip") ||
      file.fileName?.match(/\.(zip|rar|7z|tar)$/i);

    if (isVideo) return <Film size={16} className="text-indigo-400" />;
    if (isImage) return <FileText size={16} className="text-emerald-400" />;
    if (isZip) return <FileArchive size={16} className="text-amber-400" />;
    return <FileText size={16} className="text-slate-400" />;
  };

  return (
    <div>
      <Tabs
        activeKey={resultsTab}
        onChange={(key) => {
          const nextTab = key as ResultsTabKey;
          isLoadingRef.current = true;
          setResultsTab(nextTab);
          setGroupFilters([]);
          fetchMoreCases(null, nextTab);
        }}
        tabBarExtraContent={{ right: filterContent }}
        items={(
          ["all", "pending", "resolved", "rejected", "pinned"] as const
        ).map((tabName) => {
          const getCountForTab = (tab: ResultsTabKey) => {
            return statusCounts[tab] ?? 0;
          };

          return {
            label: (
              <span className="capitalize text-white">
                {tabName}({getCountForTab(tabName)})
              </span>
            ),
            key: tabName,
            children:
              resultsTab === tabName ? (
                <div
                  ref={scrollContainerRef} // This ref is crucial for the observer's root
                  className="space-y-4 overflow-y-auto max-h-[calc(100vh-14rem)] custom-scrollbar"
                >
                  {filteredReports.length === 0 && !isFetchingMore ? (
                    <div className="text-center text-slate-500 py-8">
                      No {tabName} Cases.
                    </div>
                  ) : (
                    filteredReports.map((Case: any) => {
                      const isExpanded = expandedReports.has(Case._id);
                      const isPinned = Case.testReportId?.logFileId?.isPinned;
                      const isEditing = editingCaseId === Case._id;
                      const areAttachmentsOpen = openAttachments.has(Case._id);
                      return (
                        <div
                          id={`case-${Case._id}`}
                          key={Case._id}
                          className={`border rounded-lg overflow-hidden bg-slate-900/50 transition-all ${isExpanded ? "border-indigo-500 shadow-lg shadow-indigo-500/10" : "border-slate-700"}`}
                        >
                          <div
                            className="flex items-center gap-3 p-4 bg-slate-800/80 cursor-pointer select-none border-b border-slate-700/50"
                            onClick={() => toggleReport(Case._id)}
                          >
                            {/* <span>{index}</span> */}
                            <div className=" relative flex-1 grid grid-cols-2 md:grid-cols-6 gap-2 overflow-visible">
                              <div
                                className={`absolute top-5   right-3 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-lg
      ${
        Case.action?.status?.toLowerCase() === "pending"
          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
          : Case.action?.status?.toLowerCase() === "resolved"
            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
            : Case.action?.status?.toLowerCase() === "rejected"
              ? "bg-red-500/20 text-red-300 border-red-500/40"
              : Case.action?.status?.toLowerCase() === "pinned"
                ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
                : "bg-slate-700/40 text-slate-300 border-slate-600"
      }`}
                              >
                                {Case.action?.status}
                              </div>
                              <div>
                                <span className="text-xs text-slate-500 block">
                                  Applicant No
                                </span>
                                <div className="flex items-center gap-2">
                                  <div className="flex flex-col gap-2">
                                    <span className="font-semibold text-indigo-300">
                                      {Case.applicant_no || "-"}
                                    </span>
                                    <span className="font-semibold text-indigo-300">
                                      {Case.applicantName}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-4">
                                    {Case.applicant_no && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCopy(
                                            Case.applicant_no,
                                            `Copied: ${Case.applicant_no}`,
                                          );
                                        }}
                                        className="text-slate-500 hover:text-indigo-300 transition-colors"
                                        title="Copy Applicant Number"
                                      >
                                        <Copy size={14} />
                                      </button>
                                    )}
                                    {Case.applicantName && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCopy(
                                            Case.applicantName,
                                            `Copied: ${Case.applicantName}`,
                                          );
                                        }}
                                        className="text-slate-500 hover:text-indigo-300 transition-colors"
                                        title="Copy Applicant Name"
                                      >
                                        <Copy size={14} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col gap-1">
                                <span className="text-xs text-slate-500 block">
                                  RTO Code
                                </span>
                                <span className="font-semibold text-slate-200">
                                  {Case.testReportId?.rtoCode || "-"}{" "}
                                </span>
                                <span className=" text-slate-200">
                                  {Case.testReportId?.rtoCode && (
                                    <span className="text-sm text-indigo-300">
                                      {RTO_OPTIONS.find(
                                        (opt) =>
                                          opt.val === Case.testReportId.rtoCode,
                                      )
                                        ?.label.split("–")[1]
                                        ?.trim()}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1">
                                <span className="text-xs text-slate-500 block">
                                  Group
                                </span>
                                <span className="font-semibold text-slate-200">
                                  {Case.formation_group?.group || "-"} |{" "}
                                  {Case.formation_group?.tracks?.join(", ") ||
                                    "-"}
                                </span>
                                <span className="text-indigo-200">
                                  {Case.vehicle_used}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1">
                                <span className="text-xs text-slate-500 block">
                                  Date
                                </span>
                                <span className="font-semibold text-slate-200">
                                  {Case.testReportId?.date
                                    ? new Date(
                                        Case.testReportId.date,
                                      ).toLocaleDateString("en-GB", {
                                        weekday: "short",
                                        day: "numeric",
                                        month: "long",
                                        year: "numeric",
                                      })
                                    : "-"}
                                </span>
                                <span className="font-semibold text-indigo-300">
                                  {Case.startTime || "-"}
                                </span>
                              </div>

                              <div>
                                <span className="text-xs text-slate-500 block">
                                  Reason
                                </span>

                                <div className="group relative inline-block">
                                  <span className="font-semibold text-slate-200 cursor-pointer">
                                    {Case.reason
                                      ? Case.reason.length > 15
                                        ? `${Case.reason.slice(0, 45)}...`
                                        : Case.reason
                                      : "-"}
                                  </span>

                                  {Case.reason && (
                                    <div className="absolute right-full font-semibold top-1/2 mr-3 -translate-y-1/2 hidden group-hover:block z-100 w-76   rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-sm  text-white shadow-xl whitespace-normal break-words">
                                      {Case.reason}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                            {!isEditing && (
                              <span
                                className={`text-slate-400 transition-transform ${isExpanded ? "" : "rotate-180"}`}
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
                            )}
                          </div>
                          {isExpanded && (
                            <div className="p-5 space-y-6">
                              {Case.action?.status === "Resolved" && (
                                <div className="bg-emerald-500/10 p-4 rounded-lg border border-emerald-500/20">
                                  <h5 className="text-sm font-bold text-emerald-400 mb-2">
                                    Case Resolved
                                  </h5>
                                  <p className="text-xs text-slate-300 whitespace-pre-wrap">
                                    {Case.action?.reason ||
                                      Case.action?.remarks ||
                                      "No reason provided."}
                                  </p>
                                </div>
                              )}
                              {Case.action?.status === "Rejected" && (
                                <div className="bg-rose-500/10 p-4 rounded-lg border border-rose-500/20">
                                  <h5 className="text-sm font-bold text-rose-400 mb-2">
                                    Case Rejected
                                  </h5>
                                  <p className="text-xs text-slate-300 whitespace-pre-wrap">
                                    {Case.action?.reason ||
                                      Case.action?.remarks ||
                                      "No reason provided."}
                                  </p>
                                </div>
                              )}
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                <div className="space-y-3">
                                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-slate-700 pb-1">
                                    Basic Info
                                  </h4>
                                  <div className="grid grid-cols-2 gap-2 text-sm">
                                    <span className="text-slate-400">
                                      Build Version:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case?.buildVersion || ""}
                                    </span>

                                    <span className="text-slate-400">
                                      RTO Code:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.testReportId?.rtoCode || "-"}
                                    </span>

                                    <span className="text-slate-400">
                                      Date:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.testReportId?.date
                                        ? new Date(
                                            Case.testReportId.date,
                                          ).toLocaleDateString("en-GB", {
                                            weekday: "short",
                                            day: "numeric",
                                            month: "long",
                                            year: "numeric",
                                          })
                                        : "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Last Updated:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case?.updatedAt
                                        ? new Date(
                                            Case?.updatedAt,
                                          ).toLocaleDateString("en-GB", {
                                            weekday: "short",
                                            day: "numeric",
                                            month: "long",
                                            year: "numeric",
                                          })
                                        : "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Group:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.formation_group?.group || "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Retests:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.restest_no || "-"}
                                    </span>
                                  </div>
                                </div>
                                <div className="space-y-3">
                                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-slate-700 pb-1">
                                    Case Details
                                  </h4>
                                  <div className="grid grid-cols-2 gap-2 text-sm">
                                    <span className="text-slate-400">
                                      Reason:
                                    </span>
                                    <span className="text-rose-300">
                                      {Case.reason || "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Result Affected:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.result_affected || "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Vehicle:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.vehicle_used || "-"}
                                    </span>
                                    <span className="text-slate-400">
                                      Vehicle Color:
                                    </span>
                                    <span className="text-slate-200">
                                      {Case.vehicle_color || "-"}
                                    </span>
                                  </div>
                                </div>
                                <div className="space-y-3">
                                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-slate-700 pb-1">
                                    Case Description
                                  </h4>
                                  <div className="max-h-32 overflow-y-auto rounded-md border border-slate-700 bg-slate-900/50 p-3 custom-scrollbar">
                                    {Array.isArray(Case.comments) &&
                                    Case.comments.length > 0 ? (
                                      <div className="space-y-3">
                                        {Case.comments.map(
                                          (comment: any, index: number) => (
                                            <div
                                              key={index}
                                              className="bg-slate-800/70 rounded-lg p-3 shadow-sm"
                                            >
                                              <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">
                                                {comment.text}
                                              </p>
                                              <p className="text-xs text-slate-500 text-right mt-2 opacity-70">
                                                {new Date(
                                                  comment.createdAt,
                                                ).toLocaleString()}
                                              </p>
                                            </div>
                                          ),
                                        )}
                                      </div>
                                    ) : (
                                      <p className="text-sm text-slate-500 italic">
                                        No comments yet. Add one below.
                                      </p>
                                    )}
                                  </div>
                                  <div className="col-span-full">
                                    <textarea
                                      value={newComment}
                                      onChange={(e) =>
                                        setNewComment(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          handleCommentSubmit(Case);
                                        }
                                      }}
                                      placeholder="Type your reply and press Enter to send..."
                                      className="w-full h-20 resize-none bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all custom-scrollbar"
                                    />
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-3">
                                <div
                                  className="flex justify-between items-center cursor-pointer"
                                  onClick={() => toggleAttachments(Case._id)}
                                >
                                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                                    <svg
                                      className={`w-4 h-4 text-slate-400 transition-transform ${!areAttachmentsOpen ? "-rotate-90" : ""}`}
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <path d="m6 9 6 6 6-6" />
                                    </svg>
                                    Attached Files
                                  </h4>
                                  {Array.isArray(Case.files) &&
                                    Case.files.length > 0 && (
                                      <div className="flex items-center gap-2">
                                        <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg p-0.5">
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setAttachmentView("card");
                                            }}
                                            className={`p-1.5 rounded-md transition-colors ${attachmentView === "card" ? "bg-indigo-500/20 text-indigo-300" : "text-slate-400 hover:text-white hover:bg-slate-700/50"}`}
                                            title="Card View"
                                          >
                                            <Grid size={16} />
                                          </button>
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setAttachmentView("list");
                                            }}
                                            className={`p-1.5 rounded-md transition-colors ${attachmentView === "list" ? "bg-indigo-500/20 text-indigo-300" : "text-slate-400 hover:text-white hover:bg-slate-700/50"}`}
                                            title="List View"
                                          >
                                            <List size={16} />
                                          </button>
                                          <div className="relative">
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveDownloadMenu(
                                                  activeDownloadMenu ===
                                                    Case._id
                                                    ? null
                                                    : Case._id,
                                                );
                                              }}
                                              className=" p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded-md transition-colors"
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
                                              Case._id && (
                                              <div className="absolute right-0 top-full mt-2 w-48 bg-slate-800 border border-slate-700 rounded-md shadow-lg z-10">
                                                <div className="py-1">
                                                  <button
                                                    onClick={() => {
                                                      handleDownloadAll(
                                                        Case.files,
                                                      );
                                                      setActiveDownloadMenu(
                                                        null,
                                                      );
                                                    }}
                                                    className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
                                                  >
                                                    <Download className="w-4 h-4" />
                                                    Download All
                                                  </button>
                                                  <button
                                                    onClick={() => {
                                                      handleDownloadAsZip(Case);
                                                      setActiveDownloadMenu(
                                                        null,
                                                      );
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
                                        </div>
                                      </div>
                                    )}
                                  {isEditing && (
                                    <button
                                      onClick={() => setIsUploaderOpen(true)}
                                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-dashed border-indigo-500/30 rounded-lg"
                                    >
                                      <Download />
                                      Manage Attachments (
                                      {editingCaseFiles.length})
                                    </button>
                                  )}
                                </div>
                                {areAttachmentsOpen &&
                                  attachmentView === "card" &&
                                  !isEditing &&
                                  Array.isArray(Case.files) &&
                                  Case.files.length > 0 && (
                                    <Tabs
                                      className="text-white"
                                      activeKey={attachedFilesTab}
                                      onChange={(key) =>
                                        setAttachedFilesTab(key as any)
                                      }
                                      items={(() => {
                                        const videos =
                                          Case.files?.filter(
                                            (v: any) =>
                                              v.contentType?.startsWith(
                                                "video/",
                                              ) ||
                                              v.streamUrl ||
                                              v.fileName?.match(
                                                /\.(mp4|webm|ogg|mov|mkv|avi)$/i,
                                              ),
                                          ) || [];
                                        const images =
                                          Case.files?.filter(
                                            (v: any) =>
                                              v.contentType?.startsWith(
                                                "image/",
                                              ) ||
                                              v.fileName?.match(
                                                /\.(jpg|jpeg|png|gif|webp)$/i,
                                              ),
                                          ) || [];
                                        const others =
                                          Case.files?.filter(
                                            (v: any) =>
                                              !videos.includes(v) &&
                                              !images.includes(v),
                                          ) || [];

                                        const allFiles = {
                                          all: Case.files,
                                          videos,
                                          images,
                                          others,
                                        };
                                        const renderFileCard = (file: any) => {
                                          const isVideo = videos.includes(file);
                                          const isImage = images.includes(file);
                                          const isZip =
                                            file.contentType?.startsWith(
                                              "application/zip",
                                            ) ||
                                            file.fileName?.match(
                                              /\.(zip|rar|7z|tar)$/i,
                                            );
                                          const fileUrl =
                                            resolveDownloadUrl(file);
                                          const posterUrl = file.thumbnailUrl
                                            ? resolveDownloadUrl({
                                                downloadUrl: file.thumbnailUrl,
                                              })
                                            : "";

                                          return (
                                            <div
                                              key={file.fileName}
                                              className="bg-slate-950 border border-slate-700 rounded-lg overflow-hidden flex flex-col"
                                            >
                                              <div className="w-full h-28 bg-black flex items-center justify-center relative overflow-hidden">
                                                {isImage ? (
                                                  <div
                                                    className="w-full h-full relative group cursor-pointer"
                                                    onClick={() =>
                                                      handlePreview(
                                                        file,
                                                        Case.files,
                                                      )
                                                    }
                                                  >
                                                    <img
                                                      src={fileUrl}
                                                      alt={file.fileName}
                                                      className="w-full h-full object-contain bg-black"
                                                      onError={(e) => {
                                                        e.currentTarget.src =
                                                          "https://placehold.co/400x300?text=Preview+Error";
                                                      }}
                                                    />
                                                    <div
                                                      title="Click to zoom"
                                                      className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                                    >
                                                      <ZoomIn className="w-8 h-8 text-white" />
                                                    </div>
                                                  </div>
                                                ) : isVideo ? (
                                                  <div
                                                    className="w-full h-full flex items-center justify-center relative group cursor-pointer"
                                                    onClick={() =>
                                                      handlePreview(
                                                        file,
                                                        Case.files,
                                                      )
                                                    }
                                                  >
                                                    {posterUrl ? (
                                                      <img
                                                        src={posterUrl}
                                                        alt={file.fileName}
                                                        className="w-full h-full object-cover opacity-60 group-hover:opacity-80 transition-opacity"
                                                        onError={(e) => {
                                                          console.error(
                                                            "Thumbnail failed to load:",
                                                            posterUrl,
                                                          );
                                                          e.currentTarget.style.display =
                                                            "none";
                                                        }}
                                                      />
                                                    ) : (
                                                      <Film className="w-10 h-10 text-indigo-400 opacity-40 group-hover:opacity-60 transition-opacity" />
                                                    )}
                                                    <div
                                                      title="Click to play"
                                                      className="absolute inset-0 flex items-center justify-center"
                                                    >
                                                      <div className="w-10 h-10 bg-indigo-600/80 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                                                        <Play
                                                          className="w-4 h-4 text-white ml-0.5"
                                                          fill="currentColor"
                                                        />
                                                      </div>
                                                    </div>
                                                    <div className="absolute top-1 right-1 bg-black/50 text-white text-xs px-1.5 py-0.5 rounded-full">
                                                      <span className="text-blue-500 text-sm">
                                                        {file.videoDuration}
                                                      </span>
                                                    </div>
                                                  </div>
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
                                              <div className="p-2 border-t border-slate-800 flex items-center justify-between">
                                                <span
                                                  className="text-[10px] text-slate-400 break-all"
                                                  title={file.fileName}
                                                >
                                                  {file.fileName}
                                                </span>
                                                <Link
                                                  target="blank"
                                                  title="Open in next tab "
                                                  to={`/watch?videoUrl=${encodeURIComponent(fileUrl)}`}
                                                  className="p-1 text-slate-400 hover:text-white rounded-md transition-colors"
                                                >
                                                  <VideoIcon className="w-3 h-3" />
                                                </Link>
                                                <button
                                                  onClick={() =>
                                                    handleDownload(
                                                      fileUrl,
                                                      file.fileName,
                                                    )
                                                  }
                                                  className="p-1 text-slate-400 hover:text-white rounded-md transition-colors"
                                                >
                                                  <DownloadIcon className="w-3 h-3" />
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        };

                                        return (
                                          [
                                            "all",
                                            "videos",
                                            "images",
                                            "others",
                                          ] as const
                                        )
                                          .filter((tabName) => {
                                            if (tabName === "all")
                                              return (
                                                allFiles.videos.length > 0 ||
                                                allFiles.images.length > 0 ||
                                                allFiles.others.length > 0
                                              );
                                            return allFiles[tabName].length > 0;
                                          })
                                          .map((tabName) => {
                                            const filesForTab =
                                              allFiles[tabName];
                                            return {
                                              key: tabName,
                                              label: (
                                                <span className="capitalize text-white">
                                                  {tabName === "others"
                                                    ? "Other"
                                                    : tabName}{" "}
                                                  ({filesForTab.length})
                                                </span>
                                              ),
                                              children: (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                                  {filesForTab.map(
                                                    renderFileCard,
                                                  )}
                                                </div>
                                              ),
                                            };
                                          });
                                      })()}
                                    />
                                  )}
                                {areAttachmentsOpen &&
                                  attachmentView === "list" &&
                                  !isEditing &&
                                  Array.isArray(Case.files) &&
                                  Case.files.length > 0 && (
                                    <div className="space-y-2 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                      {Case.files.map((file: any) => (
                                        <li
                                          key={file.fileName}
                                          className="bg-slate-900 border border-slate-700 rounded-lg p-3 flex items-center justify-between gap-3"
                                        >
                                          <div className="flex items-center gap-3 flex-1 min-w-0">
                                            {renderFileIcon(file)}
                                            <button
                                              onClick={() =>
                                                handlePreview(file, Case.files)
                                              }
                                              className="text-sm font-medium text-slate-300 truncate text-left hover:text-indigo-400 transition-colors"
                                              title={file.fileName}
                                            >
                                              {file.fileName}
                                            </button>
                                          </div>
                                          <div className="flex items-center gap-2 shrink-0">
                                            <Link
                                              target="blank"
                                              title="Open in next tab "
                                              to={`/watch?videoUrl=${encodeURIComponent(resolveDownloadUrl(file))}`}
                                              className="p-1 text-slate-400 hover:text-white rounded-md transition-colors"
                                            >
                                              <VideoIcon size={16} />
                                            </Link>
                                            {/* <button
                                              onClick={() =>
                                                handlePreview(file, Case.files)
                                              }
                                              className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 rounded-md transition-colors"
                                              title="Preview / Open"
                                            >
                                              <EyeIcon size={16} />
                                            </button> */}
                                            <button
                                              onClick={() =>
                                                handleDownload(
                                                  resolveDownloadUrl(file),
                                                  file.fileName,
                                                )
                                              }
                                              className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-md transition-colors"
                                              title="Download"
                                            >
                                              <Download size={16} />
                                            </button>
                                          </div>
                                        </li>
                                      ))}
                                    </div>
                                  )}
                              </div>
                              <div className="pt-4 border-t border-slate-700/50 space-y-4">
                                {activeActionCaseId === Case._id && (
                                  <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700">
                                    <label className="block text-xs font-semibold text-slate-300 mb-2">
                                      Reason for{" "}
                                      {resolutionState[Case._id]?.mode ===
                                      "resolving"
                                        ? "Resolution"
                                        : "Rejection"}
                                    </label>
                                    <textarea
                                      value={
                                        resolutionState[Case._id]?.reason || ""
                                      }
                                      onChange={(e) =>
                                        setResolutionState((prev: any) => ({
                                          ...prev,
                                          [Case._id]: {
                                            ...prev[Case._id],
                                            reason: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Enter your reason here..."
                                      className="w-full h-24 resize-none bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-all custom-scrollbar"
                                    />
                                    <div className="flex justify-end gap-2 mt-2">
                                      <button
                                        onClick={() =>
                                          setActiveActionCaseId(null)
                                        }
                                        className="px-3 py-1.5 text-xs font-semibold text-slate-300 bg-slate-700 hover:bg-slate-600 rounded-md"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={async () => {
                                          await handleUpdateStatus(
                                            Case._id,
                                            resolutionState[Case._id]?.mode ===
                                              "resolving"
                                              ? "Resolved"
                                              : "Rejected",
                                          );
                                        }}
                                        className={`px-3 py-1.5 text-xs font-semibold text-white rounded-md ${resolutionState[Case._id]?.mode === "resolving" ? "bg-emerald-600 hover:bg-emerald-500" : "bg-rose-600 hover:bg-rose-500"}`}
                                      >
                                        Submit
                                      </button>
                                    </div>
                                  </div>
                                )}
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex gap-3">
                                    <button
                                      onClick={() =>
                                        handleAnalyze(
                                          Case.testReportId?.rtoCode || "",
                                          Case.formation_group?.tracks?.[0] ||
                                            Case.formation_group?.group ||
                                            "",
                                          Case.testReportId?.date || "",
                                          Case._id,
                                          Case.applicant_no,
                                          Case.startTime || "",
                                        )
                                      }
                                      className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-colors"
                                    >
                                      <Activity className="w-4 h-4" /> Analyze
                                    </button>
                                    <button
                                      onClick={() => {
                                        const applicantNo = Case.applicant_no;
                                        const testTime = Case.startTime || "";
                                        window.open(
                                          `${window.location.origin}/logger-dev/logs?applicant_no=${applicantNo}&test_time=${testTime}`,
                                          "_blank",
                                        );
                                      }}
                                      className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-cyan-400 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 rounded-lg transition-colors"
                                    >
                                      <FileTerminal className="w-4 h-4" /> Raw
                                      Log
                                    </button>
                                    <button
                                      onClick={() => {
                                        const shareUrl =
                                          `${window.location.origin}${window.location.pathname}` +
                                          `?caseId=${Case._id}` +
                                          `&rtoCode=${Case.testReportId?.rtoCode}` +
                                          `&applicantNo=${Case.applicant_no}` +
                                          `&date=${Case.testReportId?.date}`;
                                        handleCopy(
                                          shareUrl,
                                          "Case link copied to clipboard!",
                                        );
                                      }}
                                      className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-purple-400 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-lg transition-colors"
                                    >
                                      <Share2 className="w-4 h-4" /> Share
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    {/* // update commant and attachments like video file and image file and     other file download option */}
                                    <button
                                      onClick={() =>
                                        isEditing
                                          ? performUpdateCase(
                                              {
                                                ...editingCaseData,
                                                newComment,
                                              },
                                              editingCaseFiles,
                                              {
                                                onSuccess: () => {
                                                  handleCancelEdit();
                                                  fetchMoreCases(
                                                    null,
                                                    resultsTab,
                                                  );
                                                },
                                                onClose: handleCancelEdit,
                                              },
                                            )
                                          : handleEditClick(Case)
                                      }
                                      className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-colors"
                                    >
                                      {isEditing ? (
                                        <Save className="w-4 h-4" />
                                      ) : (
                                        <Edit2Icon className="w-4 h-4" />
                                      )}
                                      {isEditing ? "Save" : "Update"}
                                    </button>
                                    {isEditing && (
                                      <button
                                        onClick={handleCancelEdit}
                                        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-400 bg-slate-700/50 hover:bg-slate-700 border border-slate-600/50 rounded-lg transition-colors"
                                      >
                                        <X className="w-4 h-4" /> Cancel
                                      </button>
                                    )}
                                    {isUploaderOpen &&
                                      editingCaseId === Case._id && (
                                        <VideoUploader
                                          isOpen={isUploaderOpen}
                                          initialVideos={editingCaseFiles}
                                          onClose={() =>
                                            setIsUploaderOpen(false)
                                          }
                                          onSave={(newFiles) => {
                                            setEditingCaseFiles(newFiles);
                                            setIsUploaderOpen(false);
                                          }}
                                          selectedApplicant={undefined}
                                        />
                                      )}
                                    <button
                                      onClick={() => togglePin(Case)}
                                      className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${isPinned ? "bg-yellow-500/20 text-yellow-400 border-yellow-500/20 hover:bg-yellow-500/30" : "bg-slate-700/50 text-slate-300 border-slate-600/50 hover:bg-slate-700"}`}
                                    >
                                      <Pin
                                        className={`w-4 h-4 transition-transform ${isPinned ? "rotate-45" : ""}`}
                                      />
                                      {isPinned ? "Unpin" : "Pin"}
                                    </button>
                                    {(!Case.action ||
                                      Case.action.status === "Pending") && (
                                      <>
                                        <button
                                          onClick={() => {
                                            setActiveActionCaseId(Case._id);
                                            setResolutionState((prev: any) => ({
                                              ...prev,
                                              [Case._id]: {
                                                reason: "",
                                                mode: "resolving",
                                              },
                                            }));
                                          }}
                                          className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg transition-colors"
                                        >
                                          <CheckCircle className="w-4 h-4" />{" "}
                                          Resolve
                                        </button>
                                        <button
                                          onClick={() => {
                                            setActiveActionCaseId(Case._id);
                                            setResolutionState((prev: any) => ({
                                              ...prev,
                                              [Case._id]: {
                                                reason: "",
                                                mode: "rejecting",
                                              },
                                            }));
                                          }}
                                          className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg transition-colors"
                                        >
                                          <XCircle className="w-4 h-4" /> Reject
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div
                    ref={sentinelRef}
                    className="h-10 flex justify-center items-center"
                  >
                    {isFetchingMore && (
                      <div className="flex items-center gap-2 text-slate-400 text-xs">
                        <Spin size="small" /> Loading more...
                      </div>
                    )}
                    {!isFetchingMore &&
                      !pagination?.hasNextPage &&
                      reports.length > 0 && (
                        <span className="text-slate-600 text-xs">
                          — End of results —
                        </span>
                      )}
                  </div>
                </div>
              ) : null,
          };
        })}
      />
    </div>
  );
};

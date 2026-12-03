import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  fetchRawTestLogs,
  API_BASE_URL,
  downloadFile,
} from "../../../services/analyser-service";
import toast, { Toaster } from "react-hot-toast";
import { Drawer } from "antd";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { Doughnut } from "react-chartjs-2";

ChartJS.register(ArcElement, Tooltip, Legend);

interface TestLog {
  _id: string;
  rawLogs: string;
}

const RawLogsViewer: React.FC = () => {
  const [searchParams] = useSearchParams();
  const applicantNo = searchParams.get("applicant_no");
  const startTime = searchParams.get("test_time");
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentMatch, setCurrentMatch] = useState(0);
  const [filterMode, setFilterMode] = useState(false);
  const [selectedFilters, setSelectedFilters] = useState<string[]>([]);
  const [isCaseSensitive, setIsCaseSensitive] = useState(false);
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const [filterSearchTerm, setFilterSearchTerm] = useState("");
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const [originalLogUrl, setOriginalLogUrl] = useState<string | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [testDate, setTestDate] = useState("");
  const [testTime, setTestTime] = useState("");
  const [selectionPopup, setSelectionPopup] = useState<{
    visible: boolean;
    text: string;
    x: number;
    y: number;
  }>({ visible: false, text: "", x: 0, y: 0 });
  const [isCpuDrawerVisible, setIsCpuDrawerVisible] = useState(false);
  const [telemetryData, setTelemetryData] = useState<{
    cpu: number;
    mem: number;
    gpu: number;
    memProc: number;
    memAvail: number;
    gpuMemUsed: number;
    gpuMemTotal: number;
  }>({
    cpu: 0,
    mem: 0,
    gpu: 0,
    memProc: 0,
    memAvail: 0,
    gpuMemUsed: 0,
    gpuMemTotal: 0,
  });

  const persistApplicantInfo = (info: {
    name?: string;
    testDate?: string;
    startTime?: string;
  }) => {
    try {
      const existing = localStorage.getItem("adts_plotter_session");
      const session = existing ? JSON.parse(existing) : {};
      const updated = {
        ...session,
        applicantInfo: {
          ...(session?.applicantInfo || {}),
          ...info,
        },
      };
      localStorage.setItem("adts_plotter_session", JSON.stringify(updated));
    } catch (e) {
      console.error("Failed to persist applicant info to local storage", e);
    }
  };

  const filterListSample = useMemo(() => {
    const predefinedOrder = ["INFO", "WARNING", "ERROR","EXCEPTION", "DEBUG"];
    const tags = new Set<string>(predefinedOrder);
    logs.forEach((line) => {
      // Match log levels and optionally the bracketed tags that follow.
      const match = line.match(
        /((INFO)|(ERROR)|(WARNING)|(?:DEBUG))(?:\s+-\s+((?:\[[a-zA-Z_ -]+\])+))?/,
      );

      if (match) {
        // Add the log level itself (e.g., INFO, ERROR) to the filter list
        if (match[1]) {
          tags.add(match[1]);
        }

        // If bracketed tags are present, extract and add them too
        if (match[5]) {
          const tagsStr = match[5];
          const tagMatches = tagsStr.match(/\[([a-zA-Z_ -]+)\]/g);
          if (tagMatches) {
            tagMatches.forEach((m) => {
              const tag = m.slice(1, -1).trim();
              if (tag && tag.length < 40) {
                tags.add(tag);
              }
            });
          }
        }
      }
    });

    const otherTags = Array.from(tags).filter(tag => !predefinedOrder.includes(tag));
    const sortedOtherTags = otherTags.sort();
    return [...predefinedOrder, ...sortedOtherTags];
  }, [logs]);

  useEffect(() => {
    if (logs.length > 0) {
      const telemetryRegex =
        /\[TELEMETRY\].*?CPU\s*\[.*?\]\s*([\d.]+)%\s*.*?MEM\s*\[.*?\]\s*([\d.]+)%\s*proc=([\d.]+)\s*MB\s*avail=([\d.]+)\s*MB\s*.*?GPU\s*\[.*?\]\s*([\d.]+)%\s*([\d.]+)\/([\d.]+)\s*MB/;

      let latestTelemetry = null;

      for (let i = logs.length - 1; i >= 0; i--) {
        const match = logs[i].match(telemetryRegex);
        if (match) {
          latestTelemetry = {
            cpu: parseFloat(match[1]),
            mem: parseFloat(match[2]),
            memProc: parseFloat(match[3]),
            memAvail: parseFloat(match[4]),
            gpu: parseFloat(match[5]),
            gpuMemUsed: parseFloat(match[6]),
            gpuMemTotal: parseFloat(match[7]),
          };
          break;
        }
      }

      if (latestTelemetry) {
        setTelemetryData(latestTelemetry);
      }
    }
  }, [logs]);
  useEffect(() => {
    if (!applicantNo) {
      setError("Applicant number is missing from the URL.");
      setLoading(false);
      return;
    }

    const fetchLogs = async () => {
      setLoading(true);
      try {
        const response = await fetchRawTestLogs(applicantNo, startTime || "");
        const data = response.data;
        if (data.success && data.tests) {
          const allRawLogs = data.tests
            .map((test: TestLog) => test.rawLogs)
            .join("\n");

          if (data.tests.length > 0 && data.tests[0].downloadUrl) {
            setOriginalLogUrl(data.tests[0].downloadUrl);
          }

          const lines = allRawLogs.split(/\r?\n/);

          // Group multi-line logs and sort chronologically globally
          const parsedLogs: { time: string; lines: string[] }[] = [];
          let currentLogBlock: { time: string; lines: string[] } | null = null;

          lines.forEach((line: string) => {
            const match = line.match(
              /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:,\d{3})?/,
            );
            if (match) {
              if (currentLogBlock) parsedLogs.push(currentLogBlock);
              currentLogBlock = { time: match[0], lines: [line] };
            } else {
              if (currentLogBlock) {
                currentLogBlock.lines.push(line);
              } else {
                if (line.trim() !== "") {
                  currentLogBlock = { time: "", lines: [line] };
                }
              }
            }
          });
          if (currentLogBlock) parsedLogs.push(currentLogBlock);

          parsedLogs.sort((a, b) => {
            if (!a.time && !b.time) return 0;
            if (!a.time) return -1;
            if (!b.time) return 1;
            return a.time.localeCompare(b.time);
          });

          const sortedLines = parsedLogs.map((block) =>
            block.lines.join("\n").trimEnd(),
          );
          setLogs(sortedLines);

          const returnData = data.applicant ||
            (data.data && Array.isArray(data.data) ? data.data[0]?.applicant : undefined);
          if (returnData) {
            const { name, testDate, startTime } = returnData;
            if (name) setApplicantName(name);
            if (testDate) setTestDate(testDate);
            if (startTime) setTestTime(startTime);
            persistApplicantInfo({ name, testDate, startTime });
          } else if (data.tests?.[0]?.startTime) {
            setTestTime(data.tests[0].startTime);
            persistApplicantInfo({ startTime: data.tests[0].startTime });
          }
        } else {
          throw new Error(
            data.message || "Failed to parse logs from response.",
          );
        }
      } catch (e: any) {
        setError(
          e.response?.data?.message || e.response?.statusText || e.message,
        );
      } finally {
        setLoading(false);
      }
    };

    fetchLogs();
  }, [applicantNo, startTime]);

  useEffect(() => {
    try {
      const sessionData = localStorage.getItem("adts_plotter_session");
      if (sessionData) {
        const parsed = JSON.parse(sessionData);
        // console.log("Retrieved Session Data from Local Storage:", parsed);
        if (parsed.applicantInfo) {
          // console.log("Retrieved Applicant Info from Local Storage:", parsed.applicantInfo);
          setApplicantName(parsed.applicantInfo.name);
          setTestDate(parsed.applicantInfo.testDate);
          setTestTime(parsed.applicantInfo.startTime);
        }
      }
    } catch (e) {
      console.error("Failed to read applicant name from local storage", e);
    }
  }, []);

  // Handle click outside for filter dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        filterDropdownRef.current &&
        !filterDropdownRef.current.contains(event.target as Node) &&
        // Also check if we are clicking the button that opens it
        !(event.target instanceof Element && 
          event.target.closest(`button`)?.contains(filterDropdownRef.current.previousSibling as Node))
      ) {
        setIsFilterDropdownOpen(false);
      }
    };
    if (isFilterDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFilterDropdownOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (isDownloadMenuOpen && !(target && target.closest(".download-menu-container"))) {
        setIsDownloadMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isDownloadMenuOpen]);

  // Automatically disable filter mode if search and filters are cleared
  useEffect(() => {
    if (searchTerm.trim() === "" && selectedFilters.length === 0) {
      setFilterMode(false);
    }
  }, [searchTerm, selectedFilters]);

  useEffect(() => {
    const handleSelection = () => {
      const selection = window.getSelection();
      if (
        selection &&
        selection.rangeCount > 0 &&
        logContainerRef.current
      ) {
        const range = selection.getRangeAt(0);
        const text = selection.toString().trim();

        if (text && logContainerRef.current.contains(range.commonAncestorContainer)) {
          const rect = range.getBoundingClientRect();
          setSelectionPopup({
            visible: true,
            text,
            x: rect.left + rect.width / 2,
            y: rect.top + window.scrollY - 10,
          });
        } else {
          setSelectionPopup((p) => (p.visible ? { ...p, visible: false } : p));
        }
      } else {
        setSelectionPopup((p) => (p.visible ? { ...p, visible: false } : p));
      }
    };

    document.addEventListener("selectionchange", handleSelection);
    return () => document.removeEventListener("selectionchange", handleSelection);
  }, []);

  // Escape special characters in regex
  const escapeRegExp = (string: string) => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  };

  // Get all active individual search terms for highlighting
  const activeTerms = useMemo(() => {
    const terms = new Set<string>();
    searchTerm.split(/[|+]/).forEach((t) => {
      const trimmed = t.trim();
      if (trimmed) terms.add(trimmed);
    });
    selectedFilters.forEach((f) => {
      const trimmed = f.trim();
      if (trimmed) terms.add(trimmed);
    });
    return Array.from(terms);
  }, [searchTerm, selectedFilters]);

  // Parse logic groups: OR groups of AND terms (e.g. ERROR | WARNING + VLM -> [["ERROR"], ["WARNING", "VLM"]])
  const logicGroups = useMemo(() => {
    const groups = searchTerm
      .split("|")
      .map((g) =>
        g
          .split("+")
          .map((t) => t.trim())
          .filter(Boolean),
      )
      .filter((g) => g.length > 0);
    selectedFilters.forEach((f) => {
      if (f.trim()) groups.push([f.trim()]);
    });
    return groups;
  }, [searchTerm, selectedFilters]);

  // Calculate total matches and starting index for each line for accurate navigation
  const { totalMatches, lineStartMatchIndex, validMatchLines } = useMemo(() => {
    if (logicGroups.length === 0 || activeTerms.length === 0)
      return {
        totalMatches: 0,
        lineStartMatchIndex: [],
        validMatchLines: new Set<number>(),
      };

    const startIndices = new Array(logs.length).fill(0);
    const validSet = new Set<number>();
    let total = 0;

    const sortedTerms = [...activeTerms].sort((a, b) => b.length - a.length);
    const pattern = sortedTerms.map(escapeRegExp).join("|");
    const flags = isCaseSensitive ? "g" : "gi";
    const regex = new RegExp(`(${pattern})`, flags);

    logs.forEach((line, i) => {
      startIndices[i] = total;

      const isLogicMatch = logicGroups.some((group) =>
        group.every((term) =>
          isCaseSensitive
            ? line.includes(term)
            : line.toLowerCase().includes(term.toLowerCase()),
        ),
      );

      if (isLogicMatch) {
        validSet.add(i);
        const matches = line.match(regex);
        if (matches) {
          total += matches.length;
        }
      }
    });

    return {
      totalMatches: total,
      lineStartMatchIndex: startIndices,
      validMatchLines: validSet,
    };
  }, [logs, activeTerms, logicGroups, isCaseSensitive]);

  const handleDownload = async (content: string, fileName: string) => {
    const toastId = toast.loading(`Downloading ${fileName}...`);
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob); // This is a local blob URL
    const result = await downloadFile(url, fileName);
    URL.revokeObjectURL(url); // Clean up the blob URL
    if (result.success) {
      toast.success("Download started!", { id: toastId });
    } else {
      toast.error("Download failed.", { id: toastId });
    }
  };

  const handleOriginalDownload = async () => {
    if (originalLogUrl) {
      const toastId = toast.loading("Downloading original log...");
      let fullUrl = originalLogUrl;

      // Check if originalLogUrl is already an absolute URL
      if (!originalLogUrl.startsWith("http://") && !originalLogUrl.startsWith("https://")) {
        const url = new URL(API_BASE_URL);
        url.pathname = originalLogUrl;
        fullUrl = url.href;
      }
      const fileName = originalLogUrl.split("/").pop() || `original_log_${applicantNo}.log`;
      const result = await downloadFile(fullUrl, fileName);
      if (result.success) toast.success("Download started!", { id: toastId });
      else toast.error("Download failed.", { id: toastId });
    }
  };

  // Auto-scroll to active match
  useEffect(() => {
    if (totalMatches > 0) {   
      const element = document.getElementById("active-match");
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [currentMatch, totalMatches, logs]);

  const highlightText = (
    text: string,
    terms: string[],
    startGlobalIndex: number,
    caseSensitive: boolean,
  ) => {
    if (terms.length === 0) {
      return <span>{text}</span>;
    }
    const sortedTerms = [...terms].sort((a, b) => b.length - a.length);
    const pattern = sortedTerms.map(escapeRegExp).join("|");
    const flags = caseSensitive ? "g" : "gi";
    const regex = new RegExp(`(${pattern})`, flags);
    const parts = text.split(regex);
    let matchCount = 0;

    return (
      <span>
        {parts.map((part, i) => {
          const isMatch = sortedTerms.some((term) =>
            caseSensitive
              ? part === term
              : part.toLowerCase() === term.toLowerCase(),
          );
          if (isMatch) {
            const matchIndex = startGlobalIndex + matchCount;
            const isActive = matchIndex === currentMatch;
            matchCount++;
            return (
              <mark
                key={i}
                id={isActive ? "active-match" : undefined}
                className={`${isActive ? "bg-orange-500 text-white shadow-[0_0_8px_rgba(249,115,22,0.8)]" : "bg-yellow-400 text-black"} px-1 py-0.5 rounded-sm transition-all`}
              >
                {part}
              </mark>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </span>
    );
  };

const renderLogs = () => {
  if (logs.length === 0) {
    return <p className="text-slate-500">No log entries found.</p>;
  }

  const blocks: number[][] = [];
  let currentBlock: number[] = [];

  for (let i = 0; i < logs.length; i++) {
    const isLogicMatch = validMatchLines.has(i);

    let isVisible = true;
    if (filterMode && logicGroups.length > 0) {
      isVisible = isLogicMatch;
    }

    if (!isVisible) {
      if (currentBlock.length > 0) {
        blocks.push(currentBlock);
        currentBlock = [];
      }
      continue;
    }

    currentBlock.push(i);
  }

  if (currentBlock.length > 0) {
    blocks.push(currentBlock);
  }

  if (filterMode && logicGroups.length > 0 && blocks.length === 0) {
    return (
      <p className="text-slate-500">
        No matching log entries found for this filter.
      </p>
    );
  }

  return blocks.map((block, blockIndex) => (
    <div
      key={`block-${blockIndex}`}
      className={
        filterMode && logicGroups.length > 0
          ? "bg-gray-800 border border-indigo-500/20 rounded-xl p-4 mb-6 shadow-lg relative custom-scrollbar"
          : ""
      }
    >
      {filterMode && logicGroups.length > 0 && (
        <div className="absolute top-0 left-0 w-1 h-full bg-indigo-500/40 rounded-l-xl"></div>
      )}

      {block.map((i) => {
        const line = logs[i];
        const isLogicMatch = validMatchLines.has(i);

        return (
          <div
            key={i}
            className="flex gap-4 hover:bg-slate-800/50 px-2 py-1 -mx-2 rounded transition-colors w-full"
          >
            <span className="text-slate-600 select-none text-right w-10 shrink-0">
              {i + 1}
            </span>

            <span className="flex-1 whitespace-pre-wrap break-all overflow-hidden">
              {isLogicMatch && activeTerms.length > 0 ? (
                highlightText(
                  line,
                  activeTerms,
                  lineStartMatchIndex[i],
                  isCaseSensitive
                )
              ) : (
                <span>{line}</span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  ));
};

  return (
    <div
      className={`text-white h-screen w-screen overflow-hidden font-sans flex flex-col transition-colors duration-500 ${filterMode ? "bg-[#0b1121]" : "bg-slate-900"}`}
    >
      {filterMode && (
        <div className="absolute inset-0 bg-indigo-500/5 pointer-events-none z-0" />
      )}
      <Toaster position="bottom-right" toastOptions={{ duration: 1000 }} />

      <header
        className={`sticky top-0 z-20 border-b p-4 flex items-center justify-between gap-4 backdrop-blur-xl transition-all duration-300 ${filterMode ? "bg-indigo-950/60 border-indigo-500/30 shadow-[0_4px_30px_rgba(79,70,229,0.15)]" : "bg-slate-800/95 border-slate-700 shadow-sm"}`}
      >
        <h1 className="text-xl font-bold">Raw Log Viewer</h1>
        <div className="flex-1 max-w-5xl mx-auto flex justify-between  items-center gap-4">
          <div className="flex flex-wrap items-center w-full bg-slate-900 border border-slate-600 rounded-md px-2 py-1 focus-within:border-indigo-500 transition-colors">
            <svg
              className="w-4 h-4 text-slate-400 ml-1 mr-2 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            {selectedFilters.map((tag) => (
              <span
                key={tag}
                className="flex items-center gap-1 bg-indigo-500/20 border border-indigo-500/30 text-xs px-2 py-0.5 rounded text-indigo-200 mr-1.5 my-0.5"
              >
                {tag}
                <button
                  onClick={() => {
                    setSelectedFilters((prev) => prev.filter((t) => t !== tag));
                    setCurrentMatch(0);
                  }}
                  className="hover:text-indigo-400 transition-colors focus:outline-none"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </span>
            ))}
            <input
              type="text"
              placeholder="Find... (use | for OR, + for AND)"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentMatch(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (e.shiftKey) {
                    setCurrentMatch((prev) =>
                      prev > 0 ? prev - 1 : Math.max(0, totalMatches - 1),
                    );
                  } else {
                    setCurrentMatch((prev) =>
                      totalMatches > 0 ? (prev + 1) % totalMatches : 0,
                    );
                  }
                }
              }}
              className="flex-1 min-w-[220px] bg-transparent text-sm outline-none text-white placeholder-slate-500 py-0.5"
            />
            <button
              onClick={() => {
                setIsCaseSensitive(!isCaseSensitive);
                setCurrentMatch(0);
              }}
              className={`ml-1 mr-2 px-1.5 py-0.5 rounded text-[10px] font-bold font-mono transition-colors border ${
                isCaseSensitive
                  ? "bg-indigo-500 text-white border-indigo-400"
                  : "bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-600"
              }`}
              title="Toggle Case Sensitivity"
            >
              Aa
            </button>
            {totalMatches > 0 && (
              <span className="text-xs text-slate-400 select-none whitespace-nowrap mr-3">
                {currentMatch + 1} of {totalMatches}
              </span>
            )}
            {totalMatches === 0 && logicGroups.length > 0 && (
              <span className="text-xs text-red-400 select-none whitespace-nowrap mr-3">
                No matches
              </span>
            )}
            <div className="flex items-center gap-1 border-l border-slate-600 pl-2 shrink-0">
              <button
                onClick={() =>
                  setCurrentMatch((prev) =>
                    prev > 0 ? prev - 1 : Math.max(0, totalMatches - 1),
                  )
                }
                disabled={totalMatches === 0}
                className="p-1 text-slate-400 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-800 rounded transition-colors"
                title="Previous match (Shift+Enter)"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="18 15 12 9 6 15"></polyline>
                </svg>
              </button>
              <button
                onClick={() =>
                  setCurrentMatch((prev) =>
                    totalMatches > 0 ? (prev + 1) % totalMatches : 0,
                  )
                }
                disabled={totalMatches === 0}
                className="p-1 text-slate-400 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-800 rounded transition-colors"
                title="Next match (Enter)"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </button>
            </div>
          </div>
          <button
            onClick={() => setFilterMode(!filterMode)}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-bold transition-all duration-300 border ${
              filterMode
                ? "bg-indigo-600 border-indigo-400 text-white shadow-[0_0_15px_rgba(79,70,229,0.4)] ring-1 ring-indigo-400/50"
                : "bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700 hover:text-white hover:border-slate-500"
            }`}
            title="Filter matching lines"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={filterMode ? "text-indigo-100" : ""}
            >
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
            </svg>
            {filterMode ? "Filtered" : "Filter"}
          </button>

          <div className="relative shrink-0" ref={filterDropdownRef}>
            <button
              onClick={() => {
                setIsFilterDropdownOpen(!isFilterDropdownOpen);
                setFilterSearchTerm(""); // Reset search on open/close
              }}
              className="flex items-center gap-2 text-xs font-semibold text-slate-200 bg-slate-800 border border-slate-600 rounded-md pl-3 pr-3 py-1.5 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 cursor-pointer hover:bg-slate-700 transition-colors"
            >
              Quick Filters{" "}
              {selectedFilters.length > 0 && `(${selectedFilters.length})`}
              <svg
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isFilterDropdownOpen ? "rotate-180" : ""}`}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
            {isFilterDropdownOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-slate-800 border border-slate-600 rounded-md shadow-xl z-50 overflow-hidden">
                <div className="p-2 border-b border-slate-700">
                  <input
                    type="text"
                    placeholder="Search filters..."
                    value={filterSearchTerm}
                    onChange={(e) => setFilterSearchTerm(e.target.value)}
                    autoFocus
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="max-h-52 overflow-y-auto py-1 custom-scrollbar">
                  {filterListSample
                    .filter((tag) =>
                      tag.toLowerCase().includes(filterSearchTerm.toLowerCase())
                    )
                    .map((tag) => (
                      <label
                        key={tag}
                        className="flex items-center px-4 py-2 hover:bg-slate-700 cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={selectedFilters.includes(tag)}
                          onChange={() => {
                            setSelectedFilters((prev) =>
                              prev.includes(tag)
                                ? prev.filter((t) => t !== tag)
                                : [...prev, tag],
                            );
                            setCurrentMatch(0);
                            if (!filterMode) setFilterMode(true);
                          }}
                          className="mr-3 w-4 h-4 rounded border-slate-500 text-indigo-500 focus:ring-indigo-500 bg-slate-900 cursor-pointer"
                        />
                        <span className="text-xs font-medium text-slate-200">
                          {tag}
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="text-sm text-slate-400 flex items-center gap-3">
          <div className="flex flex-col gap-1 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400">Applicant:</span>
              <span className="font-bold text-slate-200 truncate max-w-[20rem] min-w-0">
                {applicantName ? `${applicantName} (${applicantNo})` : applicantNo}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400">Test Time:</span>
              <span className="font-bold text-slate-200">
                {testDate || testTime
                  ? `${testDate || ""}${testDate && testTime ? " " : ""}${testTime ? `(${testTime})` : ""}`
                  : "-"}
              </span>
            </div>
          </div>
          <button
            onClick={() => setIsCpuDrawerVisible(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="4" y="4" width="16" height="16" rx="2" ry="2"></rect>
              <rect x="9" y="9" width="6" height="6"></rect>
            </svg>
            CPU: {telemetryData.cpu.toFixed(1)}%
          </button>

            <button
            onClick={() => {
              navigator.clipboard
                .writeText(logs.join("\n"))
                .then(() => toast.success("Logs copied to clipboard!"))
                .catch(() => toast.error("Failed to copy logs"));
            }}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-600 transition-colors"
            title="Copy Logs"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
          </button>
          
          <div className="relative download-menu-container">
            <button
            title="Download"
              className="p-2 rounded-md hover:bg-slate-700 transition-colors"
              onClick={() => setIsDownloadMenuOpen(!isDownloadMenuOpen)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
            </button>
            {isDownloadMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-slate-800 border border-slate-700 rounded-md shadow-lg z-10">
                <button
                  onClick={() => {
                    handleDownload(logs.join('\n'), `logs_${applicantNo}.log`);
                    setIsDownloadMenuOpen(false);
                  }}
                  className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
                >
                  Download Current View
                </button>
                {originalLogUrl && (
                  <button onClick={() => { handleOriginalDownload(); setIsDownloadMenuOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors">Download Original File</button>
                )}
              </div>
            )}
          </div>

        
          {/* <button
            onClick={() => {
              const blob = new Blob([logs.join("\n")], { type: "text/plain" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `logs_${applicantNo}.txt`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
            }}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-600 transition-colors"
            title="Download Logs"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            Download
          </button> */}
        </div>
        {/* {filterMode && (
              <div className="absolute top-0 right-5 px-4 py-1 bg-indigo-500/20 text-indigo-300 text-[10px] uppercase tracking-widest font-bold rounded-b-lg border-x border-b border-indigo-500/20 shadow-sm flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse"></span>
                Filter Mode Active
              </div>
            )} */}
      </header>

      <main ref={logContainerRef} className="flex-1 min-h-0 overflow-hidden p-4 md:p-2 z-10 relative flex flex-col">
        {loading && (
          <div className="flex items-center justify-center h-full flex-1">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-sm font-medium text-slate-400 animate-pulse tracking-widest uppercase">
                Parsing Logs...
              </p>
            </div>
          </div>
        )}
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-4 rounded-xl shadow-lg max-w-2xl mx-auto mt-10 flex items-start gap-3">
            <svg
              className="w-5 h-5 shrink-0 mt-0.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <div>
              <p className="font-bold text-sm uppercase tracking-wider mb-1">
                Failed to load logs
              </p>
              <p>{error}</p>
            </div>
          </div>
        )}
        {!loading && !error && (
          <pre
            className={`flex-1 min-h-0 relative p-4 rounded font-mono text-[13px] leading-relaxed border transition-all duration-500 overflow-auto custom-scrollbar pb-4 ${
              filterMode
                ? "bg-slate-950/80 border-indigo-500/30 shadow-[0_0_40px_rgba(79,70,229,0.08)] backdrop-blur-sm"
                : "bg-slate-950 border-slate-800 shadow-xl"
            }`}
          >
            {renderLogs()}
          </pre>
        )}
      </main>
      {selectionPopup.visible && (
        <div
          className="fixed z-50 bg-slate-700 border border-slate-600 rounded-lg shadow-2xl p-1 flex gap-1"
          style={{
            top: selectionPopup.y,
            left: selectionPopup.x,
            transform: "translate(-50%, -100%)",
          }}
        >
          <button
            onClick={() => {
              setSearchTerm(selectionPopup.text);
              setSelectionPopup({ ...selectionPopup, visible: false });
            
            }}
            className="px-3 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-md transition-colors"
          >
            Search
          </button>
          <button
            onClick={() => {
              if (!selectedFilters.includes(selectionPopup.text)) {
                setSelectedFilters([...selectedFilters, selectionPopup.text]);
              }
              setFilterMode(!filterMode);
              setSelectionPopup({ ...selectionPopup, visible: false });
              
            }}
            className="px-3 py-1 text-xs font-semibold text-slate-200 bg-slate-600 hover:bg-slate-500 rounded-md transition-colors"
          >
            Quick Filter
          </button>
        </div>
      )}
      <Drawer
        title={<span className="text-white">System Telemetry</span>}
        placement="right"
        onClose={() => setIsCpuDrawerVisible(false)}
        open={isCpuDrawerVisible}
        width={400}
        styles={{
          body: { backgroundColor: "#0f172a", padding: 0 },
          header: {
            backgroundColor: "#1e293b",
            borderBottom: "1px solid #334155",
          },
          close: { color: "#94a3b8" },
        }}
      >
        <div className="p-6 text-white">
          <div className="relative flex justify-center items-center h-64">
            <Doughnut
              data={{
                labels: ["CPU Usage", "Idle"],
                datasets: [
                  {
                    label: "CPU Usage",
                    data: [telemetryData.cpu, 100 - telemetryData.cpu],
                    backgroundColor: [
                      "rgba(79, 70, 229, 0.8)",
                      "rgba(55, 65, 81, 0.5)",
                    ],
                    borderColor: [
                      "rgba(79, 70, 229, 1)",
                      "rgba(55, 65, 81, 1)",
                    ],
                    borderWidth: 1,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                cutout: "70%",
                plugins: {
                  legend: {
                    display: false,
                  },
                  tooltip: {
                    enabled: false,
                  },
                },
              }}
            />
            <div className="absolute text-center">
              <p className="text-5xl font-bold">
                {telemetryData.cpu.toFixed(1)}%
              </p>
              <p className="text-slate-400">CPU Usage</p>
            </div>
          </div>

          <div className="mt-8 space-y-4">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-slate-400">Memory</span>
                <span className="font-mono">{telemetryData.mem.toFixed(1)}%</span>
              </div>
              <div className="w-full bg-slate-700 rounded-full h-2.5">
                <div className="bg-green-500 h-2.5 rounded-full" style={{ width: `${telemetryData.mem}%` }}></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-slate-400">GPU</span>
                <span className="font-mono">{telemetryData.gpu.toFixed(1)}%</span>
              </div>
              <div className="w-full bg-slate-700 rounded-full h-2.5">
                <div className="bg-purple-500 h-2.5 rounded-full" style={{ width: `${telemetryData.gpu}%` }}></div>
              </div>
            </div>
          </div>
        </div>
      </Drawer>
    </div>
  );
};

export default RawLogsViewer;

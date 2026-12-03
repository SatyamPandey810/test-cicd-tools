import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  type JSX,
} from "react";
import {
  parseData,
  parseSegments,
  computeStats,
  type DataPoint,
  type LineSegment,
  type Pan,
  type ManualPoint,
  type ManualLine,
} from "../services/Cordicate-service";
import { CanvasSection } from "../components/CanvasSection";
import { BottomPanel } from "../components/BottomPanel";
// import { LiveLogTab } from "../../../components/tabs/LiveLogTab";
import { ControlsBar } from "../components/ControlsBar";
import { Drawer } from "antd";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { Doughnut } from "react-chartjs-2";
import toast from "react-hot-toast";
import {
  // uploadLogFile,
  fetchLogsData,
  fetchApplicantDetails as fetchApplicantDetailsApi,
  uploadLogFileOnly,
  fetchRawTestLogs,
  API_BASE_URL,
  fetchFilterLogs,
} from "../../../services/analyser-service";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

ChartJS.register(ArcElement, Tooltip, Legend);

interface ApplicantData {
  applicant_number: string;
  camSource: string[];
  name: string;
  trackName?: string;
  testDate: string;
  startTime?: string;
  selfLine?: string | null;
  cleaned_track_line?: string | null;
  isFinalTest?: boolean;
  testTime?: string;
}

export default function CoordinatePlotter(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFileInfo, setUploadedFileInfo] = useState<{
    name: string;
    size: string;
  } | null>(null);

  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [dataPoints, setDataPoints] = useState<DataPoint[]>([]);
  const [lineSegments, setLineSegments] = useState<LineSegment[]>([]);
  const [manualPoints, setManualPoints] = useState<ManualPoint[]>([]);
  const [manualLines, setManualLines] = useState<ManualLine[]>([]);
  const [history, setHistory] = useState<
    { points: ManualPoint[]; lines: ManualLine[] }[]
  >([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const addHistory = (points: ManualPoint[], lines: ManualLine[]) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push({ points, lines });
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [activeIdx, _setActiveIdx] = useState(-1);
  const [prevActiveIdx, setPrevActiveIdx] = useState(-1);
  const [lastClicked, setLastClicked] = useState(-1);

  const setActiveIdx = (newIdx: number) => {
    _setActiveIdx((oldIdx) => {
      setPrevActiveIdx(oldIdx);
      if (
        newIdx >= 0 &&
        oldIdx >= 0 &&
        dataPoints[newIdx] &&
        dataPoints[oldIdx]
      ) {
        const t1 = dataPoints[oldIdx].timestamp;
        const t2 = dataPoints[newIdx].timestamp;
        localStorage.setItem(
          "adts_log_timestamp_range",
          JSON.stringify({ t1, t2 }),
        );
      }
      return newIdx;
    });
  };

  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 });

  const [confMin, setConfMin] = useState(0);
  const [confMax, setConfMax] = useState(1);
  const [confAbsMin, setConfAbsMin] = useState(0);
  const [confAbsMax, setConfAbsMax] = useState(1);

  const [areaMin, setAreaMin] = useState(0);
  const [areaMax, setAreaMax] = useState(0);
  const [areaAbsMin, setAreaAbsMin] = useState(0);
  const [areaAbsMax, setAreaAbsMax] = useState(0);

  const [bboxSizeMin, setBBoxSizeMin] = useState(0);
  const [bboxSizeMax, setBBoxSizeMax] = useState(0);
  const [bboxSizeAbsMin, setBBoxSizeAbsMin] = useState(0);
  const [bboxSizeAbsMax, setBBoxSizeAbsMax] = useState(0);

  const [showBboxes, setShowBboxes] = useState(false);
  const [showLines, setShowLines] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [showSegments, setShowSegments] = useState(true);
  const [showOnlyRejected, setShowOnlyRejected] = useState(false);

  const [lastActiveFilter, setLastActiveFilter] = useState<
    "conf" | "area" | "size" | "none"
  >("none");

  const [activeTab, setActiveTab] = useState<
    "segments" | "data" | "grid" | "add" | "live"
  >("segments");
  const [segInput, setSegInput] = useState("");
  const [dataInput, setDataInput] = useState("");
  const [appNo, setAppNo] = useState("");
  const [startTime, setStartTime] = useState("");
  // console.log("start time",startTime)
  const [, setTestDate] = useState("");
  const [cameraIp, setCameraIp] = useState("");
  const [applicants, setApplicants] = useState<ApplicantData[]>([]);
  const [applicantInfo, setApplicantInfo] = useState<{
    applNo: string;
    name: string;
    category: string;
    testDate: string;
    startTime: string;
  } | null>(null);
  const [fullLogData, setFullLogData] = useState<any>(null);
  const [showUserDetails, setShowUserDetails] = useState(false);
  const userDetailsRef = useRef<HTMLDivElement>(null);

  const [isAppDropdownOpen, setIsAppDropdownOpen] = useState(false);
  const [appSearchTerm, setAppSearchTerm] = useState("");
  const appDropdownRef = useRef<HTMLDivElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const resetCanvasLastPointRef = useRef<(() => void) | null>(null);
  const [isRestored, setIsRestored] = useState(false);
  const [rawLogLines, setRawLogLines] = useState<string[]>([]);
  const [isCpuDrawerVisible, setIsCpuDrawerVisible] = useState(false);
  const [telemetryData, setTelemetryData] = useState({
    cpu: 0,
    mem: 0,
    gpu: 0,
    memProc: 0,
    memAvail: 0,
    gpuMemUsed: 0,
    gpuMemTotal: 0,
  });
  const [canvasSize, setCanvasSize] = useState(100);

  const heights = {
    0: "h-[0px]",
    25: "h-[125px]",
    50: "h-[250px]",
    75: "h-[375px]",
    100: "h-[500px]",
  };
  const setManualPointsWithHistory = (points: ManualPoint[]) => {
    setManualPoints(points);
    addHistory(points, manualLines);
  };

  const setManualLinesWithHistory = (lines: ManualLine[]) => {
    setManualLines(lines);
    addHistory(manualPoints, lines);
  };

  useEffect(() => {
    if (rawLogLines.length > 0) {
      const telemetryRegex =
        /\[TELEMETRY\].*?CPU\s*\[.*?\]\s*([\d.]+)%\s*.*?MEM\s*\[.*?\]\s*([\d.]+)%\s*proc=([\d.]+)\s*MB\s*avail=([\d.]+)\s*MB\s*.*?GPU\s*\[.*?\]\s*([\d.]+)%\s*([\d.]+)\/([\d.]+)\s*MB/;

      let latestTelemetry = null;

      for (let i = rawLogLines.length - 1; i >= 0; i--) {
        const match = rawLogLines[i].match(telemetryRegex);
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
  }, [rawLogLines]);

  const resolveUrl = (url: string) => {
    if (!url) return "";

    // Already a full URL (Azure Blob, S3, CDN, etc.)
    if (/^https?:\/\//i.test(url)) {
      return url;
    }

    // Relative URL like /upload/... or upload/...
    const origin = new URL(API_BASE_URL).origin;
    return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
  };
  const processAndSetBgImage = (img: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1020;
    canvas.height = 500;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      toast.error("Failed to create canvas context for image processing.");
      return;
    }
    const scale = Math.max(
      canvas.width / img.width,
      canvas.height / img.height,
    );
    const x = (canvas.width - img.width * scale) / 2;
    const y = (canvas.height - img.height * scale) / 2;
    ctx.drawImage(
      img,
      0,
      0,
      img.width,
      img.height,
      x,
      y,
      img.width * scale,
      img.height * scale,
    );
    const finalImg = new Image();
    finalImg.src = canvas.toDataURL("image/png");
    finalImg.onload = () => setBgImage(finalImg);
  };

  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const applicantNoFromUrl = useMemo(
    () => searchParams.get("applicantNo"),
    [searchParams],
  );

  const filteredApplicants = useMemo(
    () =>
      applicantNoFromUrl
        ? applicants.filter(
            (app) => app.applicant_number === applicantNoFromUrl,
          )
        : applicants,
    [applicants, applicantNoFromUrl],
  );

  const handleApply = async (
    currentAppNo?: string,
    currentCameraIp?: string,
    currentStartTime?: string,
  ) => {
    const finalAppNo =
      typeof currentAppNo === "string" && currentAppNo ? currentAppNo : appNo;
    const finalCameraIp =
      typeof currentCameraIp === "string" && currentCameraIp
        ? currentCameraIp
        : cameraIp;
    const finalStartTime =
      typeof currentStartTime === "string" ? currentStartTime : startTime;
    if (!finalAppNo || !finalCameraIp) return;

    const toastId = toast.loading("Fetching logs data...");
    try {
      // Fetch detection logs
      const response = await fetchLogsData(
        finalAppNo,
        finalCameraIp,
        finalStartTime,
      );
      const data = response.data;
      toast.success(data?.message || "Data fetched successfully!", {
        id: toastId,
      });
      // console.log("Fetched API Data:", data);

      if (data.data && Array.isArray(data.data) && data.data.length > 0) {
        // The API returns the main object inside an array, so we take the first element.
        const resultData = data.data[0];

        // The old logic was trying to destructure an array, which was incorrect.
        // Now `resultData` is the object we expect.

        const { cameraDetection, cameraDetections, ...restData } =
          resultData || { applicant: {} }; // Ensure applicant is an object to prevent errors
        setFullLogData((prev: any) => {
          if (!prev) return restData;
          return {
            ...prev,
            ...restData,
            applicant: {
              ...(prev.applicant || {}),
              ...(restData.applicant || {}),
            },
            tests:
              restData.tests && restData.tests.length > 0
                ? restData.tests
                : prev.tests,
            totalTests: restData.totalTests ?? prev.totalTests,
          };
        });

        if (resultData?.applicant) {
          setApplicantInfo({
            applNo: resultData.applicant.applNo || "",
            name: resultData.applicant.name || "",
            category: resultData.applicant.category || "",
            testDate: resultData.applicant.testDate || "",
            startTime: resultData.applicant.startTime || "",
          });
        }
        if (
          resultData?.cameraDetection &&
          resultData.cameraDetection.length > 0
        ) {
          const detectionsStr = resultData.cameraDetection[0].detections;
          const thumbnailUrl = resultData.cameraDetection[0].thumbnailUrl;

          if (thumbnailUrl) {
            const fullThumbnailUrl = resolveUrl(thumbnailUrl);
            // console.log("fullThumbnailUrl", fullThumbnailUrl);

            localStorage.setItem("adts_thumbnail_url", fullThumbnailUrl);

            const img = new Image();
            // This is the key change: it tells the browser to request the image
            // without sending credentials, which is required for CORS-enabled images on canvas.
            img.crossOrigin = "anonymous";
            img.onload = () => processAndSetBgImage(img);

            img.onerror = (e) => {
              console.error("Image load failed:", fullThumbnailUrl, e);
              toast.error("Failed to load thumbnail image.");
            };

            img.src = fullThumbnailUrl;
          }

          if (detectionsStr) {
            setDataInput(detectionsStr);
            parseAndPlot(detectionsStr);
            setActiveTab("grid");
          }
        } else if (
          resultData?.cameraDetections &&
          resultData.cameraDetections.length > 0
        ) {
          const detectionsStr = resultData.cameraDetections[0].detections;
          const thumbnailUrl = resultData.cameraDetections[0].thumbnailUrl;

          if (thumbnailUrl) {
            const fullThumbnailUrl = resolveUrl(thumbnailUrl);
            localStorage.setItem("adts_thumbnail_url", fullThumbnailUrl);
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => processAndSetBgImage(img);
            img.onerror = () => toast.error("Failed to load thumbnail image.");
            img.src = fullThumbnailUrl;
          }

          if (detectionsStr) {
            setDataInput(detectionsStr);
            parseAndPlot(detectionsStr);
            setActiveTab("grid");
          }
        }

        // Fetch raw logs
        try {
          const rawLogsResponse = await fetchRawTestLogs(finalAppNo, startTime);
          if (rawLogsResponse.data.success && rawLogsResponse.data.tests) {
            const allRawLogs = rawLogsResponse.data.tests
              .map((test: any) => test.rawLogs)
              .join("\n");

            const lines = allRawLogs.split("\n");
            localStorage.setItem("adts_raw_logs", JSON.stringify(lines));
            setRawLogLines(lines);
          }
        } catch (rawLogError) {
          console.error("Could not fetch raw logs for live view", rawLogError);
          setRawLogLines([]); // Clear if fetch fails
        }
      }
    } catch (error: any) {
      console.error("Error fetching logs data:", error);
      toast.error(
        error.response?.data?.error ||
          error.response?.data?.message ||
          error.message ||
          `Error fetching data`,
        { id: toastId },
      );
    }
  };

  useEffect(() => {
    const rowlog = localStorage.getItem("adts_raw_logs");
    setRawLogLines(rowlog ? JSON.parse(rowlog) : []);
  }, []);

  const fetchApplicantDetails = useCallback(
    async (applicantNo: string, startTime?: string) => {
      const date = searchParams.get("date");
      const toastId = toast.loading("Fetching applicant details...");
      try {
        const response = await fetchApplicantDetailsApi(
          applicantNo,
          startTime,
          date || undefined,
        );
        const data = response.data;
        if (data.success && data.data) {
          const { cameraDetection, cameraDetections, ...restData } =
            data.data[0] || {};
          setFullLogData((prev: any) => {
            if (!prev) return restData;

            return {
              ...prev,
              ...restData,
              applicant: {
                ...(prev.applicant || {}),
                ...(restData.applicant || {}),
              },
              tests:
                restData.tests && restData.tests.length > 0
                  ? restData.tests
                  : prev.tests,
              totalTests: restData.totalTests ?? prev.totalTests,
            };
          });
          if (data.data[0]?.applicant) {
            setApplicantInfo({
              applNo: data.data[0].applicant.applNo || "",
              name: data.data[0].applicant.name || "",
              category: data.data[0].applicant.category || "",
              testDate: data.data[0].applicant.testDate || "",
              startTime: data.data[0].applicant.startTime || "",
            });
          }
          toast.success("Applicant details loaded.", { id: toastId });
        } else {
          toast.error(data.message || "Could not fetch details.", {
            id: toastId,
          });
        }
      } catch (error: any) {
        toast.error(error.message || "Failed to fetch details.", {
          id: toastId,
        });
      }
    },
    [searchParams],
  );
  const selectApplicant = useCallback(
    async (app: ApplicantData) => {
      const selectedAppNo = app.applicant_number;
      setAppNo(selectedAppNo);
      setTestDate(app.testDate || "");
      setStartTime(app.startTime || "");
      setCameraIp("main");
      await fetchApplicantDetails(selectedAppNo);
      handleApply(selectedAppNo, "main", app.startTime || "");

      setIsAppDropdownOpen(false);

      const lineData = app.selfLine || app.cleaned_track_line;
      if (lineData) {
        setSegInput(lineData);
        try {
          setLineSegments(parseSegments(lineData));
          setShowSegments(true);
        } catch (e) {
          console.error("Failed to parse segments:", e);
        }
      } else {
        setSegInput("");
        setLineSegments([]);
      }
    },
    [fetchApplicantDetails, handleApply],
  );

  const navigateApplicant = useCallback(
    (direction: "next" | "prev") => {
      if (filteredApplicants.length < 2) return;
      const currentIndex = filteredApplicants.findIndex(
        (app) => app.applicant_number === appNo,
      );

      let nextIndex;
      if (direction === "next") {
        if (currentIndex >= filteredApplicants.length - 1) {
          toast.error("This is the last applicant in the list.");
          return;
        }
        nextIndex = currentIndex + 1;
      } else {
        // prev
        if (currentIndex <= 0) {
          toast.error("This is the first applicant in the list.");
          return;
        }
        nextIndex = currentIndex - 1;
      }

      const nextApplicant = filteredApplicants[nextIndex];
      if (nextApplicant) {
        selectApplicant(nextApplicant);
      }
    },
    [filteredApplicants, appNo, selectApplicant],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "ArrowRight") navigateApplicant("next");
      if (e.altKey && e.key === "ArrowLeft") navigateApplicant("prev");
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigateApplicant]);

  useEffect(() => {
    // Only show segments if the camera is 'main'
    setShowSegments(cameraIp === "main");
  }, [cameraIp]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        appDropdownRef.current &&
        !appDropdownRef.current.contains(event.target as Node)
      ) {
        setIsAppDropdownOpen(false);
      }
    };
    if (isAppDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isAppDropdownOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        userDetailsRef.current &&
        !userDetailsRef.current.contains(event.target as Node)
      ) {
        setShowUserDetails(false);
      }
    };
    if (showUserDetails) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showUserDetails]);

  useEffect(() => {
    if (!dataPoints.length) return;

    if (lastActiveFilter === "conf") {
      const cfp = dataPoints.filter(
        (p) => p.confidence >= confMin && p.confidence <= confMax,
      );
      const areas = cfp
        .map((p) => p.area)
        .filter((a): a is number => a !== null);
      if (areas.length > 0) {
        setAreaMin(Math.min(...areas));
        setAreaMax(Math.max(...areas));
      }
      const sizes = cfp
        .map((p) =>
          p.bbox
            ? Math.hypot(
                Math.abs(p.bbox.x2 - p.bbox.x1),
                Math.abs(p.bbox.y2 - p.bbox.y1),
              )
            : null,
        )
        .filter((s): s is number => s !== null);
      if (sizes.length > 0) {
        setBBoxSizeMin(Math.min(...sizes));
        setBBoxSizeMax(Math.max(...sizes));
      }
    } else if (lastActiveFilter === "area") {
      const afp = dataPoints.filter(
        (p) => p.area !== null && p.area >= areaMin && p.area <= areaMax,
      );
      const confs = afp.map((p) => p.confidence);
      if (confs.length > 0) {
        setConfMin(Math.min(...confs));
        setConfMax(Math.max(...confs));
      }
      const sizes = afp
        .map((p) =>
          p.bbox
            ? Math.hypot(
                Math.abs(p.bbox.x2 - p.bbox.x1),
                Math.abs(p.bbox.y2 - p.bbox.y1),
              )
            : null,
        )
        .filter((s): s is number => s !== null);
      if (sizes.length > 0) {
        setBBoxSizeMin(Math.min(...sizes));
        setBBoxSizeMax(Math.max(...sizes));
      }
    } else if (lastActiveFilter === "size") {
      const sfp = dataPoints.filter((p) => {
        const s = p.bbox
          ? Math.hypot(
              Math.abs(p.bbox.x2 - p.bbox.x1),
              Math.abs(p.bbox.y2 - p.bbox.y1),
            )
          : null;
        return s !== null && s >= bboxSizeMin && s <= bboxSizeMax;
      });
      const confs = sfp.map((p) => p.confidence);
      if (confs.length > 0) {
        setConfMin(Math.min(...confs));
        setConfMax(Math.max(...confs));
      }
      const areas = sfp
        .map((p) => p.area)
        .filter((a): a is number => a !== null);
      if (areas.length > 0) {
        setAreaMin(Math.min(...areas));
        setAreaMax(Math.max(...areas));
      }
    }
  }, [
    confMin,
    confMax,
    areaMin,
    areaMax,
    bboxSizeMin,
    bboxSizeMax,
    lastActiveFilter,
    dataPoints,
  ]);

  const filteredPoints = useMemo<DataPoint[]>(
    () =>
      dataPoints.filter((p) => {
        const withinConf = p.confidence >= confMin && p.confidence <= confMax;
        const withinArea =
          areaAbsMax === 0 ||
          p.area === null ||
          (p.area >= areaMin && p.area <= areaMax);
        const s = p.bbox
          ? Math.hypot(
              Math.abs(p.bbox.x2 - p.bbox.x1),
              Math.abs(p.bbox.y2 - p.bbox.y1),
            )
          : null;
        const withinSize =
          bboxSizeAbsMax === 0 ||
          p.bbox === null ||
          (s !== null && s >= bboxSizeMin && s <= bboxSizeMax);
        const withinRejected = !showOnlyRejected || p.status === "Y";
        return withinConf && withinArea && withinSize && withinRejected;
      }),
    [
      dataPoints,
      confMin,
      confMax,
      areaMin,
      areaMax,
      areaAbsMax,
      bboxSizeMin,
      bboxSizeMax,
      bboxSizeAbsMax,
      showOnlyRejected,
    ],
  );

  const stats = useMemo(
    () => computeStats(dataPoints, filteredPoints),
    [dataPoints, filteredPoints],
  );
  const activePoint: DataPoint | null =
    activeIdx >= 0 ? dataPoints[activeIdx] : null;
  const drawSegments = showSegments ? lineSegments : ([] as LineSegment[]);

  // When the Add tab is active we want the main canvas to show only manual
  // items — hide parsed data/segments so the user focuses on the added geometry.
  const dataPointsToRender =
    activeTab === "add" ? ([] as DataPoint[]) : dataPoints;
  const filteredPointsToRender =
    activeTab === "add" ? ([] as DataPoint[]) : filteredPoints;
  const lineSegmentsToRender =
    activeTab === "add" ? ([] as LineSegment[]) : drawSegments;

  const parseAndPlot = (override?: string | unknown): void => {
    const textToParse = typeof override === "string" ? override : dataInput;
    const result = parseData(textToParse);
    if (result.errors.length)
      alert("Parsing errors:\n" + result.errors.join("\n"));
    if (!result.points.length) {
      alert("No valid data points found!");
      return;
    }

    const base = result.points[0].timestampSec;
    result.points.forEach((p) => {
      p.relativeTime = p.timestampSec - base;
    });

    const confidences = result.points.map((p) => p.confidence);
    const minConf = Math.min(...confidences);
    const maxConf = Math.max(...confidences);
    setConfAbsMin(minConf);
    setConfAbsMax(maxConf);
    setConfMin(minConf);
    setConfMax(maxConf);

    const areas = result.points
      .map((p) => p.area)
      .filter((a): a is number => a !== null);
    if (areas.length > 0) {
      const lo = Math.min(...areas),
        hi = Math.max(...areas);
      setAreaAbsMin(lo);
      setAreaAbsMax(hi);
      setAreaMin(lo);
      setAreaMax(hi);
    } else {
      setAreaAbsMin(0);
      setAreaAbsMax(0);
      setAreaMin(0);
      setAreaMax(0);
    }

    const sizes = result.points
      .map((p) =>
        p.bbox
          ? Math.hypot(
              Math.abs(p.bbox.x2 - p.bbox.x1),
              Math.abs(p.bbox.y2 - p.bbox.y1),
            )
          : null,
      )
      .filter((s): s is number => s !== null);
    if (sizes.length > 0) {
      const slo = Math.min(...sizes),
        shi = Math.max(...sizes);
      setBBoxSizeAbsMin(slo);
      setBBoxSizeAbsMax(shi);
      setBBoxSizeMin(slo);
      setBBoxSizeMax(shi);
    } else {
      setBBoxSizeAbsMin(0);
      setBBoxSizeAbsMax(0);
      setBBoxSizeMin(0);
      setBBoxSizeMax(0);
    }

    setDataPoints(result.points);
    setSelectedRows(new Set());
    setActiveIdx(-1);
    setLastClicked(-1);
    setLastActiveFilter("none");
  };

  // Fetch from API if query params exist, else restore session from localStorage
  useEffect(() => {
    if (isRestored) return;

    const params = new URLSearchParams(location.search);
    const rto = params.get("rto");
    const track = params.get("track");
    const date = params.get("date");
    const applicantNoFromUrl = params.get("applicantNo");
    const startTimeFromUrl = params.get("startTime");

    if (rto && track && date) {
      const state = location.state as any;
      if (state && state.analysisPayload) {
        // Clear background image if requested by the navigation state
        if (state.clearBgImage) {
          setBgImage(null);
          localStorage.removeItem("adts_thumbnail_url");
        }
        const payload = state.analysisPayload; // This is now the full API response object: { message, success, data: [...] }

        let applicantsData: ApplicantData[] = [];
        if (payload?.data && Array.isArray(payload.data)) {
          applicantsData = payload.data;
        }

        setUploadedFileInfo({
          name: `${rto} - ${track}`,
          size: "",
        });
        setApplicants(applicantsData);

        if (applicantNoFromUrl) {
          const matchedApplicant = applicantsData.find(
            (app) => app.applicant_number === applicantNoFromUrl,
          );
          if (matchedApplicant) {
            selectApplicant(matchedApplicant);
          } else {
            // Fallback if applicant not in list but we have the number
            setAppNo(applicantNoFromUrl);
            setCameraIp("main");
            if (applicantNoFromUrl) {
              fetchApplicantDetails(applicantNoFromUrl, startTimeFromUrl || "");
            }
            handleApply(applicantNoFromUrl, "main", startTimeFromUrl || "");
          }
        }
      } else {
        // Fallback fetch if accessed directly without router state
        const fetchAnalysis = async () => {
          const toastId = toast.loading("Fetching analyzed logs...");
          try {
            const response = await fetchFilterLogs(rto, track, date);

            const data = response.data;

            if (
              !data ||
              data.success === false ||
              (data.data && Array.isArray(data.data) && data.data.length === 0)
            ) {
              toast.error(
                data?.message || "No logs found matching the applied filters",
                { id: toastId },
              );
              return;
            }

            let applicantsData: ApplicantData[] = [];
            if (data?.data && Array.isArray(data.data)) {
              applicantsData = data.data;
            }
            setApplicants(applicantsData);

            if (applicantNoFromUrl) {
              const matchedApplicant = applicantsData.find(
                (app) => app.applicant_number === applicantNoFromUrl,
              );
              if (matchedApplicant) {
                const selfLineToUse =
                  matchedApplicant.selfLine ||
                  matchedApplicant.cleaned_track_line;
                if (selfLineToUse) {
                  setSegInput(selfLineToUse);
                  try {
                    setLineSegments(parseSegments(selfLineToUse));
                    setShowSegments(true);
                  } catch (e) {
                    console.error(
                      "Failed to parse selfLines from API response:",
                      e,
                    );
                  }
                }
              }
            } else if (data.selfLine) {
              // Fallback if data itself has a selfLine
              const selfLineToUse = data.selfLine;
              if (selfLineToUse) {
                setSegInput(selfLineToUse);
                try {
                  setLineSegments(parseSegments(selfLineToUse));
                  setShowSegments(true);
                } catch (e) {
                  console.error(
                    "Failed to parse selfLines from API response:",
                    e,
                  );
                }
              }
            }

            if (!data || Object.keys(data).length === 0) {
              toast.error("No logs found matching the applied filters", {
                id: toastId,
              }); // This check might be redundant after the above
              return;
            }

            if (applicantNoFromUrl) {
              setAppNo(applicantNoFromUrl);
              setCameraIp("main");
              fetchApplicantDetails(applicantNoFromUrl);
            }

            toast.success(data?.message || "Logs fetched successfully!", {
              id: toastId,
            });
          } catch (error: any) {
            toast.error(
              error.response?.data?.error ||
                error.response?.data?.message ||
                error.message ||
                "Failed to fetch analyzed logs.",
              {
                id: toastId,
              },
            );
          }
        };

        fetchAnalysis();
      }
    } else {
      const saved = localStorage.getItem("adts_plotter_session");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.uploadedFileInfo)
            setUploadedFileInfo(parsed.uploadedFileInfo);
          if (parsed.applicants) setApplicants(parsed.applicants);
          if (parsed.segInput) {
            setSegInput(parsed.segInput);
            try {
              setLineSegments(parseSegments(parsed.segInput));
              setShowSegments(true);
            } catch (e) {}
          }
          if (parsed.appNo) setAppNo(parsed.appNo);
          if (parsed.cameraIp) setCameraIp(parsed.cameraIp);
          if (parsed.fullLogData) setFullLogData(parsed.fullLogData);
          if (parsed.applicantInfo) setApplicantInfo(parsed.applicantInfo);
          if (parsed.dataInput) {
            setDataInput(parsed.dataInput);

            parseAndPlot(parsed.dataInput);
            setActiveTab("grid");
          }
        } catch (e) {
          console.error("Failed to restore session", e);
        }
      }
    }

    const loadThumbnail = (url: string | null) => {
      if (url) {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => setBgImage(img);
        img.onerror = () => {
          toast.error("Failed to load saved thumbnail, removing it.");
          localStorage.removeItem("adts_thumbnail_url");
        };
        img.src = url;
      }
    };

    loadThumbnail(localStorage.getItem("adts_thumbnail_url"));

    setIsRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "adts_thumbnail_url") {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => setBgImage(img);
        if (e.newValue) img.src = e.newValue;
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Persist session to localStorage on data change
  useEffect(() => {
    if (!isRestored) return;
    const hasDataToSave =
      uploadedFileInfo ||
      applicants.length > 0 ||
      segInput ||
      appNo ||
      cameraIp ||
      fullLogData ||
      applicantInfo ||
      dataInput;
    if (hasDataToSave) {
      const session = {
        uploadedFileInfo,
        applicants,
        segInput,
        appNo,
        cameraIp,
        fullLogData,
        applicantInfo,
        dataInput,
      };
      localStorage.setItem("adts_plotter_session", JSON.stringify(session));
    } else {
      localStorage.removeItem("adts_plotter_session");
    }
  }, [
    isRestored,
    uploadedFileInfo,
    applicants,
    segInput,
    appNo,
    cameraIp,
    fullLogData,
    applicantInfo,
    dataInput,
  ]);

  // manual points/lines are managed in `manualPoints` and `manualLines` state

  const clearData = (): void => {
    localStorage.removeItem("adts_plotter_session");
    navigate("/plotter", { replace: true });
    toast.success("All local data deleted");
    setDataInput("");
    setDataPoints([]);
    setSelectedRows(new Set());
    setSegInput("");
    setLineSegments([]);
    setManualPoints([]);
    setManualLines([]);
    setActiveIdx(-1);
    setLastClicked(-1);
    setConfMin(0);
    setConfMax(1);
    setAreaMin(0);
    setAreaMax(0);
    setConfAbsMin(0);
    setConfAbsMax(1);
    setAreaAbsMin(0);
    setAreaAbsMax(0);
    setBBoxSizeMin(0);
    setBBoxSizeMax(0);
    setBBoxSizeAbsMin(0);
    setBBoxSizeAbsMax(0);
    setUploadedFileInfo(null);
    setLastActiveFilter("none");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setAppNo("");
    setCameraIp("");
    setApplicants([]);
    setApplicantInfo(null);
    setFullLogData(null);
    setShowUserDetails(false);
    setIsAppDropdownOpen(false);
    setAppSearchTerm("");
  };

  const plotSegments = (): void => {
    if (!segInput.trim()) {
      alert("Paste segment data first.");
      return;
    }
    try {
      setLineSegments(parseSegments(segInput));
      setShowSegments(true);
    } catch (e) {
      alert("Bad segments: " + (e as Error).message);
    }
  };

  const clearSegments = (): void => {
    setLineSegments([]);
    setSegInput("");
  };
  const navPoint = useCallback(
    (dir: "up" | "down" | "left" | "right"): void => {
      // 1. If no points are filtered/available, just Pan the empty canvas
      if (!filteredPoints.length) {
        const scrollStep = 60; // Standard jump distance
        setPan((prev) => ({
          x:
            prev.x +
            (dir === "left" ? scrollStep : dir === "right" ? -scrollStep : 0),
          y:
            prev.y +
            (dir === "up" ? scrollStep : dir === "down" ? -scrollStep : 0),
        }));
        return;
      }

      // 2. Navigation logic (Jumping between points)
      const curFi = filteredPoints.findIndex(
        (p) => dataPoints.indexOf(p) === activeIdx,
      );

      const next =
        dir === "right" || dir === "down"
          ? Math.min(filteredPoints.length - 1, curFi + 1)
          : Math.max(0, curFi - 1);

      const gi = dataPoints.indexOf(filteredPoints[next]);
      // const nextPoint = dataPoints[gi];

      // 3. (Optional) Auto-Calculate dimensions of the next point for console/debugging
      // if (nextPoint && nextPoint.bbox) {
      //   const w = Math.abs(nextPoint.bbox.x2 - nextPoint.bbox.x1);
      //   const h = Math.abs(nextPoint.bbox.y2 - nextPoint.bbox.y1);
      //   // console.log(`Mapsd to Point ${gi}: ${w}x${h}`);
      // }

      setActiveIdx(gi);
      setSelectedRows(new Set([gi]));
    },
    [filteredPoints, dataPoints, activeIdx, setPan],
  );

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size === 0) {
      toast.error("The selected file is empty!");
      event.target.value = "";
      return;
    }

    let formattedSize = "";
    if (file.size < 1024) formattedSize = `${file.size} B`;
    else if (file.size < 1024 * 1024)
      formattedSize = `${(file.size / 1024).toFixed(2)} KB`;
    else formattedSize = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;

    const toastId = toast.loading("Uploading file...");

    // Make API call with the uploaded file
    try {
      const response = await uploadLogFileOnly(file);
      const data = response.data;

      if (data && data.success === false) {
        throw new Error(
          data.message || data.error || "Log file upload failed!",
        );
      }

      toast.success(data?.message || "Log file uploaded successfully!", {
        id: toastId,
      });

      setUploadedFileInfo({ name: file.name, size: formattedSize });

      // Handle both nested data array and flat response structure just in case
      let payload = data;
      if (payload?.data) payload = payload.data;
      if (payload?.data) payload = payload.data;
      if (Array.isArray(payload)) payload = payload[0] || {};

      if (payload.selfLine) {
        setSegInput(payload.selfLine);
        try {
          setLineSegments(parseSegments(payload.selfLine));
          setShowSegments(true);
        } catch (e) {
          console.error("Failed to parse selfLines from API response:", e);
        }
      }

      // Fallback for both lowercase and uppercase variations of applicant_data
      const applicantsData = payload.applicant_data || payload.Applicant_data;
      if (applicantsData) {
        setApplicants(applicantsData);
      }

      event.target.value = "";
    } catch (error: any) {
      toast.error(
        error.response?.data?.error ||
          error.response?.data?.message ||
          error.message ||
          `API upload failed`,
        { id: toastId },
      );
      event.target.value = "";
    }
  };

  // const fetchApplicantDetails = async (applicantNo: string) => {
  //   const toastId = toast.loading("Fetching applicant details...");
  //   try {
  //     const response = await fetchApplicantDetailsApi(applicantNo);
  //     const data = response.data;
  //     toast.success(
  //       data?.message || "Applicant details fetched successfully!",
  //       { id: toastId },
  //     );

  //     if (data.data) {
  //       let resultData = data;
  //       if (resultData?.data) resultData = resultData.data;
  //       if (resultData?.data) resultData = resultData.data;
  //       if (Array.isArray(resultData)) resultData = resultData[0] || {};
  //       const { cameraDetection, cameraDetections, ...restData } =
  //         resultData || {};
  //       setFullLogData(restData);
  //       if (resultData?.applicant) {
  //         setApplicantInfo(resultData.applicant);
  //       }

  //       // Auto-select first camera and fetch data if available
  //       const applicantFromList = applicants.find(a => a.applicant_number === applicantNo);
  //       if (applicantFromList && applicantFromList.camSource && applicantFromList.camSource.length > 0) {
  //         const firstCamera = applicantFromList.camSource[0];
  //         if (firstCamera) {
  //           setCameraIp(firstCamera);
  //           // Use a timeout to ensure state has updated before fetching data
  //           setTimeout(() => handleApply(applicantNo, firstCamera), 0);
  //           toast.success(`Auto-selected camera: ${firstCamera}`, { id: toastId });
  //         }
  //       }
  //     }
  //   } catch (error: any) {
  //     console.error("Error fetching applicant details:", error);
  //     toast.error(
  //       error.response?.data?.error ||
  //         error.response?.data?.message ||
  //         error.message ||
  //         `API fetch failed`,
  //       { id: toastId },
  //     );
  //   }
  // };

  const selectedApplicant = applicants.find(
    (a) => a.applicant_number === appNo,
  );

  const availableCameras = useMemo(() => {
    if (!selectedApplicant?.camSource) return [];
    return [...selectedApplicant.camSource].sort((a, b) => {
      const aIsMain = a.toLowerCase().includes("main");
      const bIsMain = b.toLowerCase().includes("main");
      if (aIsMain && !bIsMain) return -1;
      if (!aIsMain && bIsMain) return 1;
      return a.localeCompare(b);
    });
  }, [selectedApplicant]);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-100 text-slate-900 font-sans min-w-[1220px]">
      {/* <FontLink /> */}
      {/* ── HEADER — sticks to the scroll container top ── */}
      <header className="shrink-0 flex items-center px-6 h-[64px] bg-slate-900 border-b border-slate-800 shadow-sm sticky top-0 z-50 text-slate-200">
        {/* <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="2.8" fill="white" fillOpacity="0.95" />
              <circle cx="3" cy="4" r="1.8" fill="white" fillOpacity="0.6" />
              <circle cx="13" cy="12" r="1.8" fill="white" fillOpacity="0.6" />
              <line
                x1="3"
                y1="4"
                x2="13"
                y2="12"
                stroke="white"
                strokeOpacity="0.35"
                strokeWidth="1"
              />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold text-white tracking-wide">
              Coordinate Plotter
            </div>
            <div className="text-[10px] text-slate-400 tracking-[0.15em] font-mono">
              DETECTION VISUALIZER
            </div>
          </div>
          <span className="bg-slate-800 text-indigo-400 border border-slate-700 px-2 py-0.5 rounded text-[10px] font-bold font-mono tracking-wider ml-2">
            V4
          </span>
        </div> */}

        <div className="flex items-center  ml-8 gap-3">
          <input
            type="file"
            className="hidden"
            ref={fileInputRef}
            onChange={handleFileUpload}
          />
          {!uploadedFileInfo ? (
            <button
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 transition-colors rounded-md text-white text-xs font-bold flex items-center gap-2 shadow-sm border border-indigo-500"
              onClick={() => fileInputRef.current?.click()}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
              UPLOAD LOG
            </button>
          ) : (
            // <div className="flex items-center gap-4 bg-slate-800/80 pl-4 pr-2 py-1.5 rounded-lg border border-slate-700 shadow-inner">
            <div className="flex items-center gap-3">
              <div className="p-1 bg-emerald-500/20 text-emerald-400 rounded-md">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <div className="flex flex-col justify-center">
                <span
                  className="text-xs font-bold text-slate-200 leading-tight truncate max-w-[160px]"
                  title={uploadedFileInfo.name}
                >
                  {uploadedFileInfo.name}
                </span>
                {/* <span className="text-[10px] text-slate-400 font-mono leading-tight">
                    {uploadedFileInfo.size}
                  </span> */}
              </div>
              {/* </div> */}

              <div className="w-px h-6 bg-slate-700 mx-1"></div>

              <div className="flex items-center gap-3">
                <div className="relative" ref={appDropdownRef}>
                  <button // This is the dropdown button
                    onClick={() => {
                      if (filteredApplicants.length > 1) {
                        setIsAppDropdownOpen(!isAppDropdownOpen);
                        setAppSearchTerm("");
                      }
                    }}
                    className={`flex items-center justify-between w-40 text-xs font-semibold text-slate-200 bg-slate-900 border border-slate-600 rounded-md pl-3 pr-2.5 py-1.5 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors ${filteredApplicants.length > 1 ? "cursor-pointer hover:bg-slate-800" : "cursor-default"}`}
                  >
                    <span className="truncate">{appNo || "APP NO."}</span>
                    <svg
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isAppDropdownOpen ? "rotate-180" : ""}`}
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

                  {isAppDropdownOpen && filteredApplicants.length > 1 && (
                    <div className="absolute left-0 mt-1 w-56 bg-slate-800 border border-slate-600 rounded-md shadow-xl z-50 overflow-hidden">
                      <div className="p-2 border-b border-slate-700 bg-slate-900">
                        <input
                          type="text"
                          className="w-full bg-slate-950 border border-slate-700 rounded text-xs text-slate-200 px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 placeholder-slate-500"
                          placeholder="Search App No..."
                          value={appSearchTerm}
                          onChange={(e) => setAppSearchTerm(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        {filteredApplicants
                          .filter((app) =>
                            app.applicant_number
                              .toLowerCase()
                              .includes(appSearchTerm.toLowerCase()),
                          )
                          .map((app) => {
                            const isSelected = app.applicant_number === appNo;

                            return (
                              <div
                                key={app.applicant_number}
                                onClick={() => {
                                  selectApplicant(app);
                                  setCameraIp("main");
                                }}
                                className={`group cursor-pointer border-b border-slate-800 px-3.5 py-2.5 transition-all duration-150 last:border-b-0 ${
                                  isSelected
                                    ? "bg-indigo-600/60 text-white border-l-4 border-l-indigo-300"
                                    : "hover:bg-indigo-600/90 hover:text-white text-slate-200"
                                }`}
                              >
                                <div className="flex flex-col gap-1.5">
                                  {/* Top Row: Applicant Number & Name */}
                                  <div className="flex items-center justify-between gap-2">
                                    {/* Applicant Number */}
                                    <span
                                      className={`font-mono text-sm font-bold tracking-wide transition-colors ${
                                        isSelected
                                          ? "text-white"
                                          : "text-indigo-300 group-hover:text-white"
                                      }`}
                                    >
                                      {app.applicant_number}
                                    </span>

                                    {/* Applicant Name */}
                                    <span
                                      className={`truncate text-xs font-bold uppercase tracking-wider transition-colors ${
                                        isSelected
                                          ? "text-indigo-100"
                                          : "text-slate-200 group-hover:text-white"
                                      }`}
                                      title={app.name}
                                    >
                                      {app.name}
                                    </span>
                                  </div>

                                  {/* Bottom Row: Combined Date/Time & Track Badge */}
                                  <div className="flex items-center justify-between gap-2">
                                    {/* Date & Time */}
                                    <span
                                      className={`font-mono text-[11px] transition-colors ${
                                        isSelected
                                          ? "text-indigo-100"
                                          : "text-slate-400 group-hover:text-indigo-100"
                                      }`}
                                    >
                                      {app.testDate}{" "}
                                      {(app.startTime || app.testTime) &&
                                        `(${app.startTime || app.testTime})`}
                                    </span>

                                    {/* Track Name Pill */}
                                    <div className="flex  flex-col items-center gap-1">
                                      {app.trackName && (
                                        <span
                                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                            isSelected
                                              ? "border-white/30 bg-white/10 text-white"
                                              : "border-slate-700/80 bg-slate-800/60 text-slate-300 group-hover:border-white/30 group-hover:bg-white/10 group-hover:text-white"
                                          }`}
                                        >
                                          {app.trackName}
                                        </span>
                                      )}
                                      {app.isFinalTest ? (
                                        <span className="ml-2 text-xs font-normal text-green-400">
                                          Final Test
                                        </span>
                                      ) : (
                                        <span className="ml-2 text-xs font-normal text-yellow-400">
                                          ReTest
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        {applicants.filter((app) =>
                          app.applicant_number
                            .toLowerCase()
                            .includes(appSearchTerm.toLowerCase()),
                        ).length === 0 && (
                          <div className="px-3 py-2 text-xs text-slate-500 italic text-center">
                            No results found
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {filteredApplicants.length > 1 && (
                  <div className="flex items-center">
                    <button
                      onClick={() => navigateApplicant("prev")}
                      disabled={applicants.length < 2}
                      className="p-1.5 text-slate-400 bg-slate-900 border border-slate-600 rounded-l-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Previous Applicant (Alt + Left Arrow)"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="15 18 9 12 15 6"></polyline>
                      </svg>
                    </button>
                    <button
                      onClick={() => navigateApplicant("next")}
                      disabled={applicants.length < 2}
                      className="p-1.5 text-slate-400 bg-slate-900 border-y border-r border-slate-600 rounded-r-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Next Applicant (Alt + Right Arrow)"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </button>
                  </div>
                )}

                <div className="relative">
                  <select
                    value={cameraIp}
                    onChange={(e) => {
                      const newCameraIp = e.target.value;
                      setCameraIp(newCameraIp);
                      // console.log(
                      //   "Selected Applicant:",
                      //   appNo,
                      //   "| Selected Camera:",
                      //   newCameraIp,
                      // );
                      handleApply(appNo, newCameraIp, startTime);
                    }}
                    disabled={!appNo}
                    className="appearance-none text-xs font-semibold text-slate-200 bg-slate-900 border border-slate-600 rounded-md pl-3 pr-8 py-1.5 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 cursor-pointer hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="" disabled>
                      CAMERA IP
                    </option>
                    {availableCameras.map((cam, idx) => (
                      <option key={idx} value={cam}>
                        {cam}
                      </option>
                    ))}
                  </select>
                  <svg
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                </div>

                <button
                  onClick={() =>
                    window.open(
                      `${window.location.origin}/logger-dev/logs?applicant_no=${appNo}&test_time=${startTime || ""}`,
                      "_blank",
                    )
                  }
                  disabled={!appNo}
                  className="px-3 py-1.5 ml-1 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors rounded-md text-white text-xs font-bold tracking-wide shadow-sm flex items-center gap-1.5"
                  title="View Raw Logs"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                    <polyline points="10 9 9 9 8 9"></polyline>
                  </svg>
                  LOGS
                </button>
              </div>

              <div className="w-px h-6 bg-slate-700 mx-1"></div>

              <button
                onClick={clearData}
                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors"
                title="Remove File"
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
                  <path d="M3 6h18"></path>
                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
                  <line x1="10" y1="11" x2="10" y2="17"></line>
                  <line x1="14" y1="11" x2="14" y2="17"></line>
                </svg>
              </button>
            </div>
          )}
        </div>

        <div className="absolute right-6 flex items-center gap-3">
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
          {showOnlyRejected && dataPoints.length > 0 && (
            <span className="text-[11px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded font-mono tracking-wide">
              ✗ REJECTED FILTER ON
            </span>
          )}
          {/* <span className="text-xs text-slate-400 font-medium">
            Click pt to select · Alt+drag to pan
          </span> */}

          {fullLogData?.applicant && (
            <div className="relative ml-2" ref={userDetailsRef}>
              <button
                onClick={() => setShowUserDetails(!showUserDetails)}
                className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-800 border border-slate-600 hover:bg-slate-700 transition-colors text-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                title="View Applicant Details"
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
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
              </button>

              {showUserDetails && (
                <div className="absolute right-0 mt-2 w-[28rem] max-h-[85vh] overflow-y-auto bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 p-5 text-sm text-slate-300">
                  <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-700">
                    <h3 className="font-bold text-white text-base">
                      Applicant Details
                    </h3>
                    <button
                      onClick={() => setShowUserDetails(false)}
                      className="text-slate-400 hover:text-white transition-colors"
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
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>

                  <div className="space-y-5">
                    <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700/50 shadow-inner">
                      <h4 className="text-indigo-400 font-bold mb-3 text-xs uppercase tracking-widest flex items-center gap-2">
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
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                          <circle cx="12" cy="7" r="4"></circle>
                        </svg>
                        Applicant Profile
                      </h4>
                      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
                        <span className="text-slate-500 font-medium">
                          Name:
                        </span>{" "}
                        <span className="text-slate-200 font-bold">
                          {fullLogData.applicant.name || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          App No:
                        </span>{" "}
                        <span className="text-slate-200 font-mono">
                          {fullLogData.applicant.applNo || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          Category:
                        </span>{" "}
                        <span className="text-slate-200">
                          {fullLogData.applicant.category || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          Card No:
                        </span>{" "}
                        <span className="text-slate-200">
                          {fullLogData.applicant.cardNumber || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          RTO Code:
                        </span>{" "}
                        <span className="text-slate-200">
                          {fullLogData.applicant.rtoCode || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          Card Hex:
                        </span>{" "}
                        <span className="text-slate-400 font-mono text-[10px] break-all">
                          {fullLogData.applicant.cardHex || "N/A"}
                        </span>
                        <span className="text-slate-500 font-medium">
                          Test Date:
                        </span>{" "}
                        <span className="text-slate-200">
                          {fullLogData.applicant.testDate
                            ? new Date(
                                fullLogData.applicant.testDate,
                              ).toLocaleString()
                            : "N/A"}
                        </span>
                      </div>
                    </div>

                    {fullLogData.tests && fullLogData.tests.length > 0 && (
                      <div>
                        <h4 className="text-indigo-400 font-bold mb-3 text-xs uppercase tracking-widest flex items-center gap-2">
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
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                          </svg>
                          Test Attempts (
                          {fullLogData.totalTests ?? fullLogData.tests.length})
                        </h4>
                        <div className="space-y-4">
                          {fullLogData.tests.map((test: any, idx: number) => (
                            <div
                              key={idx}
                              className="bg-slate-900/50 p-4 rounded-xl border border-slate-700/50 shadow-inner"
                            >
                              <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-800">
                                <div className="flex items-center gap-2.5">
                                  <span className="font-bold text-slate-100 capitalize text-sm">
                                    {test.trackName ||
                                      test.formationType ||
                                      "Unknown Track"}
                                  </span>
                                  {test.attemptedTest ? (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/20">
                                      ATTEMPTED
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-700 text-slate-400 border border-slate-600">
                                      UNATTEMPTED
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider ${test.isPass ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 shadow-[0_0_8px_rgba(16,185,129,0.15)]" : "bg-red-500/20 text-red-400 border border-red-500/20 shadow-[0_0_8px_rgba(239,68,68,0.15)]"}`}
                                >
                                  {test.isPass ? "PASS" : "FAIL"}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs mb-3">
                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Duration:
                                  </span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.duration
                                      ? `${test.duration.toFixed(2)}s`
                                      : "0.00s"}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-500">Time:</span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.startTime || test.endTime
                                      ? `${test.startTime || "--:--"} to ${test.endTime || "--:--"}`
                                      : "N/A"}
                                  </span>
                                </div>

                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Forward Cnt:
                                  </span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.forwardCount ?? 0}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Reverse Cnt:
                                  </span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.reverseCount ?? 0}
                                  </span>
                                </div>

                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Kerb Cnt:
                                  </span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.kerbCount ?? 0}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Halt Cnt:
                                  </span>{" "}
                                  <span className="text-slate-200 font-mono">
                                    {test.haltCount ?? 0}
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-4 gap-2 text-[10px] font-medium text-center mb-3">
                                <div
                                  className={`py-1.5 px-1 rounded-md border ${test.tsv ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-slate-800/50 text-slate-500 border-slate-700/50"}`}
                                  title="Track Sensor Violation"
                                >
                                  TSV: {test.tsv ? "YES" : "NO"}
                                </div>
                                <div
                                  className={`py-1.5 px-1 rounded-md border ${test.improperTest ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-slate-800/50 text-slate-500 border-slate-700/50"}`}
                                  title="Improper Test"
                                >
                                  Improper: {test.improperTest ? "YES" : "NO"}
                                </div>
                                <div
                                  className={`py-1.5 px-1 rounded-md border ${test.stdDirection ? "bg-slate-800/50 text-slate-500 border-slate-700/50" : "bg-orange-500/10 text-orange-400 border-orange-500/20"}`}
                                  title="Standard Direction"
                                >
                                  Std Dir: {test.stdDirection ? "YES" : "NO"}
                                </div>
                                <div
                                  className={`py-1.5 px-1 rounded-md border ${test.rollback ? "bg-orange-500/10 text-orange-400 border-orange-500/20" : "bg-slate-800/50 text-slate-500 border-slate-700/50"}`}
                                  title="Rollback detected"
                                >
                                  Rollback: {test.rollbackInches || "0"}"
                                </div>
                              </div>

                              <div className="pt-3 border-t border-slate-800/50 text-[10px] space-y-1">
                                {test.logFileDetails && (
                                  <div className="flex justify-between">
                                    <span className="text-slate-500">
                                      Log File:
                                    </span>
                                    <span
                                      className="text-slate-400 truncate max-w-[200px]"
                                      title={
                                        test.logFileDetails.originalFileName
                                      }
                                    >
                                      {test.logFileDetails.originalFileName}
                                    </span>
                                  </div>
                                )}
                                <div className="flex justify-between">
                                  <span className="text-slate-500">
                                    Processed At:
                                  </span>
                                  <span className="text-slate-400">
                                    {test.processedAt
                                      ? new Date(
                                          test.processedAt,
                                        ).toLocaleString()
                                      : "N/A"}
                                  </span>
                                </div>
                              </div>

                              {/* {test.image && (
                                <div className="mt-3 pt-3 border-t border-slate-800/50">
                                  <span className="text-[10px] text-slate-500 font-medium mb-1.5 block uppercase tracking-wider">
                                    Test Snapshot
                                  </span>
                                  <div className="rounded-lg overflow-hidden border border-slate-700/50 bg-slate-900 flex justify-center p-1">
                                    <img
                                      src={`data:image/png;base64,${test.image}`}
                                      alt="Snapshot"
                                      className="max-h-40 object-contain rounded"
                                    />
                                  </div>
                                </div>
                              )} */}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* ── CANVAS AREA — fixed 1200×500, never shrinks or grows ── */}
      <div className="w-full    overflow-hidden">
        {/* Accordion Header */}
        <div className="w-full flex items-center justify-end px-2 bg-slate-800 text-white">
          <div className="flex items-center gap-3">
            <span className="text-sm">Show Canvas</span>

            <div className="flex gap-2">
              {[0, 25, 50, 75, 100].map((size) => (
                <button
                  key={size}
                  onClick={() => setCanvasSize(size)}
                  className={`px-2  rounded text-sm ${
                    canvasSize === size ? "bg-blue-500" : "bg-slate-700"
                  }`}
                >
                  {size}%
                </button>
              ))}
            </div>
          </div>

          {/* Separate collapse button */}
          {/* <button
    onClick={() => setIsCanvasOpen((prev) => !prev)}
    className="text-sm px-2 py-1"
  >
    {isCanvasOpen ? "▲ Collapse" : "▼ Expand"}
  </button> */}
        </div>

        {/* Accordion Body */}
        <div
          className={`transition-all duration-300 overflow-hidden max-h-[500px]`}
        >
          {/* CANVAS AREA — fixed 1200×500, never shrinks or grows */}
          <div
            className={`
          w-full relative bg-slate-200
          transition-all duration-300
          ${heights[canvasSize as keyof typeof heights]}
        `}
          >
            <CanvasSection
              canvasRef={canvasRef as React.RefObject<HTMLCanvasElement>}
              bgImage={bgImage}
              dataPoints={dataPointsToRender}
              filteredPoints={filteredPointsToRender}
              lineSegments={lineSegmentsToRender}
              manualPoints={manualPoints}
              manualLines={manualLines}
              confMin={confMin}
              confMax={confMax}
              areaMin={areaMin}
              areaMax={areaMax}
              areaAbsMax={areaAbsMax}
              bboxSizeMin={bboxSizeMin}
              bboxSizeMax={bboxSizeMax}
              bboxSizeAbsMax={bboxSizeAbsMax}
              showBboxes={showBboxes}
              showLines={showLines}
              showLabels={showLabels}
              showOnlyRejected={showOnlyRejected}
              pan={pan}
              setPan={setPan}
              selectedRows={selectedRows}
              setSelectedRows={setSelectedRows}
              activeIdx={activeIdx}
              setActiveIdx={setActiveIdx}
              lastClicked={lastClicked}
              setLastClicked={setLastClicked}
              activePoint={activePoint}
              filteredCount={filteredPointsToRender.length}
              totalCount={dataPointsToRender.length}
              onNavPoint={navPoint}
              applicantInfo={applicantInfo}
              isDrawing={isDrawing}
              setManualPoints={setManualPointsWithHistory}
              resetLastPointRef={resetCanvasLastPointRef}
              setManualLines={setManualLinesWithHistory}
            />
          </div>
        </div>
      </div>

      {/* ── CONTROLS BAR — sits directly below the fixed canvas ── */}
      <div className="flex-shrink-0 w-full ">
        <ControlsBar
          bgImage={bgImage}
          setBgImage={setBgImage}
          confMin={confMin}
          confMax={confMax}
          confAbsMin={confAbsMin}
          confAbsMax={confAbsMax}
          setConfMin={setConfMin}
          setConfMax={setConfMax}
          areaMin={areaMin}
          areaMax={areaMax}
          areaAbsMin={areaAbsMin}
          areaAbsMax={areaAbsMax}
          setAreaMin={setAreaMin}
          setAreaMax={setAreaMax}
          bboxSizeMin={bboxSizeMin}
          bboxSizeMax={bboxSizeMax}
          bboxSizeAbsMin={bboxSizeAbsMin}
          bboxSizeAbsMax={bboxSizeAbsMax}
          setBBoxSizeMin={setBBoxSizeMin}
          setBBoxSizeMax={setBBoxSizeMax}
          showBboxes={showBboxes}
          setShowBboxes={setShowBboxes}
          showLines={showLines}
          setShowLines={setShowLines}
          showLabels={showLabels}
          setShowLabels={setShowLabels}
          showOnlyRejected={showOnlyRejected}
          setShowOnlyRejected={setShowOnlyRejected}
          setLastActiveFilter={setLastActiveFilter}
          isDrawing={isDrawing}
          setIsDrawing={setIsDrawing}
        />
      </div>

      {/* ── BOTTOM PANEL — scrollable content below ── */}
      <div className="flex-1 w-full flex flex-col min-h-0">
        <BottomPanel
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          dataPoints={dataPoints}
          filteredPoints={filteredPoints}
          lineSegments={lineSegments}
          stats={stats}
          segInput={segInput}
          setSegInput={setSegInput}
          showSegments={showSegments}
          setShowSegments={setShowSegments}
          onPlotSegments={plotSegments}
          onClearSegments={clearSegments}
          dataInput={dataInput}
          setDataInput={setDataInput}
          onPlotData={parseAndPlot}
          onClearData={clearData}
          selectedRows={selectedRows}
          setSelectedRows={setSelectedRows}
          activeIdx={activeIdx}
          setActiveIdx={setActiveIdx}
          lastClicked={lastClicked}
          setLastClicked={setLastClicked}
          confMin={confMin}
          confMax={confMax}
          areaMin={areaMin}
          areaMax={areaMax}
          areaAbsMax={areaAbsMax}
          showOnlyRejected={showOnlyRejected}
          manualPoints={manualPoints}
          manualLines={manualLines}
          setManualPoints={setManualPointsWithHistory}
          setManualLines={setManualLinesWithHistory}
          history={history}
          historyIndex={historyIndex}
          setHistory={setHistory}
          setHistoryIndex={setHistoryIndex}
          prevActiveIdx={prevActiveIdx}
          resetCanvasLastPointRef={resetCanvasLastPointRef}
          logLines={rawLogLines}
          cameraIp={cameraIp}
        />
      </div>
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
                <span className="font-mono">
                  {telemetryData.mem.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-slate-700 rounded-full h-2.5">
                <div
                  className="bg-green-500 h-2.5 rounded-full"
                  style={{ width: `${telemetryData.mem}%` }}
                ></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-slate-400">GPU</span>
                <span className="font-mono">
                  {telemetryData.gpu.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-slate-700 rounded-full h-2.5">
                <div
                  className="bg-purple-500 h-2.5 rounded-full"
                  style={{ width: `${telemetryData.gpu}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>
      </Drawer>
    </div>
  );
}

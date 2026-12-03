import { useRef, useEffect, useCallback, useState, type JSX } from "react";
type Props = any;
import { drawLightCanvas } from "../utils/canvasDraw"; // Corrected import path
import type { Tooltip } from "../services/Cordicate-service";
import { Layers, Car, Bike, ChevronDown, Copy } from "lucide-react";
import { handleCopy } from "../../cases/utils/helper";

const CANVAS_W = 1020;
const CANVAS_H = 500;

export function CanvasSection({
  canvasRef,
  bgImage,
  dataPoints,
  filteredPoints,
  lineSegments,
  manualPoints,
  manualLines,
  confMin,
  confMax,
  areaMin,
  areaMax,
  areaAbsMax,
  bboxSizeMin,
  bboxSizeMax,
  bboxSizeAbsMax,
  showBboxes,
  showLines,
  showLabels,
  showOnlyRejected,
  pan,
  setPan,
  selectedRows,
  setSelectedRows,
  activeIdx,
  setActiveIdx,
  setLastClicked,
  activePoint,
  filteredCount,
  onNavPoint,
  applicantInfo,
  isDrawing,
  setManualPoints,
  resetLastPointRef,
  setManualLines,
}: Props): JSX.Element {
  const [isApplicantInfoOpen, setIsApplicantInfoOpen] = useState(true);
  const [isStatsOpen, setIsStatsOpen] = useState(true);
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [isLegendOpen, setIsLegendOpen] = useState(true);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [hoveredIdx, setHoveredIdx] = useState(-1);
  const [tooltip, setTooltip] = useState<Tooltip>({
    visible: false,
    x: 0,
    y: 0,
    point: null,
  });

  useEffect(() => {
    setIsApplicantInfoOpen(!!applicantInfo);
  }, [applicantInfo]);

  useEffect(() => {
    setIsStatsOpen(dataPoints.length > 0);
  }, [dataPoints]);

  useEffect(() => {
    const hasInspectorData = !!(
      activePoint ||
      (tooltip.visible && tooltip.point)
    );
    setIsInspectorOpen(hasInspectorData);
  }, [activePoint, tooltip.visible, tooltip.point]);

  const isPanning = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const isDrawingLine = useRef(false);
  const currentLine = useRef<any[]>([]);

  const didPan = useRef(false);
  const panStart = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const [vehicleDir, setVehicleDir] = useState<"left" | "right">("right");
  const prevPointRef = useRef<{ x: number; y: number } | null>(null);
  const prevIdxRef = useRef<number>(-1);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();

      if (e.key === "ArrowUp") onNavPoint("up");
      if (e.key === "ArrowDown") onNavPoint("down");
      if (e.key === "ArrowLeft") onNavPoint("left");
      if (e.key === "ArrowRight") onNavPoint("right");
    } else if (e.key.toLowerCase() === "r") {
      setPan({ x: 0, y: 0 });
    }
  };

  useEffect(() => {
    if (activeIdx !== -1 && dataPoints[activeIdx]) {
      const current = dataPoints[activeIdx].center;
      if (prevPointRef.current && prevIdxRef.current !== -1) {
        const dx = current.x - prevPointRef.current.x;
        // Multiply by direction of time (moving backward flips orientation)
        const timeDir = activeIdx >= prevIdxRef.current ? 1 : -1;
        const actualDx = dx * timeDir;

        if (actualDx < 0) {
          setVehicleDir("left");
        } else if (actualDx > 0) {
          setVehicleDir("right");
        }
      }
      prevPointRef.current = current;
      prevIdxRef.current = activeIdx;
    }
  }, [activeIdx, dataPoints]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawLightCanvas({
      ctx,
      canvas,
      bgImage,
      dataPoints,
      lineSegments,
      manualPoints,
      manualLines,
      confMin,
      confMax,
      areaMin,
      areaMax,
      areaAbsMax,
      bboxSizeMin,
      bboxSizeMax,
      bboxSizeAbsMax,
      showBboxes,
      showLines,
      showLabels,
      showOnlyRejected,
      hoveredIdx,
      selectedRows,
      pan,
      activeIdx,
    });
  }, [
    bgImage,
    dataPoints,
    lineSegments,
    manualPoints,
    manualLines,
    confMin,
    confMax,
    areaMin,
    areaMax,
    areaAbsMax,
    bboxSizeMin,
    bboxSizeMax,
    bboxSizeAbsMax,
    showBboxes,
    showLines,
    showLabels,
    showOnlyRejected,
    hoveredIdx,
    selectedRows,
    pan,
    activeIdx,
    canvasRef,
  ]);

  const hitTest = useCallback(
    (clientX: number, clientY: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return -1;
      const rect = canvas.getBoundingClientRect();
      const cx = (clientX - rect.left) * (canvas.width / rect.width) - pan.x;
      const cy = (clientY - rect.top) * (canvas.height / rect.height) - pan.y;
      for (let i = filteredPoints.length - 1; i >= 0; i--) {
        const p = filteredPoints[i];
        const dx = cx - p.center.x,
          dy = cy - p.center.y;
        if (Math.sqrt(dx * dx + dy * dy) <= 10) return dataPoints.indexOf(p);
      }
      return -1;
    },
    [canvasRef, pan, filteredPoints, dataPoints],
  );

  useEffect(() => {
    // When switching out of drawing mode, clear any pending line point
    // if (!isDrawing) {
    //   lastPointRef.current = null;
    // }
    if (resetLastPointRef) {
      resetLastPointRef.current = () => {
        lastPointRef.current = null;
      };
    }
  }, [isDrawing]);

  const getCanvasCoordinates = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width) - pan.x;
    const y = (e.clientY - rect.top) * (canvas.height / rect.height) - pan.y;
    return { x, y };
  };

  const makeId = () =>
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  // Helper to get dimensions consistently
  const getDims = (point: any) => {
    if (!point) return { w: 0, h: 0 };
    const w =
      point.bbox?.w ||
      (point.bbox ? Math.abs(point.bbox.x2 - point.bbox.x1) : point.width || 0);
    const h =
      point.bbox?.h ||
      (point.bbox
        ? Math.abs(point.bbox.y2 - point.bbox.y1)
        : point.height || 0);
    return { w: Math.round(w), h: Math.round(h) };
  };

  const SectionHeader: React.FC<{
    title: string;
    icon: React.ReactNode;
    isOpen: boolean;
    setIsOpen: (isOpen: boolean) => void;
  }> = ({ title, icon, isOpen, setIsOpen }) => (
    <div
      className="flex items-center justify-between cursor-pointer"
      onClick={() => setIsOpen(!isOpen)}
    >
      <h4 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.2em] flex items-center gap-2">
        {icon} {title}
      </h4>
      <ChevronDown
        size={16}
        className={`text-slate-500 transition-transform ${isOpen ? "" : "-rotate-90"}`}
      />
    </div>
  );

  return (
    <div className="flex h-[510px] w-full bg-slate-950 overflow-hidden border-t border-slate-800 shadow-lg">
      {/* Canvas Area */}
      <div
        className="relative flex-1 bg-[#0f172a] flex items-center justify-center focus:outline-none"
        tabIndex={0}
        onKeyDown={handleKeyDown}
      >
        <div className="relative shadow-[0_0_50px_rgba(0,0,0,0.5)] rounded overflow-hidden border border-slate-700">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="block cursor-crosshair"
            onMouseLeave={() => {
              if (isDrawing) {
                // Optional: handle mouse leaving canvas if needed
              }
            }}
            onContextMenu={(e) => {
              if (isDrawing) {
                e.preventDefault();
                isDrawingLine.current = false;
                currentLine.current = [];
              }
              lastPointRef.current = null;
            }}
            onMouseMove={(e) => {
              const coords = getCanvasCoordinates(e);
              setPos({ x: Math.round(coords.x), y: Math.round(coords.y) });

              if (isPanning.current) {
                setPan({
                  x: panStart.current.px + e.clientX - panStart.current.mx,
                  y: panStart.current.py + e.clientY - panStart.current.my,
                });
                return;
              }
              const found = hitTest(e.clientX, e.clientY);
              setHoveredIdx(found);
              if (found >= 0)
                setTooltip({
                  visible: true,
                  x: e.clientX,
                  y: e.clientY,
                  point: dataPoints[found],
                });
              else setTooltip((t) => ({ ...t, visible: false }));
            }}
            onMouseDown={(e) => {
              didPan.current = false;
              if (e.button === 1 || (e.button === 0 && e.altKey)) {
                isPanning.current = true;
                panStart.current = {
                  mx: e.clientX,
                  my: e.clientY,
                  px: pan.x,
                  py: pan.y,
                };
                e.preventDefault();
              }
            }}
            onMouseUp={() => {
              isPanning.current = false;
            }}
            onClick={(e) => {
              if (didPan.current) return;
              if (isDrawing) {
                const currentPoint = getCanvasCoordinates(e);

                // Add a visual point for every click
                const newPoints = [
                  ...manualPoints,
                  {
                    id: makeId(),
                    ...currentPoint,
                    color: "#a20480",
                    visible: true,
                    size: 2,
                  },
                ];
                setManualPoints(newPoints);

                if (lastPointRef.current) {
                  const newLine = {
                    id: makeId(),
                    x1: lastPointRef.current.x,
                    y1: lastPointRef.current.y,
                    x2: currentPoint.x,
                    y2: currentPoint.y,
                    color: "#a20480",
                    visible: true,
                  };
                  const newLines = [...manualLines, newLine];
                  setManualLines(newLines);
                }
                lastPointRef.current = currentPoint;
                return;
              }
              const found = hitTest(e.clientX, e.clientY);
              if (found < 0) return;
              setSelectedRows((prev: Iterable<unknown> | null | undefined) => {
                const next = new Set(prev);
                if (e.ctrlKey || e.metaKey)
                  next.has(found) ? next.delete(found) : next.add(found);
                else {
                  next.clear();
                  next.add(found);
                }
                return next;
              });
              setActiveIdx(found);
              setLastClicked(found);
            }}
          />

          {/* ── FLOATING VEHICLE ICON ON CANVAS ── */}
          {activeIdx !== -1 && dataPoints[activeIdx] && (
            <div
              className="absolute pointer-events-none z-20 flex items-center justify-center transition-all duration-300 ease-out drop-shadow-xl"
              style={{
                left: dataPoints[activeIdx].center.x + pan.x,
                top: dataPoints[activeIdx].center.y + pan.y,
                transform: `translate(-50%, -50%) scaleX(${vehicleDir === "left" ? -1 : 1})`,
              }}
            >
              <div className="bg-indigo-600 text-white p-1.5 rounded-full shadow-[0_0_15px_rgba(79,70,229,0.5)] border-2 border-white">
                {applicantInfo?.category?.toUpperCase().includes("TW") ||
                applicantInfo?.category?.toUpperCase().includes("MCWG") ? (
                  <Bike size={20} />
                ) : (
                  <Car size={20} />
                )}
              </div>
            </div>
          )}

          {/* Tooltip Overlay */}
          {tooltip.visible && tooltip.point && (
            <div
              className="fixed pointer-events-none z-[999] bg-slate-900/95 backdrop-blur-xl text-white rounded-xl shadow-2xl border border-white/10 p-2 min-w-[240px]"
              style={{ left: tooltip.x + 20, top: tooltip.y + 20 }}
            >
              <div className="text-center mb-3">
                <span className="text-lg font-bold text-yellow-400 font-mono">
                  Frame: {tooltip.point.frameNumber}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-700 pt-3">
                {[
                  {
                    label: "Source",
                    val: tooltip.point.source,
                    color: "text-indigo-400",
                  },
                  {
                    label: "BB W x H",
                    val: `${getDims(tooltip.point).w}px × ${getDims(tooltip.point).h}px`,
                    color: "text-emerald-400",
                  },

                  {
                    label: "BB Area",
                    val: `${getDims(tooltip.point).w * getDims(tooltip.point).h}px²`,
                    color: "text-emerald-400",
                  },
                  ...(tooltip.point.bbox
                    ? [
                        {
                          label: "Bounding Box",
                          val: `(${tooltip.point.bbox.x1}, ${tooltip.point.bbox.y1}) ⇾ (${tooltip.point.bbox.x2}, ${tooltip.point.bbox.y2})`,
                          color: "text-slate-300",
                        },
                      ]
                    : []),
                  {
                    label: "Mask Area",
                    val: tooltip.point.area ?? "N/A",
                    color: "text-slate-300",
                  },
                  {
                    label: "Det. Centre",
                    val: `(${Math.round(tooltip.point.center.x)}, ${Math.round(tooltip.point.center.y)})`,
                    color: "text-slate-300",
                  },
                  {
                    label: "Confidence",
                    val: tooltip.point.confidence.toFixed(4),
                    color: "text-blue-400",
                  },
                  ...(tooltip.point.status === "Y"
                    ? [
                        {
                          label: "Rejected",
                          val: "Y",
                          color: "text-red-400",
                        },
                        {
                          label: "Reason",
                          val: tooltip.point.description || "N/A",
                          color: "text-red-300",
                        },
                      ]
                    : []),
                ].map((item) => (
                  <div key={item.label} className="flex flex-col">
                    <span className="text-[9px] font-bold text-slate-500 uppercase">
                      {item.label}
                    </span>
                    <span
                      className={`text-xs font-bold font-mono ${item.color}`}
                    >
                      {item.val}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Middle Control Panel */}
      <div className=" flex flex-col w-50 gap-4 bg-slate-900 border-l border-slate-800 p-2">
        <div className="flex items-center justify-center gap-2">
          <span className="text-blue-500 font-semibold text-md font-mono">
            X: {pos.x}
          </span>
          <span className="text-blue-500 font-semibold text-md font-mono">
            Y: {pos.y}
          </span>
        </div>
        {dataPoints.length > 0 && (
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={() => {
                setSelectedRows(new Set([0]));
                setActiveIdx(0);
                setLastClicked(0);
              }}
              className="bg-transparent text-slate-400 hover:text-slate-200 hover:bg-blue-800/50 border border-blue-700 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1"
              title="Go to First Point"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="19 20 9 12 19 4 19 20"></polygon>
                <line x1="5" y1="19" x2="5" y2="5"></line>
              </svg>
            </button>
            <button
              onClick={() => onNavPoint("left")}
              className="bg-transparent text-slate-400 hover:text-slate-200 hover:bg-blue-800/50 border border-blue-700 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1"
              title="Go to Previous Point"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <button
              onClick={() => onNavPoint("right")}
              className="bg-transparent text-slate-400 hover:text-slate-200 hover:bg-blue-800/50 border border-blue-700 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1"
              title="Go to Next Point"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
            <button
              onClick={() => {
                const lastIdx = dataPoints.length - 1;
                setSelectedRows(new Set([lastIdx]));
                setActiveIdx(lastIdx);
                setLastClicked(lastIdx);
              }}
              className="bg-transparent text-slate-400 hover:text-slate-200 hover:bg-blue-800/50 border border-blue-700 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1"
              title="Go to Last Point"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="5 4 15 12 5 20 5 4"></polygon>
                <line x1="19" y1="5" x2="19" y2="19"></line>
              </svg>
            </button>
          </div>
        )}
      </div>
      {/* ── RIGHT SIDE: THE INTELLIGENCE PANEL ── */}
      <div className="w-[340px] bg-slate-900 border-l border-slate-800 flex flex-col p-4 overflow-y-auto scrollbar-hide space-y-6">
        {applicantInfo && (
          <section className="space-y-3 animate-in fade-in slide-in-from-right-4 duration-500">
            <SectionHeader
              title="Applicant Info"
              icon={<Layers size={14} />}
              isOpen={isApplicantInfoOpen}
              setIsOpen={setIsApplicantInfoOpen}
            />
            {isApplicantInfoOpen && (
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 shadow-lg">
                <div className="flex justify-between items-start border-b border-slate-900 pb-3">
                  <div>
                    <div className="text-[8px] text-slate-500 font-bold uppercase">
                      Name
                    </div>
                    <div className="text-white font-bold text-sm tracking-wide mt-0.5">
                      {applicantInfo.name}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[8px] text-slate-500 font-bold uppercase">
                      Category
                    </div>
                    <div className="bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded text-[10px] font-bold mt-1">
                      {applicantInfo.category}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="text-[8px] text-slate-500 font-bold uppercase">
                        Appl No
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="text-slate-300 font-mono text-xs mt-0.5">
                        {applicantInfo.applNo}
                      </div>
                      <div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation(); // Prevent event from bubbling up to parent elements
                            handleCopy(
                              applicantInfo.applNo,
                              `Copied: ${applicantInfo.applNo}`,
                            );
                          }}
                          className="text-slate-500 hover:text-indigo-300 transition-colors"
                          title="Copy Applicant Number"
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[8px] text-slate-500 font-bold uppercase">
                      Test Date
                    </div>
                    <div className="text-slate-300 font-mono text-xs mt-0.5">
                      {applicantInfo.testDate}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Header Stats */}
        <section className="space-y-3">
          <SectionHeader
            title="Stats"
            icon={<Layers size={14} />}
            isOpen={isStatsOpen}
            setIsOpen={setIsStatsOpen}
          />
          {isStatsOpen && (
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
                <div className="text-[8px] text-slate-500 font-bold uppercase">
                  Total Points
                </div>
                <div className="text-white font-mono text-lg">
                  {dataPoints.length}
                </div>
              </div>
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
                <div className="text-[8px] text-slate-500 font-bold uppercase">
                  Filtered
                </div>
                <div className="text-emerald-400 font-mono text-lg">
                  {filteredCount}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* MAIN INSPECTOR: Priority to Active Click, Fallback to Hover */}
        <section className="space-y-4">
          <SectionHeader
            title="Object Inspector"
            icon={<Layers size={14} />}
            isOpen={isInspectorOpen}
            setIsOpen={setIsInspectorOpen}
          />

          {isInspectorOpen && (
            <>
              {activePoint || (tooltip.visible && tooltip.point) ? (
                (() => {
                  const p = activePoint || tooltip.point!;
                  const dims = getDims(p);
                  return (
                    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                      {/* 1. Primary Identity Card */}
                      <div className="bg-indigo-600 p-4 rounded-xl shadow-lg shadow-indigo-500/10">
                        <div className="flex justify-between items-center mb-2">
                          <span className="text-[10px] font-black text-indigo-100 uppercase">
                            Detection ID
                          </span>
                          <span className="bg-white/20 text-white px-2 py-0.5 rounded text-[10px] font-mono">
                            {p.source.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-2xl font-mono font-bold text-white tracking-tighter">
                          #{dataPoints.indexOf(p)}
                        </div>
                      </div>
                      {/* 2. Temporal Data (Time) */}
                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                        <div className="text-[9px] font-bold text-slate-500 uppercase border-b border-slate-900 pb-2">
                          Timing & Confidence
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <div className="text-[8px] text-slate-500">
                              FRAME
                            </div>
                            <div className="text-amber-500 font-mono text-sm">
                              {p.frameNumber}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] text-slate-500">
                              CONFIDENCE
                            </div>
                            <div className="text-blue-400 font-mono text-sm">
                              {(p.confidence * 100).toFixed(2)}%
                            </div>
                          </div>
                          <div className="col-span-2">
                            <div className="text-[8px] text-slate-500">
                              RELATIVE TIME
                            </div>
                            <div className="text-slate-300 font-mono text-sm">
                              +{p.relativeTime?.toFixed(4)} s
                            </div>
                          </div>
                          <div className="col-span-2">
                            <div className="text-[8px] text-slate-500">
                              TIMESTAMP
                            </div>
                            <div className="text-slate-400 font-mono text-xs">
                              {p.timestamp}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 3. Geometry & Area */}
                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                        <div className="text-[12px] font-bold text-slate-500 uppercase border-b border-slate-900 pb-2">
                          OBJECT INFORMATION
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          {/* BB WIDTH / HEIGHT */}
                          <div>
                            <div className="text-[12px] text-slate-500">
                              BB WIDTH / HEIGHT
                            </div>
                            <div className="text-white font-mono text-sm">
                              {dims.w} × {dims.h}{" "}
                              <span className="text-[12px] opacity-40">px</span>
                            </div>
                          </div>

                          {/* DET. CENTRE */}
                          <div>
                            <div className="text-[12px] text-slate-500">
                              DET. CENTRE
                            </div>
                            <div className="text-slate-300 font-mono text-sm">
                              ({Math.round(p.center.x)},{" "}
                              {Math.round(p.center.y)})
                            </div>
                          </div>

                          {/* BB AREA */}
                          <div>
                            <div className="text-[12px] text-slate-500">
                              BB AREA
                            </div>
                            <div className="text-slate-300 font-mono text-sm">
                              {(dims.w * dims.h).toLocaleString()}{" "}
                              <span className="text-[9px] opacity-40">px²</span>
                            </div>
                          </div>

                          {/* MASK AREA */}
                          <div>
                            <div className="text-[12px] text-slate-500">
                              MASK AREA
                            </div>
                            <div className="text-emerald-400 font-mono text-sm">
                              {(p.area || 0).toLocaleString()}{" "}
                              <span className="text-[9px] opacity-40">px²</span>
                            </div>
                          </div>
                        </div>

                        {/* BOUNDING BOX */}
                        <div className="mt-2 pt-2 border-t border-slate-900">
                          <div className="text-[9px] text-slate-500">BBOX</div>

                          <div className="text-slate-400 font-mono text-[10px]">
                            (x1, y1) ⇾ ({Math.round(p.bbox?.x1)},{" "}
                            {Math.round(p.bbox?.y1)})
                            <span className="mx-2 text-slate-700">⎹</span>
                            (x1, y2) ⇾ ({Math.round(p.bbox?.x2)},{" "}
                            {Math.round(p.bbox?.y2)})
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="bg-slate-950/40 border-2 border-dashed border-slate-800 p-10 rounded-2xl text-center">
                  <div className="text-slate-600 text-xs font-bold uppercase tracking-widest leading-relaxed">
                    Select or hover <br /> a point to view <br /> full telemetry
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Section 3: Legend */}
        <section className="space-y-3 pt-4 border-t border-slate-800">
          <SectionHeader
            title="Legend"
            icon={<Layers size={14} />}
            isOpen={isLegendOpen}
            setIsOpen={setIsLegendOpen}
          />
          {isLegendOpen && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-[10px] text-slate-400 font-bold">
                  STATUS: N (Accepted)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-red-600" />
                <span className="text-[10px] text-slate-400 font-bold">
                  STATUS: Y (Rejected)
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

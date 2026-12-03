import type { JSX } from "react";
import type {
  DataPoint,
  LineSegment,
  Stats,
} from "../services/Cordicate-service";
import { SegmentsTab } from "./tabs/SegmentsTab";
import { DataInputTab } from "./tabs/DataInputTab";
import { GridTab } from "./tabs/GridTab";
import { AddPointTab } from "./tabs/AddPointTab";
import { LiveLogTab } from "./tabs/LiveLogTab";

type Tab = "segments" | "data" | "grid" | "add" | "live";

interface Props {
  /* tab state */
  activeTab: Tab;
  setActiveTab: (t: Tab) => void;

  /* data */
  dataPoints: DataPoint[];
  filteredPoints: DataPoint[];
  lineSegments: LineSegment[];
  stats: Stats | null;

  /* segments tab */
  segInput: string;
  setSegInput: (v: string) => void;
  showSegments: boolean;
  setShowSegments: (v: boolean) => void;
  onPlotSegments: () => void;
  onClearSegments: () => void;

  /* data input tab */
  dataInput: string;
  setDataInput: (v: string) => void;
  onPlotData: () => void;
  onClearData: () => void;

  /* grid tab */
  selectedRows: Set<number>;
  setSelectedRows: React.Dispatch<React.SetStateAction<Set<number>>>;
  activeIdx: number;
  prevActiveIdx: number;
  setActiveIdx: (i: number) => void;
  lastClicked: number;
  setLastClicked: (i: number) => void;
  confMin: number;
  confMax: number;
  areaMin: number;
  areaMax: number;
  areaAbsMax: number;
  showOnlyRejected: boolean;
  manualPoints?: import("../services/Cordicate-service").ManualPoint[];
  manualLines?: import("../services/Cordicate-service").ManualLine[];
  setManualPoints?: (
    pts: import("../services/Cordicate-service").ManualPoint[],
  ) => void;
  setManualLines?: (
    lines: import("../services/Cordicate-service").ManualLine[],
  ) => void;
  history: any[];
  historyIndex: number;
  setHistory: (history: any[]) => void;
  setHistoryIndex: (index: number) => void;
  logLines: string[];
  resetCanvasLastPointRef: React.RefObject<(() => void) | null>;
  cameraIp: string;
}

export function BottomPanel(props: Props): JSX.Element {
  const {
    activeTab,
    setActiveTab,
    dataPoints,
    filteredPoints,
    lineSegments,
    stats,
    segInput,
    setSegInput,
    showSegments,
    setShowSegments,
    onPlotSegments,
    onClearSegments,
    dataInput,
    setDataInput,
    onPlotData,
    onClearData,
    selectedRows,
    setSelectedRows,
    activeIdx,
    setActiveIdx,
    prevActiveIdx,
    lastClicked,
    setLastClicked,
    confMin,
    confMax,
    areaMin,
    areaMax,
    areaAbsMax,
    showOnlyRejected,
    logLines,
    cameraIp,
  } = props;
  const {
    manualPoints,
    manualLines,
    setManualPoints,
    setManualLines,
    history,
    historyIndex,
    setHistory,
    setHistoryIndex,
    resetCanvasLastPointRef,
  } = props as any;

  let tabs: [Tab, string][] = [
    ["segments", "📐 Segments"],
    ["data", "📋 Data Input"],
    ["grid", `📊 Grid${dataPoints.length ? ` · ${dataPoints.length}` : ""}`],
    ["add", `➕ Add`],
    ["live", `🔴 Live Log`],
  ];

  // console.log(`Camera IP: ${cameraIp}`); // Debugging line to check the value of cameraIp

  // Only show segments tab if the camera is 'main'
  // if (cameraIp !== 'main') {
  //   tabs = tabs.filter(tab => tab[0] !== 'segments');
  // }

  return (
    <div className="flex-1 flex flex-col border-t-[1.5px] border-slate-200 bg-slate-50 min-h-0">
      {/* Tab bar */}
      <div className="flex shrink-0 items-center bg-white border-b-[1.5px] border-slate-200 pl-1">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            className={`cp-tab ${activeTab === key ? "on" : ""}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "segments" && (
        <SegmentsTab
          cameraIp={cameraIp}
          segInput={segInput}
          setSegInput={setSegInput}
          lineSegments={lineSegments}
          showSegments={showSegments}
          setShowSegments={setShowSegments}
          onPlot={onPlotSegments}
          onClear={onClearSegments}
        />
      )}

      {activeTab === "data" && (
        <DataInputTab
          dataInput={dataInput}
          setDataInput={setDataInput}
          onPlot={onPlotData}
          onClear={onClearData}
          stats={stats}
        />
      )}

      {activeTab === "grid" && (
        <GridTab
          dataPoints={dataPoints}
          filteredPoints={filteredPoints}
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
        />
      )}
      {activeTab === "add" && (
        <AddPointTab
          manualPoints={manualPoints}
          manualLines={manualLines}
          setManualPoints={setManualPoints}
          setManualLines={setManualLines}
          history={history}
          historyIndex={historyIndex}
          setHistory={setHistory}
          setHistoryIndex={setHistoryIndex}
          resetLastPointRef={resetCanvasLastPointRef}
        />
      )}
      {activeTab === "live" && (
        <LiveLogTab
          dataPoints={dataPoints}
          logLines={logLines}
          activeIdx={activeIdx}
          setActiveIdx={setActiveIdx}
          prevActiveIdx={prevActiveIdx}
        />
      )}
    </div>
  );
}

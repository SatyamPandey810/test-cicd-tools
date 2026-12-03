import { useState, type JSX, useEffect, useRef } from "react";
import type { ManualLine, ManualPoint } from "../../services/Cordicate-service";
import {
  // Trash2,
  // Plus,
  // Info,
  // Eye,
  Camera,
  Copy,
  // X,
  // Undo,
  // Redo,
  Undo,
} from "lucide-react";
import toast from "react-hot-toast";

interface Props {
  manualPoints?: ManualPoint[];
  manualLines?: ManualLine[];
  setManualPoints?: (
    updater: (pts: ManualPoint[] | undefined) => ManualPoint[],
  ) => void;
  setManualLines?: (
    updater: (lines: ManualLine[] | undefined) => ManualLine[],
  ) => void;
  history: { points: ManualPoint[]; lines: ManualLine[] }[];
  historyIndex: number;
  setHistory: (
    history: { points: ManualPoint[]; lines: ManualLine[] }[],
  ) => void;
  setHistoryIndex: (index: number) => void;
  resetLastPointRef?: React.RefObject<(() => void) | null>;
}

const CLAMP_X = (v: number) => Math.max(0, Math.min(1200, Math.round(v)));
const CLAMP_Y = (v: number) => Math.max(0, Math.min(500, Math.round(v)));

export function AddPointTab({
  manualPoints: manualPointsProp,
  setManualPoints,
  setManualLines,
  // history,
  resetLastPointRef,
  // historyIndex,
  // setHistory,
  // setHistoryIndex,
}: Props): JSX.Element {
  const manualPoints = manualPointsProp || [];

  const [hoveredLineIndex, setHoveredLineIndex] = useState<number | null>(null);
  const lineCaptureCounterRef = useRef(1);


  // Load from localStorage on mount
  useEffect(() => {
    const savedPointCoords = localStorage.getItem("capturedPointCoords");
    if (savedPointCoords) {
      setCapturedPointCoords(savedPointCoords);
      handlePointInputChange(savedPointCoords); // Re-apply to canvas
    }
    const savedLineCoords = localStorage.getItem("capturedLineCoords");
    if (savedLineCoords) {
      setCapturedLineCoords(savedLineCoords);
      handleLineInputChange(savedLineCoords); // Re-apply to canvas
      const lineMatches = savedLineCoords.match(/Line \d+:/g);
      if (lineMatches) {
        lineCaptureCounterRef.current = lineMatches.length + 1;
      }
    }
  }, []);

  // Save to localStorage whenever coords change
 
  const [capturedPointCoords, setCapturedPointCoords] = useState("");
  const [capturedLineCoords, setCapturedLineCoords] = useState("");
  useEffect(() => { localStorage.setItem("capturedPointCoords", capturedPointCoords); }, [capturedPointCoords]);
  useEffect(() => {
    localStorage.setItem("capturedLineCoords", capturedLineCoords);
    handleLineInputChange(capturedLineCoords);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturedLineCoords, hoveredLineIndex]);

  const makeId = () =>
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const handlePointInputChange = (text: string) => {
    setCapturedPointCoords(text);
    const matches = [...text.matchAll(/\(?\s*([+-]?\d+)\s*,\s*([+-]?\d+)\s*\)?/g)];
    const newPoints = matches.map((m) => ({
      id: makeId() + Math.random().toString(36).slice(2, 6),
      x: CLAMP_X(Number(m[1])),
      y: CLAMP_Y(Number(m[2])),
      color: "#0003cd",
      visible: true,
    }));
    setManualPoints?.(() => newPoints);
  };

  const handleLineInputChange = (text: string) => {
    const newLines: ManualLine[] = [];

    const allLinesText = text.split('\n');

    allLinesText.forEach((lineText, index) => {
      const isHovered = index === hoveredLineIndex;
      if (!lineText.trim()) return;      
      const polylineMatches = [...lineText.matchAll(/\[\[(.*?)\]\]/gs)];
      polylineMatches.forEach((match) => {
      const pointsStr = match[1];
      const pointMatches = [
        ...pointsStr.matchAll(/\(\s*([+-]?\d+)\s*,\s*([+-]?\d+)\s*\)/g),
      ];

      if (pointMatches.length > 1) {
        for (let i = 0; i < pointMatches.length - 1; i++) {
          const p1 = pointMatches[i];
          const p2 = pointMatches[i + 1];
          if (p1 && p2) {
            if (
              p1.length === 3 &&
              p2.length === 3
            ) {
              newLines.push({
                id: makeId(),
                x1: CLAMP_X(Number(p1[1])),
                y1: CLAMP_Y(Number(p1[2])),
                x2: CLAMP_X(Number(p2[1])),
                y2: CLAMP_Y(Number(p2[2])),
                color: isHovered ? "#facc15" : "#a20480", // Highlight with yellow
                visible: true,
              });
            }
          }
        }
      }
    });
    });

    setManualLines?.(() => newLines);
  };

  const handleSingleLineChange = (newText: string, index: number) => {
    const allLines = capturedLineCoords.split('\n');
    allLines[index] = newText;
    const newFullText = allLines.join('\n');
    // This will trigger the useEffect that calls handleLineInputChange
    setCapturedLineCoords(newFullText);
  };

  const handleCapturePoints = () => {
    const coordsString = manualPoints
      .map((point) => `(${Math.round(point.x)}, ${Math.round(point.y)})`)
      .join(", ");

    // Format as [(x1,y1), (x2,y2), ...]
    const formattedOutput = `[${coordsString}]`;

    setCapturedPointCoords(formattedOutput);

    if (coordsString) {
      setCapturedPointCoords((prev) =>
        prev ? `${prev}\n${coordsString}` : coordsString,
      );
      navigator.clipboard
        .writeText(coordsString)
        .then(() => toast.success("Point coordinates copied to clipboard!"));
    } else {
      toast.error("No points to capture.");
    }
  };

  const handleCaptureLines = () => {
    if (manualPoints.length > 1) {
      const capturedPoints = manualPoints
        .map((point) => `(${Math.round(point.x)}, ${Math.round(point.y)})`)
        .join(", ");

      const newCapture = `Line ${lineCaptureCounterRef.current}: [[${capturedPoints}]]`;
      lineCaptureCounterRef.current++;
      const newFullText = capturedLineCoords
        ? `${capturedLineCoords}\n${newCapture}`
        : newCapture;

      // Clear the points from the current drawing
      setManualPoints?.(() => []);
      resetLastPointRef?.current?.();

      // Update the textarea and re-parse all lines to be drawn on the canvas
      setCapturedLineCoords(newFullText);

      toast.success(`Line captured!`);
    } else {
      toast.error("Not enough points to form a line.");
    }
  };

  const handleClearAll = () => {
    setCapturedPointCoords("");
    setCapturedLineCoords("");
    localStorage.removeItem("capturedPointCoords");
    localStorage.removeItem("capturedLineCoords");
    setManualPoints?.(() => []);
    setManualLines?.(() => []); // This will clear lines on canvas
    lineCaptureCounterRef.current = 1;
    resetLastPointRef?.current?.();
  };

  const handleUndoLastLine = () => {
    // This will remove the last line segment and the last point added.
    setManualLines?.((prev = []) => prev.slice(0, -1));
    setManualPoints?.((prev = []) => prev.slice(0, -1));
  };

  return (
    <div className="grid grid-cols-1 h-full w-full gap-6 p-4 bg-slate-900 text-slate-200 overflow-y-auto">
      {/* CAPTURE SECTION */}
      <div className="flex flex-col gap-4 flex-1">
        {/* CAPTURE SECTION */}
        <div className="flex flex-col gap-4">
          <div className="flex gap-4 items-center">
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Camera size={16} /> Capture Coordinates
            </h3>
            <button
              className="bg-rose-500 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 justify-center"
              onClick={handleUndoLastLine}
            >
              <Undo size={14} /> Undo
            </button>
          <button
            className="bg-red-500 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 justify-center"
            onClick={handleClearAll}
          >
            Clear All
          </button>
          </div>
          <div className="flex flex-wrap w-full gap-4">
            {/* Point Capture */}
            <div className="bg-slate-800 p-4 h-[280px] rounded-xl shadow-sm border border-slate-700 flex flex-col flex-1 min-w-[250px]">
              <div className="flex gap-2 mb-2">
                <button
                  className="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 w-full justify-center"
                  onClick={handleCapturePoints}
                >
                  <Camera size={14} /> Capture Points
                </button>
                
                <button
                  className="bg-slate-700 hover:bg-slate-600 text-white p-2 rounded-lg"
                  onClick={() => {
                    const allPoints = capturedPointCoords.matchAll(/\(\s*([+-]?\d+)\s*,\s*([+-]?\d+)\s*\)/g);
                    const extractedPoints: string[] = [];
                    for (const match of allPoints) {
                      if (match[1] && match[2]) {
                        extractedPoints.push(`(${match[1]},${match[2]})`);
                      }
                    }
                    const finalOutput = `[${extractedPoints.join(',')}]`;
                    navigator.clipboard
                      .writeText(finalOutput)
                      .then(() => toast.success("Copied all points!"));
                  }}
                  title="Copy All Captured Points"
                >
                  <Copy size={14} />
                </button>
              </div>
              <textarea
                className="flex-1 w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-sm text-slate-300 outline-none placeholder-slate-500 font-mono focus:ring-2 focus:ring-indigo-500"
                placeholder="Point coords... e.g. (100, 200)"
                value={capturedPointCoords}
                onChange={(e) => handlePointInputChange(e.target.value)}
              />
            </div>
            {/* Line Capture */}
            <div className="bg-slate-800 p-4 rounded-xl shadow-sm border border-slate-700 flex flex-col flex-1 min-w-[250px]">
              <div className="flex gap-2 mb-2">
                <button
                  className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 w-full justify-center"
                  onClick={handleCaptureLines}
                >
                  <Camera size={14} /> Capture Lines
                </button>
               <button
                  className="bg-slate-700 hover:bg-slate-600 text-white p-2 rounded-lg"
                      onClick={() => {
                        const allLines = capturedLineCoords.split('\n');
                        const formattedLines: string[] = [];
                        allLines.forEach(line => {
                          const match = line.match(/\[\[(.*?)\]\]/);
                          if (match && match[1]) {
                            formattedLines.push(`[${match[1]}]`);
                          }
                        });
                        const finalOutput = `[${formattedLines.join(',')}]`;
                        navigator.clipboard.writeText(finalOutput).then(() => toast.success("Copied all lines!"));
                      }}
                      title="Copy All Lines"
                    >
                      <Copy size={12} /> 
                    </button>
              </div>
              <div className="flex-1 w-full bg-gray-900 border border-slate-700  rounded-lg text-xs text-slate-300 outline-none placeholder-slate-500 font-mono focus-within:ring-2 focus-within:ring-emerald-500 overflow-y-auto custom-scrollbar">
                {capturedLineCoords.split('\n').map((line, index) => (
                  <div
                    key={index}
                    onMouseEnter={() => setHoveredLineIndex(index)}
                    onMouseLeave={() => setHoveredLineIndex(null)}
                    className={`group relative border-b border-slate-800 last:border-b-0 overflow-y-auto transition-colors duration-150 ${
                      hoveredLineIndex === index ? 'bg-emerald-900/50' : ''
                    }`}
                  >
                    <textarea
                      value={line}
                      onChange={(e) => handleSingleLineChange(e.target.value, index)}
                      rows={line.split('\n').length || 1}
                      className="w-full bg-transparent outline-none resize-none h-[50px] text-xs font-mono text-slate-300 placeholder-slate-500 p-2 pr-10"
                      placeholder="e.g., Line 1: [[(100, 200), (300, 400)]]"
                    />
                    <button
                      className="absolute top-2 right-2 bg-slate-700 hover:bg-slate-600 text-white p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() =>
                        {
                          const match = line.match(/\[\[(.*?)\]\]/);
                          if (match && match[1]) {
                            navigator.clipboard
                              .writeText(`[${match[1]}]`) // Format as [(x1,y1), (x2,y2)]
                              .then(() => toast.success("Line Copied!"));
                          } else {
                            toast.error("Could not parse line for copying.");
                          }
                        }
                      }
                      title="Copy Line"
                    >
                      <Copy size={12} />
                    </button>
                    
                  </div>
                ))}
                {capturedLineCoords.length === 0 && (
                  <div className="p-4 text-slate-500 italic">
                    Draw on the canvas and click "Capture Lines" to start.
                  </div>
                )}
              </div>
            </div>
            
            </div>
          </div>
        </div>
      </div>
  );
}

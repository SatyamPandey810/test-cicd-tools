import { useMemo, type ReactElement } from "react";
import type { DataPoint } from "../../services/Cordicate-service";
import { FileText } from "lucide-react";

interface Props {
  logLines: string[];
  dataPoints: DataPoint[];
}

export function RawLogTab({ logLines, dataPoints }: Props): ReactElement {
  // console.log("rowLog : --", logLines, "dataPoints : --", dataPoints);
  const frameToTimestamp = useMemo(() => {
    const map = new Map<string, string>();
    dataPoints.forEach(p => {
      map.set(p.frameNumber, p.timestamp);
    });
    return map;
  }, [dataPoints]);

  const getFrameFromLine = (line: string): number | null => {
    const match = line.match(/FRAME NO:\s*(\d+)/) || line.match(/\[\([^)]+\,\s*(\d+)\)\]/);
    return match ? parseInt(match[1], 10) : null;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 bg-slate-950 text-slate-400 font-mono text-xs custom-scrollbar">
      <pre className="whitespace-pre-wrap break-all">
        {logLines.length > 0 ? (
          logLines.map((line, i) => {
            const frame = getFrameFromLine(line);
            const timestamp = frame ? frameToTimestamp.get(String(frame)) : null;
            return (
              <div
                key={i}
                className="flex gap-4 hover:bg-slate-800/50 px-2 py-1 -mx-2 rounded transition-colors w-full"
              >
                <span className="text-slate-600 select-none text-right w-10 shrink-0">
                  {i + 1}
                </span>
                <span className="flex-1 whitespace-pre-wrap break-all overflow-hidden">
                  {timestamp && <span className="text-cyan-400 mr-2">[{timestamp}]</span>}
                  {line}
                </span>
              </div>
            );
          })
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-600">
            <FileText className="w-16 h-16 mb-4 opacity-50" />
            <h3 className="text-lg font-semibold">No Logs Available</h3>
            <p className="text-sm">Raw logs for this test will appear here.</p>
          </div>
        )}
      </pre>
    </div>
  );
}
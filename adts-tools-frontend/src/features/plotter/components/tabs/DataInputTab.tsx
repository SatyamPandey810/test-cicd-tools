import type { JSX } from "react";
import type { Stats } from "../../services/Cordicate-service";
interface Props {
  dataInput: string;
  setDataInput: (v: string) => void;
  onPlot: () => void;
  onClear: () => void;
  stats: Stats | null;
}

export function DataInputTab({
  dataInput, setDataInput, onPlot, onClear, stats,
}: Props): JSX.Element {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between py-1.5 px-3.5 shrink-0 bg-white border-b border-slate-100">
        <span className="text-[10px] font-bold text-slate-400 tracking-[0.07em] font-mono">
          PIPE-DELIMITED TABLE
        </span>
        <div className="flex gap-1.5">
          <button className="btn btn-s" onClick={onPlot}>▶ Plot Data</button>
          <button
            className="btn btn-d disabled:opacity-45"
            onClick={onClear}
            disabled={!dataInput.trim()}
          >
            🗑 Clear
          </button>
        </div>
      </div>

      {/* Body: textarea + stats */}
      <div className="flex flex-1 min-h-0">
        <textarea
          className="cp-ta flex-1 rounded-none border-0 border-r-[1.5px] border-slate-100 bg-slate-50 text-[#476185]"
          value={dataInput}
          onChange={(e) => setDataInput(e.target.value)}
          placeholder="| # | FRAME NO | TIMESTAMP | REJECTED | CENTRE | BOUNDING BOX | CONFIDENCE | CLASS ID | SOURCE | MASK AREA | REJECT REASON |"
        />

        {/* Stats panel */}
        <div className="w-[300px] p-1.5 overflow-y-auto shrink-0 bg-[#033545] border-l border-slate-100">
          <div className="text-[13px] font-black text-slate-400 tracking-[0.07em] mb-2.5 font-mono">
            STATISTICS
          </div>

          {stats ? (
            <>
              <StatBlock
                rows={[
                  ["Shown", `${stats.shown}/${stats.total}`, "#2563eb"],
                  ["Accepted", stats.acc, "#15803d"],
                  ["Rejected", stats.rej, "#b91c1c"],
                ]}
              />
              <StatBlock
                rows={[
                  ["Avg Conf", stats.avg, "#7c3aed"],
                  ["Min Conf", stats.mn, "#0369a1"],
                  ["Max Conf", stats.mx, "#0369a1"],
                ]}
              />
              <div className="text-xs text-slate-400 leading-[1.7] font-mono">
                <div>{stats.t0}</div>
                <div className="text-slate-200">↓</div>
                <div>{stats.t1}</div>
              </div>
            </>
          ) : (
            <div className="text-[11px] text-slate-300 italic">No data loaded</div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatBlock({
  rows,
}: {
  rows: [string, string | number, string][];
}): JSX.Element {
  return (
    <div className="bg-slate-50 border-[1.5px] border-slate-200 rounded-lg py-2 px-2.5 mb-2">
      {rows.map(([k, v, c]) => (
        <div key={k} className="flex justify-between text-[11px] py-0.5">
          <span className="text-slate-400 font-medium">{k}</span>
          <span className="font-bold font-mono" style={{ color: c }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

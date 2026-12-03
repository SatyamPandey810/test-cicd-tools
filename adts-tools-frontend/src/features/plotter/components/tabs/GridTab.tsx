import {
  useRef,
  useEffect,
  useCallback,
  useState,
  type JSX,
} from "react";
import type { DataPoint } from "../../services/Cordicate-service";

interface Props {
  dataPoints: DataPoint[];
  filteredPoints: DataPoint[];
  selectedRows: Set<number>;
  setSelectedRows: React.Dispatch<React.SetStateAction<Set<number>>>;
  activeIdx: number;
  setActiveIdx: (i: number) => void;
  lastClicked: number;
  setLastClicked: (i: number) => void;
  confMin: number;
  confMax: number;
  areaMin: number;
  areaMax: number;
  areaAbsMax: number;
  showOnlyRejected: boolean;
}

export function GridTab({
  dataPoints,
  filteredPoints,
  selectedRows,
  setSelectedRows,
  activeIdx,
  setActiveIdx,
  lastClicked,
  setLastClicked,
  confMin,
  confMax,
  areaMin,
  areaMax,
  areaAbsMax,
  showOnlyRejected,
}: Props): JSX.Element {
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const searchFilter = useCallback((p: DataPoint) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    const bboxStr = p.bbox ? `[${p.bbox.x1},${p.bbox.y1},${p.bbox.x2},${p.bbox.y2}]` : "";
    const searchable = [
      p.frameNumber,
      p.timestamp,
      p.center.x,
      p.center.y,
      bboxStr,
      p.confidence.toFixed(4),
      p.classId,
      p.source,
      p.area,
      p.status === "Y" ? "YES" : "NO",
      p.description
    ].join(" ").toLowerCase();
    
    return searchable.includes(term);
  }, [searchTerm]);

  /* Auto-scroll to active row */
  useEffect(() => {
    if (activeIdx >= 0 && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [activeIdx]);

  /* Keyboard navigation */
  const handleKeyNavigation = useCallback(
    (e: KeyboardEvent) => {
      if (!dataPoints.length) return;

      let nextIdx = activeIdx;

      switch (e.key) {
        case "ArrowDown":
        case "ArrowRight":
          e.preventDefault();
          for (let i = activeIdx + 1; i < dataPoints.length; i++) {
            if (searchFilter(dataPoints[i])) {
              nextIdx = i;
              break;
            }
          }
          break;

        case "ArrowUp":
        case "ArrowLeft":
          e.preventDefault();
          for (let i = activeIdx - 1; i >= 0; i--) {
            if (searchFilter(dataPoints[i])) {
              nextIdx = i;
              break;
            }
          }
          break;

        default:
          return;
      }

      if (nextIdx !== activeIdx) {
        setActiveIdx(nextIdx);
        setSelectedRows(new Set([nextIdx]));
        setLastClicked(nextIdx);
      }
    },
    [
      activeIdx,
      dataPoints,
      setActiveIdx,
      setSelectedRows,
      setLastClicked,
      searchFilter
    ]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyNavigation);

    return () => {
      window.removeEventListener("keydown", handleKeyNavigation);
    };
  }, [handleKeyNavigation]);
  
  const renderedPoints = dataPoints
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => searchFilter(p));

  const selSize = selectedRows.size;

  const allChecked =
    renderedPoints.length > 0 &&
    renderedPoints.every((rp) => selectedRows.has(rp.idx));

  const someChecked =
    selSize > 0 && !allChecked;

  const toggleSelectAll = (checked: boolean) =>
    setSelectedRows(
      checked
        ? new Set(renderedPoints.map((rp) => rp.idx))
        : new Set()
    );

  const handleRowClick = (
    e: React.MouseEvent<HTMLTableRowElement>,
    idx: number
  ) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);

      if (e.shiftKey && lastClicked !== -1) {
        const lo = Math.min(lastClicked, idx);
        const hi = Math.max(lastClicked, idx);

        if (!e.ctrlKey && !e.metaKey) {
          next.clear();
        }

        for (let i = lo; i <= hi; i++) {
          next.add(i);
        }
      } else if (e.ctrlKey || e.metaKey) {
        next.has(idx)
          ? next.delete(idx)
          : next.add(idx);
      } else {
        next.clear();
        next.add(idx);
      }

      return next;
    });

    setLastClicked(idx);
    setActiveIdx(idx);
  };

  const isInRange = (p: DataPoint) =>
    p.confidence >= confMin &&
    p.confidence <= confMax &&
    (areaAbsMax === 0 ||
      p.area === null ||
      (p.area >= areaMin &&
        p.area <= areaMax)) &&
    (!showOnlyRejected || p.status === "Y");

  const highlightText = (text: string | number | null | undefined) => {
    if (text == null) return "—";
    const str = String(text);
    if (!searchTerm) return str;
    
    const idx = str.toLowerCase().indexOf(searchTerm.toLowerCase());
    if (idx === -1) return str;
    
    return (
      <>
        {str.substring(0, idx)}
        <mark className="bg-orange-300 text-slate-900 rounded-sm px-0.5 font-bold">
          {str.substring(idx, idx + searchTerm.length)}
        </mark>
        {str.substring(idx + searchTerm.length)}
      </>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Header */}
      <div className="flex items-center gap-2 py-1.5 px-3 shrink-0 bg-white border-b border-slate-100">
        <button
          className="btn btn-g text-[10px]"
          onClick={() =>
            setSelectedRows(new Set())
          }
        >
          ✕ Clear
        </button>

        <button
          className="btn btn-p text-[10px]"
          onClick={() => toggleSelectAll(true)}
        >
          ☑ All
        </button>

        

        {/* Confidence */}
        <div
          className="inline-flex items-center gap-1 py-[3px] px-[9px] bg-slate-50 border-[1.5px] border-slate-200 rounded-md font-mono text-[10px]"
        >
          <span className="text-slate-400">conf</span>

          <span className="text-blue-600 font-bold">
            {confMin.toFixed(2)}
          </span>

          <span className="text-slate-300">–</span>

          <span className="text-sky-500 font-bold">
            {confMax.toFixed(2)}
          </span>
        </div>

        {/* Area */}
        {areaAbsMax > 0 && (
          <div
            className="inline-flex items-center gap-1 py-[3px] px-[9px] bg-green-50 border-[1.5px] border-green-200 rounded-md font-mono text-[10px]"
          >
            <span className="text-slate-400">area</span>

            <span className="text-green-700 font-bold">
              {areaMin}
            </span>

            <span className="text-slate-300">–</span>

            <span className="text-green-600 font-bold">
              {areaMax}
            </span>
          </div>
        )}

{/* Search */}
        <div className="flex items-center ml-1 border border-slate-200 rounded-md bg-slate-50 px-1.5 py-0.5">
          <svg className="w-4 h-4 text-slate-400 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="bg-transparent border-none outline-none text-[14px] w-32 focus:w-44 transition-all placeholder:text-slate-400 text-slate-700"
          />
        </div>
        {/* Rejected */}
        {showOnlyRejected && (
          <div
            className="inline-flex items-center gap-1 py-[3px] px-[9px] bg-red-50 border-[1.5px] border-red-300 rounded-md font-mono text-[10px] text-red-700 font-bold"
          >
            ✗ REJECTED ONLY
          </div>
        )}

        <span
          className="ml-auto text-[11px] text-slate-400 font-medium flex items-center gap-3"
        >
          {searchTerm && (
            <span className="text-orange-500 font-bold bg-orange-50 px-2 py-0.5 rounded-md">
              {renderedPoints.length} matches
            </span>
          )}
          <span>
            {!dataPoints.length
              ? "No data loaded"
              : selSize === 0
              ? `${filteredPoints.length} visible / ${dataPoints.length} total`
              : `${selSize} of ${dataPoints.length} selected`}
          </span>
        </span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        {!dataPoints.length ? (
          <div className="flex items-center justify-center h-full text-slate-400 text-xs italic">
            Paste data in
            <span className="text-blue-600 font-semibold mx-1">
              Data Input
            </span>
            then click ▶ Plot Data
          </div>
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 border-b-[1.5px] border-slate-200">
                <th
                  className="w-9 py-[7px] px-2.5 text-center"
                >
                  <input
                    type="checkbox"
                    checked={allChecked}
                    ref={(el) => {
                      if (el)
                        el.indeterminate =
                          someChecked;
                    }}
                    onChange={(e) =>
                      toggleSelectAll(
                        e.target.checked
                      )
                    }
                  />
                </th>

                {[
                  "Frame",
                  "Timestamp",
                  "Center",
                  "BBox",
                  "Confidence",
                  "Class",
                  "Source",
                  "Area",
                  "Rejected?",
                  "Reason",
                ].map((h) => (
                  <th
                    key={h}
                    className="py-[7px] px-2.5 text-left font-bold text-slate-500 text-[9px] tracking-[0.07em] uppercase whitespace-nowrap font-mono"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {renderedPoints.map(({ p, idx }, renderIdx) => {
                const isSel =
                  selectedRows.has(idx);

                const isActive =
                  idx === activeIdx;

                const inRange =
                  isInRange(p);

                const bboxStr = p.bbox
                  ? `[${p.bbox.x1},${p.bbox.y1},${p.bbox.x2},${p.bbox.y2}]`
                  : null;

                return (
                  <tr
                    key={idx}
                    ref={
                      idx === activeIdx
                        ? activeRowRef
                        : undefined
                    }
                    onClick={(e) =>
                      handleRowClick(
                        e,
                        idx
                      )
                    }
                    className={`border-b border-slate-100 cursor-pointer outline-none -outline-offset-2 ${
                      isActive ? 'bg-blue-50 outline-2 outline-blue-200' :
                      isSel ? 'bg-blue-100' :
                      !inRange ? '' :
                      renderIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                    } ${!inRange ? 'opacity-30' : 'opacity-100'}`}
                  >
                    <td
                      className="py-[5px] px-2.5 text-center"
                    >
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={(e) => {
                          e.stopPropagation();

                          setSelectedRows(
                            (prev) => {
                              const n =
                                new Set(
                                  prev
                                );

                              e.target.checked
                                ? n.add(idx)
                                : n.delete(idx);

                              return n;
                            }
                          );
                        }}
                        onClick={(e) =>
                          e.stopPropagation()
                        }
                      />
                    </td>

                    <td
                      className="py-[5px] px-2.5 font-semibold text-slate-900 font-mono"
                    >
                      {highlightText(p.frameNumber)}
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-500 text-[10px] whitespace-nowrap font-mono"
                    >
                      {highlightText(p.timestamp)}
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-900 whitespace-nowrap font-mono"
                    >
                      ({highlightText(p.center.x)},
                      {highlightText(p.center.y)})
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-500 text-[9.5px] whitespace-nowrap font-mono"
                    >
                      {highlightText(bboxStr)}
                    </td>

                    <td
                      className="py-[5px] px-2.5"
                    >
                      <span
                        className={`font-bold font-mono ${p.confidence < 0.5 ? 'text-amber-600' : p.confidence >= 0.8 ? 'text-blue-600' : 'text-slate-600'}`}
                      >
                        {highlightText(p.confidence.toFixed(
                          4
                        ))}
                      </span>
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-500 font-mono"
                    >
                      {highlightText(p.classId)}
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-500"
                    >
                      {highlightText(p.source)}
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-500 font-mono"
                    >
                      {highlightText(p.area)}
                    </td>

                    <td
                      className="py-[5px] px-2.5"
                    >
                      <span
                        className={
                          p.status === "Y"
                            ? "tag-y"
                            : "tag-n"
                        }
                      >
                        {highlightText(p.status === "Y"
                          ? "YES"
                          : "NO")}
                      </span>
                    </td>

                    <td
                      className="py-[5px] px-2.5 text-slate-400 max-w-[120px] overflow-hidden text-ellipsis whitespace-nowrap"
                      title={p.description}
                    >
                      {highlightText(p.description)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
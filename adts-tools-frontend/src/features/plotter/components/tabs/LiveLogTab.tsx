import { useMemo, type JSX, useRef, useEffect, useCallback } from "react";

import { FileText } from "lucide-react";

import type { DataPoint } from "../../services/Cordicate-service";

interface LiveLogTabProps {
  logLines: string[];
  activeIdx: number;
  setActiveIdx: (idx: number) => void;
  prevActiveIdx: number;
  dataPoints: DataPoint[];
}

export function LiveLogTab({
  logLines,
  activeIdx,
  setActiveIdx,
  prevActiveIdx,
  dataPoints,
}: LiveLogTabProps): JSX.Element {
  const firstHighlightedRef = useRef<HTMLDivElement | null>(null);

  const { startTimestamp, endTimestamp } = useMemo(() => {
    try {
      const saved = localStorage.getItem("adts_log_timestamp_range");

      if (saved) {
        const { t1, t2 } = JSON.parse(saved);

        if (t1 && t2) {
          return t1 < t2
            ? {
                startTimestamp: t1,
                endTimestamp: t2,
              }
            : {
                startTimestamp: t2,
                endTimestamp: t1,
              };
        }
      }
    } catch (error) {
      console.error("Failed to read timestamp range from localStorage", error);
    }

    return {
      startTimestamp: null,
      endTimestamp: null,
    };
  }, [activeIdx, prevActiveIdx, dataPoints]);

  const getTimestampFromLine = (line: string): string | null => {
    const match = line.match(/\d{2}:\d{2}:\d{2},\d{3}/);

    if (match) {
      return match[0].replace(",", ".");
    }

    return null;
  };

  const searchFilter = (point: DataPoint) => {
    return point !== undefined && point !== null;
  };

  useEffect(() => {
    if (firstHighlightedRef.current) {
      firstHighlightedRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeIdx, prevActiveIdx, startTimestamp, endTimestamp]);

  const handleKeyNavigation = useCallback(
    (e: KeyboardEvent) => {
      if (!dataPoints.length) return;

      let nextIdx = activeIdx;

      switch (e.key) {
        case "ArrowRight":
        case "ArrowDown":
          e.preventDefault();

          for (let i = activeIdx + 1; i < dataPoints.length; i++) {
            if (searchFilter(dataPoints[i])) {
              nextIdx = i;
              break;
            }
          }

          break;

        case "ArrowLeft":
        case "ArrowUp":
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
      }
    },
    [activeIdx, dataPoints, setActiveIdx],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyNavigation);

    return () => {
      window.removeEventListener("keydown", handleKeyNavigation);
    };
  }, [handleKeyNavigation]);

  // reset before render
  firstHighlightedRef.current = null;

  return (
    <pre
      className="
        flex-1
        overflow-y-auto
        bg-slate-950
        p-4
        font-mono
        text-[12px]
        text-slate-400
        custom-scrollbar
        whitespace-pre-wrap
        break-all
        relative
      "
    >
      {logLines.length === 0 && (
        <div
          className="
              absolute
              inset-0
              flex
              flex-col
              items-center
              justify-center
              text-slate-600
            "
        >
          <FileText
            className="
                w-16
                h-16
                mb-4
                opacity-50
              "
          />

          <h3 className="text-lg font-semibold">No Logs Available</h3>

          <p className="text-sm">Raw logs for this test will appear here.</p>
        </div>
      )}

      {logLines.map((line, index) => {
        const lineTimestamp = getTimestampFromLine(line);

        const isHighlighted = !!(
          lineTimestamp &&
          startTimestamp &&
          endTimestamp &&
          lineTimestamp >= startTimestamp &&
          lineTimestamp <= endTimestamp
        );

        const isActive = index === activeIdx;

        return (
          <div
            key={index}
            ref={
              isHighlighted && !firstHighlightedRef.current
                ? firstHighlightedRef
                : null
            }
            onClick={() => {
              setActiveIdx(index);
            }}
            className={`
                -mx-4
                border-l-4
                px-4
                py-1
                cursor-pointer
                transition-all

                ${
                  isHighlighted
                    ? `
                      border-green-500
                      bg-green-500/15
                      text-white
                      font-medium
                    `
                    : `
                      border-transparent
                      hover:bg-slate-800/40
                    `
                }


                ${
                  isActive
                    ? `
                      border-blue-500
                      bg-blue-500/20
                      text-white
                    `
                    : ""
                }

              `}
          >
            {line || " "}
          </div>
        );
      })}
    </pre>
  );
}

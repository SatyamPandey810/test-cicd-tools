import { useState, useMemo } from "react";
import { MapPin, Calendar, Map } from "lucide-react";
import { InlineDatePicker } from "./InlineDatePicker";
export const RTO_OPTIONS = [
  { val: "ALL", label: "All RTOs" },
  { val: "GJ01", label: "GJ01 – Ahmedabad" },
  { val: "GJ02", label: "GJ02 – Mehsana" },
  { val: "GJ03", label: "GJ03 – Rajkot" },
  { val: "GJ04", label: "GJ04 – Bhavnagar" },
  { val: "GJ05", label: "GJ05 – Surat" },
  { val: "GJ06", label: "GJ06 – Vadodara" },
  { val: "GJ07", label: "GJ07 – Nadiad" },
  { val: "GJ08", label: "GJ08 – Palanpur" },
  { val: "GJ09", label: "GJ09 – Himmatnagar" },
  { val: "GJ10", label: "GJ10 – Jamnagar" },
  { val: "GJ11", label: "GJ11 – Junagadh" },
  { val: "GJ12", label: "GJ12 – Bhuj" },
  { val: "GJ13", label: "GJ13 – Surendranagar" },
  { val: "GJ14", label: "GJ14 – Amreli" },
  { val: "GJ15", label: "GJ15 – Valsad" },
  { val: "GJ16", label: "GJ16 – Bharuch" },
  { val: "GJ17", label: "GJ17 – Godhra" },
  { val: "GJ18", label: "GJ18 – Gandhinagar" },
  { val: "GJ19", label: "GJ19 – Bardoli" },
  { val: "GJ20", label: "GJ20 – Dahod" },
  { val: "GJ21", label: "GJ21 – Navsari" },
  { val: "GJ22", label: "GJ22 – Rajpipla" },
  { val: "GJ23", label: "GJ23 – Anand" },
  { val: "GJ24", label: "GJ24 – Patan" },
  { val: "GJ25", label: "GJ25 – Porbandar" },
  { val: "GJ26", label: "GJ26 – Vyara" },
  { val: "GJ27", label: "GJ27 – Ahmedabad East" },
  { val: "GJ30", label: "GJ30 – Ahva-Dang" },
  { val: "GJ31", label: "GJ31 – Aravali" },
  { val: "GJ32", label: "GJ32 – Gir-Somnath" },
  { val: "GJ33", label: "GJ33 – Botad" },
  { val: "GJ34", label: "GJ34 – Chhota Udepur" },
  { val: "GJ35", label: "GJ35 – Lunawada" },
  { val: "GJ36", label: "GJ36 – Morbi" },
  { val: "GJ37", label: "GJ37 – Khambhaliya" },
  { val: "GJ38", label: "GJ38 – Bavla" },
  { val: "GJ39", label: "GJ39 – Anjar" },
];
export const TRACK_OPTIONS = [
  "Serpentine",
  "Parallel parking",
  "Gradient",
  "English eight",
  "Reverse S",
];

interface FilterControlsProps {
  rto?: string;
  setRto?: (val: string) => void;
  track?: string;
  setTrack?: (val: string) => void;
  date?: string;
  setDate?: (val: string) => void;
  disabled?: boolean;
  required?: boolean;
  theme?: "indigo" | "emerald";
  highlightedRtos?: Set<string>;
  highlightedDates?: Set<string>;
  onViewChange?: (month: number, year: number) => void;
  issueMap?: Map<string, Set<string>>;
  rtoStatusMap?: Map<string, { resolved: number; rejected: number; total: number }>;
  dateToStatusMap?: Map<string, { resolved: number; rejected: number; total: number }>;
}

export function FilterControls({
  rto,
  setRto,
  track,
  setTrack,
  date,
  setDate,
  disabled = false,
  required = false,
  theme = "indigo",
  highlightedRtos,
  highlightedDates,
  onViewChange,
  issueMap,
  rtoStatusMap,
  dateToStatusMap,
}: FilterControlsProps) {
  
  const [hoveredRto, setHoveredRto] = useState<string | null>(null);
  const activeColor =
    theme === "emerald"
      ? "bg-emerald-600 border-emerald-400 text-white shadow-[0_0_10px_rgba(16,185,129,0.3)]"
      : "bg-indigo-600 border-indigo-400 text-white shadow-[0_0_10px_rgba(79,70,229,0.3)]";

  const hoverColor =
    theme === "emerald"
      ? "hover:border-emerald-500/50 hover:text-emerald-300"
      : "hover:border-indigo-500/50 hover:text-indigo-300";

  const activeRtoVal = hoveredRto || rto;
  const selectedRtoLabel = activeRtoVal
    ? RTO_OPTIONS.find((opt) => opt.val === activeRtoVal)?.label
    : null;
  const highlightColor =
    theme === "emerald" ? "text-emerald-400" : "text-indigo-400";

  const getStatusColorClass = (rtoCode: string) => {
    const status = rtoStatusMap?.get(rtoCode);
    if (!status || status.total === 0) {
      return 'bg-rose-500'; // Default to red
    }
    const percentage = (status.resolved + status.rejected) / status.total * 100;
    // If percentage is 0, it means there are only pending cases.
    // Show red for pending cases to indicate action is needed.
    if (percentage === 0) return 'bg-rose-500';

    if (percentage < 30) return 'bg-red-500';
    if (percentage < 50) return 'bg-orange-500';
    if (percentage < 90) return 'bg-yellow-300';
    if (percentage < 100) return 'bg-lime-500';
    return 'bg-green-500';
  };

  const enabledDates = useMemo(() => {
    if (rto && rto !== "GJ00" && issueMap) {
      const datesForRto = new Set<string>();
      for (const [d, rtos] of issueMap.entries()) {
        if (rtos.has(rto)) {
          datesForRto.add(d);
        }
      }
      return datesForRto;
    }
    return null; // null means all dates are enabled
  }, [rto, issueMap]);

  const rtosToHighlight = useMemo(() => {
    if (date && issueMap?.has(date)) {
      return issueMap.get(date) ?? new Set<string>();
    }
    if (!date && highlightedRtos) {
      // When no date is selected, show all highlights passed from parent
      return highlightedRtos;
    }
    // If date is selected but no data for it, or no highlightedRtos provided
    return new Set<string>();
  }, [date, issueMap, highlightedRtos]);

  return (
    <>
      {setRto && rto !== undefined && (
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide flex items-center gap-1.5 uppercase">
            <MapPin className="w-3.5 h-3.5" /> RTO Office{" "}
            {selectedRtoLabel && (
              <span
                className={`${highlightColor} ml-1 normal-case tracking-normal`}
              >
                [ {selectedRtoLabel.replace(" – ", " ")} ]
              </span>
            )}
            {rto && (
              <button
                type="button"
                onClick={() => setRto?.("")}
                className="ml-auto text-[11px] text-rose-400 hover:text-rose-300 hover:underline font-semibold hover:cursor-pointer"
              >
                Clear
              </button>
            )}
            {required && <span className="text-red-400 ml-0.5">*</span>}
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-56 overflow-y-auto custom-scrollbar p-1">
            {RTO_OPTIONS.map((opt) => (
              <button
                key={opt.val}
                type="button"
                onMouseEnter={() => setHoveredRto(opt.val)}
                onMouseLeave={() => setHoveredRto(null)}
                onClick={() => setRto(opt.val)}
                disabled={disabled}
                className={`relative w-full py-2 px-1 rounded-lg border text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  rto === opt.val
                    ? activeColor
                    : `bg-slate-900 border-slate-700 text-slate-400 hover:bg-slate-800 ${hoverColor}`
                }`}
              >
                {opt.val}
                {rtosToHighlight?.has(opt.val) && (
                  <span
                    className={`absolute top-0.5 right-0.5 w-2 h-2 shadow-[0_0_4px_rgba(244,63,94,0.8)] animate-pulse rounded-full ${
                      rto === opt.val ? "bg-white" : getStatusColorClass(opt.val)
                    }`}
                  ></span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {setTrack && track !== undefined && (
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide flex items-center gap-1.5 uppercase">
            <Map className="w-3.5 h-3.5" /> Track Name{" "}
            {required && <span className="text-red-400 ml-0.5">*</span>}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {TRACK_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTrack(t)}
                disabled={disabled}
                className={`py-2 px-2 rounded-lg border text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  track === t
                    ? activeColor
                    : `bg-slate-900 border-slate-700 text-slate-400 hover:bg-slate-800 ${hoverColor}`
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {setDate && date !== undefined && (
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide flex items-center gap-1.5 uppercase">
            <Calendar className="w-3.5 h-3.5" /> Date{" "}
            {date && (
              <button
                type="button"
                onClick={() => setDate?.("")}
                className="ml-auto text-[11px] text-rose-400 hover:text-rose-300 hover:underline font-semibold hover:cursor-pointer"
              >
                Clear
              </button>
            )}
            {required && <span className="text-red-400 ml-0.5">*</span>}
          </label>
          <InlineDatePicker
            date={date}
            setDate={setDate}
            disabled={disabled}
            highlightedDates={enabledDates ?? highlightedDates}
            theme={theme}
            onViewChange={onViewChange}
            dateToStatusMap={dateToStatusMap}
          />
        </div>
      )}
    </>
  );
}

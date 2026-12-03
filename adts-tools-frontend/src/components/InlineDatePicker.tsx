import { useState, useMemo, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface InlineDatePickerProps {
  date?: string;
  setDate?: (val: string) => void;
  disabled?: boolean;
  theme?: "indigo" | "emerald";
  highlightedDates?: Set<string>;
  onViewChange?: (month: number, year: number) => void;
  enabledDates?: Set<string> | null;
  dateToStatusMap?: Map<string, { resolved: number; rejected:number; total: number }>;
}

export function InlineDatePicker({
  date,
  setDate,
  disabled = false,
  theme = "indigo",
  highlightedDates,
  onViewChange,
  dateToStatusMap,
}: InlineDatePickerProps) {
  const today = new Date();
  const parsedDate = date ? new Date(date) : null;
  const isValidDate = parsedDate && !isNaN(parsedDate.getTime());

  const [viewMonth, setViewMonth] = useState(
    isValidDate ? parsedDate.getMonth() : today.getMonth(),
  );
  const [viewYear, setViewYear] = useState(
    isValidDate ? parsedDate.getFullYear() : today.getFullYear(),
  );

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();

  const days = useMemo(() => {
    const d = [];
    for (let i = 0; i < firstDayOfMonth; i++) d.push(null);
    for (let i = 1; i <= daysInMonth; i++) d.push(i);
    return d;
  }, [viewMonth, viewYear, daysInMonth, firstDayOfMonth]);

  useEffect(() => {
    onViewChange?.(viewMonth, viewYear);
  }, [viewMonth, viewYear, onViewChange]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleSelectDate = (day: number) => {
    if (!setDate || disabled) return;
    const formattedMonth = String(viewMonth + 1).padStart(2, "0");
    const formattedDay = String(day).padStart(2, "0");
    setDate(`${viewYear}-${formattedMonth}-${formattedDay}`);
  };

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const dayNames = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const activeBg =
    theme === "emerald"
      ? "bg-emerald-600 shadow-[0_0_10px_rgba(16,185,129,0.3)] text-white"
      : "bg-indigo-600 shadow-[0_0_10px_rgba(79,70,229,0.3)] text-white";
  const todayText =
    theme === "emerald"
      ? "text-emerald-400 border-emerald-500/30"
      : "text-indigo-400 border-indigo-500/30";

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 w-full shadow-sm select-none">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={handlePrevMonth}
          disabled={disabled}
          className="p-1.5 hover:bg-slate-800 rounded-lg border border-slate-700 text-slate-400 transition-colors disabled:opacity-50"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="text-sm font-bold text-slate-200 tracking-wide">
          {monthNames[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          onClick={handleNextMonth}
          disabled={disabled}
          className="p-1.5 hover:bg-slate-800 rounded-lg border border-slate-700 text-slate-400 transition-colors disabled:opacity-50"
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center mb-2">
        {dayNames.map((d) => (
          <div key={d} className="text-[10px] font-bold text-slate-500">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d, i) => {
          if (d === null) return <div key={`empty-${i}`} className="h-9"></div>;

          const currentDateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const isSelected = date === currentDateStr;
          const isHighlighted = highlightedDates?.has(currentDateStr);
          const isToday =
            today.getDate() === d &&
            !isSelected &&
            today.getDate() === d &&
            today.getMonth() === viewMonth &&
            today.getFullYear() === viewYear;

          return (
            <button
              key={d}
              type="button"
              disabled={disabled}
              onClick={() => handleSelectDate(d)}
              className={`relative h-9 w-full rounded-lg text-sm font-bold transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed
                ${
                  isSelected
                    ? activeBg
                    : isToday
                      ? `bg-slate-800 border ${todayText}`
                      : "text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent hover:border-slate-600"
                }
              `}
            >
              {d}
              {isHighlighted && (
                <span
                  className={`absolute top-1.5 right-1.5 w-2 h-2 shadow-[0_0_4px_rgba(244,63,94,0.8)] animate-pulse rounded-full ${
                    isSelected
                      ? "bg-white"
                      : (() => {
                          const status = dateToStatusMap?.get(currentDateStr);
                          if (!status || status.total === 0)
                            return "bg-rose-500";
                          const percentage =
                            (status.resolved +status.rejected / status.total) * 100;
                          if (percentage < 30) return "bg-red-500";
                          if (percentage < 50) return "bg-orange-500";
                          if (percentage <= 70) return "bg-yellow-300";
                          if (percentage <= 90) return "bg-lime-500";
                          return "bg-green-500";
                        })()
                  }`}
                ></span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

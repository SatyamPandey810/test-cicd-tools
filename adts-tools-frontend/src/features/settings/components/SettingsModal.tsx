import { X, Monitor, Type, TextQuote } from "lucide-react";
import { useSettings } from "../utils/SettingsContext";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: Props) {
  const { theme, fontSize, fontFamily, setTheme, setFontSize, setFontFamily } =
    useSettings();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-900">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Monitor className="w-5 h-5 text-indigo-400" /> System Settings
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-700 rounded-md text-slate-400 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-8 text-slate-200 overflow-y-auto max-h-[80vh] custom-scrollbar">
          {/* Theme Settings */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider flex items-center gap-2">
              <Monitor className="w-4 h-4" /> Application Theme
            </label>
            <div className="grid grid-cols-2 gap-3">
              {[
                { val: "dark", label: "Dark (Default)" },
                { val: "lite", label: "Lite Mode" },
                { val: "monokai", label: "Monokai" },
                { val: "red", label: "Red" },
              ].map((t) => (
                <button
                  key={t.val}
                  onClick={() => setTheme(t.val as any)}
                  className={`py-2.5 px-3 rounded-lg border text-sm font-semibold transition-all ${
                    theme === t.val
                      ? "bg-indigo-600 border-indigo-400 text-white shadow-[0_0_10px_rgba(79,70,229,0.3)]"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-indigo-500/50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font Family */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider flex items-center gap-2">
              <Type className="w-4 h-4" /> Font Family
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { val: "sans", label: "Sans" },
                { val: "serif", label: "Serif" },
                { val: "mono", label: "Mono" },
                { val: "inter", label: "Inter" },
                { val: "roboto", label: "Roboto" },
                { val: "poppins", label: "Poppins" },
                { val: "lato", label: "Lato" },
                { val: "montserrat", label: "Montserrat" },
                { val: "raleway", label: "Raleway" },
                { val: "oswald", label: "Oswald" },
                { val: "quicksand", label: "Quicksand" },
                { val: "firacode", label: "Fira Code" },
              ].map((f) => (
                <button
                  key={f.val}
                  onClick={() => setFontFamily(f.val as any)}
                  className={`py-2 px-3 rounded-lg border text-sm font-semibold transition-all ${
                    fontFamily === f.val
                      ? "bg-emerald-600 border-emerald-400 text-white shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font Size */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider flex items-center gap-2">
              <TextQuote className="w-4 h-4" /> Scale / Size
            </label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { val: "small", label: "Small" },
                { val: "medium", label: "Normal" },
                { val: "large", label: "Large" },
              ].map((s) => (
                <button
                  key={s.val}
                  onClick={() => setFontSize(s.val as any)}
                  className={`py-2 px-3 rounded-lg border text-sm font-semibold transition-all ${
                    fontSize === s.val
                      ? "bg-rose-600 border-rose-400 text-white shadow-[0_0_10px_rgba(225,29,72,0.3)]"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

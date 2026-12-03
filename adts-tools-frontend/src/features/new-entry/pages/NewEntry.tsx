import React, { useState } from "react";
import toast from "react-hot-toast";
import { saveRawLogEntry } from "../../../services/analyser-service";
import { useNavigate } from "react-router-dom";
import { Save } from "lucide-react";
import { FilterControls } from "../../../components/FilterControls";

export default function NewEntry() {
  const navigate = useNavigate();
  const [fileName, setFileName] = useState("");
  const [trackName, setTrackName] = useState("");
  const [rtoCode, setRtoCode] = useState("");
  const [rawContent, setRawContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileName || !trackName || !rtoCode || !rawContent) {
      toast.error("Please fill in all required fields.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Saving new entry...");

    try {
      const response = await saveRawLogEntry({
        file_name: fileName,
        track_name: trackName,
        rto_code: rtoCode,
        rawContent,
      });

      const message = response?.data?.message || "Entry saved successfully!";
      toast.success(message, { id: toastId });

      setFileName("");
      setTrackName("");
      setRtoCode("");
      setRawContent("");
    } catch (error: any) {
      const errorMessage =
        error.response?.data?.message || error.response?.data?.error || `Save failed: ${error.message}`;
      toast.error(errorMessage, { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-slate-800 border border-slate-700  shadow-md relative flex flex-col h-full overflow-hidden text-slate-200">
      <header className="p-6 border-b border-slate-700 flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-lg">
              <Save className="w-5 h-5" />
            </div>
            Row Log Entry
          </h2>
          <p className="mt-1 text-xs text-slate-400">Manually add raw log entries to the system.</p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="p-6 flex flex-col flex-1 space-y-6 overflow-y-auto">
        <div className="space-y-6 shrink-0">
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide">
                File Name <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="e.g. log_20231012.txt"
                className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                disabled={isSubmitting}
                required
              />
            </div>
          </div>

          <div className="space-y-6">
            <FilterControls
              rto={rtoCode} setRto={setRtoCode}
              track={trackName} setTrack={setTrackName}
              disabled={isSubmitting}
              required
              theme="indigo"
            />
          </div>
        </div>

        <div className="flex flex-col flex-1 min-h-[250px]">
          <label className="block text-xs font-semibold text-slate-300 mb-1.5 tracking-wide">
            Raw Content <span className="text-red-400">*</span>
          </label>
          <textarea
            value={rawContent}
            onChange={(e) => setRawContent(e.target.value)}
            placeholder="Paste raw log content here..."
            className="w-full flex-1 resize-none bg-slate-900 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-mono"
            disabled={isSubmitting}
            required
          />
        </div>

        <hr className="border-t border-slate-700 shrink-0" />

        <div className="flex items-center justify-end gap-4 shrink-0">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="px-4 py-2 text-sm font-bold text-slate-300 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-xl transition-all"
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center gap-2 px-6 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-[0_0_15px_rgba(79,70,229,0.3)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                Saving...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <Save className="w-4 h-4" /> Save Entry
              </span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
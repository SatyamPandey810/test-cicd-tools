import React, { useState, useRef, useEffect } from "react";
import toast from "react-hot-toast";
import { uploadLogFile } from "../../../services/analyser-service";

// import { FilterControls } from "../../../components/FilterControls";

export function UploadLogs() {
  const [rto, setRto] = useState("");
  const [track, setTrack] = useState("");
  const [isExpanded, setIsExpanded] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const UPLOAD_LOGS_SESSION_KEY = "adts_upload_logs_session";

  useEffect(() => {
    try {
      const saved = localStorage.getItem(UPLOAD_LOGS_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.rto) setRto(parsed.rto);
        if (parsed?.track) setTrack(parsed.track);
      }
    } catch (error) {
      console.error("Failed to restore Upload Logs session from local storage", error);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        UPLOAD_LOGS_SESSION_KEY,
        JSON.stringify({ rto, track }),
      );
    } catch (error) {
      console.error("Failed to persist Upload Logs session to local storage", error);
    }
  }, [rto, track]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setFiles((prev) => {
        const existingNames = new Set(prev.map((f) => f.name));
        const uniqueNewFiles = newFiles.filter((f) => !existingNames.has(f.name));
        return [...prev, ...uniqueNewFiles];
      });
      // Clear the input so selecting the same file again works if removed
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemoveFile = (indexToRemove: number) => {
    setFiles((prev) => prev.filter((_, index) => index !== indexToRemove));
  };

  const handleUpload = async () => {
    if (files.length === 0) return;

    setIsUploading(true);
    setUploadProgress(0);

    const totalFiles = files.length;
    let completedFiles = 0;

    for (const file of files) {
      try {
        const response = await uploadLogFile(file);
        toast.success(`${file.name}: ${response?.data?.message || 'Uploaded successfully'}`);
      } catch (error: any) {
        toast.error(
          `${file.name}: ${error.response?.data?.message || `Upload failed: ${error.message}`}`
        );
      } finally {
        completedFiles++;
        setUploadProgress(Math.round((completedFiles / totalFiles) * 100));
      }
    }

    setFiles([]);
    // setRto("");
    // setTrack("");
    if (fileInputRef.current) fileInputRef.current.value = "";

    setTimeout(() => {
      setIsUploading(false);
      setUploadProgress(0);
    }, 1500);
  };

  return (
    <div className="bg-slate-800 border border-slate-700 shadow-md relative overflow-hidden">
      <div
        className="p-6 cursor-pointer flex items-center justify-between select-none"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <h2 className="text-xl font-bold text-white flex items-center gap-3">
          <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-lg">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
              />
            </svg>
          </div>
          Upload Logs
        </h2>
        <div className="flex items-center gap-4">
          <svg
            className={`w-5 h-5 text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`}
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
              clipRule="evenodd"
            />
          </svg>
        </div>
      </div>

      {isExpanded && (
        <div className="px-6 pb-6 space-y-6 border-t border-slate-700 pt-6">
          <div className="grid grid-cols-1 lg:grid-cols-1 gap-6">
            {/* <div className="space-y-4">
              <FilterControls
                rto={rto} setRto={setRto}
                track={track} setTrack={setTrack}
                required
                disabled={isUploading}
                theme="indigo"
              />
            </div> */}
            <div className="flex flex-col">
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 tracking-wide">
                LOG FILES
              </label>
              <div
                className={`border-2 border-dashed rounded-xl p-2 text-center transition-all flex-1 flex flex-col justify-center ${isUploading ? 'border-slate-700 bg-slate-900/30 cursor-not-allowed' : 'border-slate-600 bg-slate-900/50 cursor-pointer hover:border-indigo-500 hover:bg-slate-900 group'}`}
                onClick={() => !isUploading && fileInputRef.current?.click()}
              >
                <input
                  required
                  type="file"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept="*"
                />
                <div className="flex flex-col items-center gap-2 py-4">
                  <svg
                    className="w-8 h-8 text-slate-500 group-hover:text-indigo-400 transition-colors"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  {files.length > 0 ? (
                    <div className="max-w-full w-full px-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-between mb-2 px-1">
                        <span className="text-[11px] font-bold text-slate-300 bg-slate-800 py-0.5 px-2 rounded-md border border-slate-700 shadow-sm">Total Files: {files.length}</span>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2 max-h-36 overflow-y-auto w-full mb-1 pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-slate-800/50 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-indigo-500/80 hover:[&::-webkit-scrollbar-thumb]:bg-indigo-400 [&::-webkit-scrollbar-thumb]:rounded-full transition-colors">
                        {files.map((file, index) => (
                          <div key={index} className="flex items-center justify-between bg-slate-800/80 px-2 py-1.5 rounded-lg border border-slate-700 w-full hover:border-slate-500 transition-colors min-w-0">
                            <span className="flex-1 min-w-0 text-left text-indigo-400 font-bold text-xs truncate mr-1.5" title={file.name}>
                              {file.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveFile(index)}
                              className="text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 p-1.5 rounded-md transition-colors"
                              title="Remove file"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        ))}
                      </div>
                      <span 
                        className="text-slate-500 hover:text-indigo-400 text-xs mt-3 block cursor-pointer transition-colors font-medium"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Click here to add more files
                      </span>
                    </div>
                  ) : (
                    <div>
                      <span className="text-slate-300 font-medium text-sm block">
                        Click to select log files
                      </span>
                      <span className="text-slate-500 text-xs mt-0.5 block">
                        Multiple files allowed
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isUploading && (
            <div className="w-full">
              <div className="flex justify-between text-xs font-semibold text-indigo-400 mb-1.5">
                <span>Uploading files...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full bg-slate-900 rounded-full h-2 border border-slate-700 overflow-hidden">
                <div
                  className="bg-indigo-500 h-full rounded-full transition-all duration-300 relative"
                  style={{ width: `${uploadProgress}%` }}
                >
                  <div className="absolute top-0 left-0 w-full h-full bg-white/20 animate-pulse"></div>
                </div>
              </div>
            </div>
          )}

          <button
            onClick={handleUpload}
            disabled={files.length === 0 || isUploading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all shadow-[0_0_15px_rgba(79,70,229,0.3)] disabled:shadow-none"
          >
            {isUploading ? "UPLOADING..." : "UPLOAD FILES"}
          </button>
        </div>
      )}
    </div>
  );
}

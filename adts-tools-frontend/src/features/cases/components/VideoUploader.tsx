import React, { useState, useRef } from "react";
import { X, UploadCloud, Film, Trash2, FileText } from "lucide-react";
import { VideoPlayer } from "../../../components/VideoPlayer";

export interface VideoItem {
  id: string;
  file: File;
  url: string;
}

interface VideoUploaderProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (videos: VideoItem[]) => void;
  initialVideos?: VideoItem[];
  selectedApplicant?: any;
}

export function VideoUploader({
  isOpen,
  onClose,
  onSave,
  initialVideos = [],
  selectedApplicant,
}: VideoUploaderProps) {
  const [videos, setVideos] = useState<VideoItem[]>(initialVideos);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newVideos = Array.from(e.target.files).map((file) => ({
        id: Math.random().toString(36).substring(2, 9),
        file,
        url: URL.createObjectURL(file),
      }));
      setVideos((prev) => [...prev, ...newVideos]);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemove = (id: string) => {
    setVideos((prev) => prev.filter((v) => v.id !== id));
  };

  const handleSave = () => {
    // const urls = videos.map((v) => v.url);
    // console.log("Collected Video URLs:", urls);
    onSave(videos);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl w-full max-w-6xl flex flex-col max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-slate-700 shrink-0">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Film className="w-5 h-5 text-indigo-400" /> Upload Attachments - {selectedApplicant?.applicant_number || ""}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-700 rounded-md text-slate-400 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto space-y-6 custom-scrollbar">
          <div
            className="border-2 border-dashed border-slate-600 bg-slate-900/50 rounded-xl p-8 text-center cursor-pointer hover:border-indigo-500 hover:bg-slate-900 transition-all group"
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              multiple
              accept="*"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-indigo-500/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                <UploadCloud className="w-6 h-6 text-indigo-400" />
              </div>
              <div>
                <span className="text-slate-200 font-semibold block mb-1">
                  Click to browse or drag files here
                </span>
                <span className="text-slate-500 text-xs">
                  Supports MP4, MKV, AVI, PDF, PNG, JPEG, ZIP, TXT, JSON
                </span>
              </div>
            </div>
          </div>

          {videos.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-300">
                Selected Attachments ({videos.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {videos.map((v) => (
                  <div
                    key={v.id}
                    className="bg-slate-900 border border-slate-700 rounded-lg p-3 flex flex-col gap-3"
                  >
                    <div className="relative aspect-video bg-black rounded overflow-hidden border border-slate-800 flex items-center justify-center">
                      {v.file.type.startsWith("video/") || v.file.name.match(/\.(mp4|mkv|avi)$/i) ? (
                        <VideoPlayer
                          src={v.url}
                          fileName={v.file.name}
                          className="w-full h-full object-contain"
                        />
                      ) : v.file.type.startsWith("image/") || v.file.name.match(/\.(png|jpeg|jpg)$/i) ? (
                        <img src={v.url} alt={v.file.name} className="w-full h-full object-contain" />
                      ) : (
                        <div className="text-slate-400 text-xs text-center p-2">
                          <FileText className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <span>No Preview</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-medium text-slate-300 truncate"
                        title={v.file.name}
                      >
                        {v.file.name}
                      </span>
                      <button
                        onClick={() => handleRemove(v.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-md transition-colors shrink-0"
                        title="Remove Video"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-700 flex justify-end gap-3 shrink-0 bg-slate-800/80">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-md transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
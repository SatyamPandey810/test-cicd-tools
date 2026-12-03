import React from "react";
import { useSearchParams, Navigate } from "react-router-dom";
import { VideoPlayer } from "../../../components/VideoPlayer";

export const WatchVideoPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const videoSrc = searchParams.get("videoUrl");
  const fileName = searchParams.get("fileName") || "Video";

  if (!videoSrc) {
    // If there's no source, maybe redirect to a 404 or the cases page
    return <Navigate to="/cases" replace />;
  }

  return (
    <div className="w-screen h-screen bg-black flex flex-col">
      <header className="flex-shrink-0 p-4 bg-black/50 z-10">
        <h1 className="text-white text-lg font-bold truncate">{fileName}</h1>
      </header>
      <main className="flex-1 flex items-center justify-center overflow-hidden">
        <VideoPlayer
          src={videoSrc}
          fileName={fileName}
          poster=""
          className="w-full h-full"
        />
      </main>
    </div>
  );
};
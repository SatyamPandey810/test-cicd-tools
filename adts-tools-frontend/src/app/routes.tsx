import { Route, Routes } from "react-router-dom";
import HomePage from "../features/dashboard/pages/HomePage";
import NewEntry from "../features/new-entry/pages/NewEntry";
import { UploadLogs } from "../features/upload-logs/pages/UploadLogs";
import { AnalyzeLogs } from "../features/analyze-logs/pages/AnalyzeLogs";
import { AddCase } from "../features/cases/pages/AddCase";
import CoordinatePlotter from "../features/plotter/pages/CoordinatePlotter";
import RawLogsViewer from "../features/raw-logs-viewer/pages/RawLogsViewer";
import App from "./App";
import { WatchVideoPage } from "../features/cases/pages/WatchVideoPage";

const AppRoutes = () => (
  <Routes>
    <Route element={<App />}>
      <Route path="/" element={<HomePage />} />
      <Route
        path="/new-entry"
        element={
          <div className="p-0 w-full h-full overflow-y-auto">
            <NewEntry />
          </div>
        }
      />
      <Route
        path="/upload"
        element={
          <div className="p-0 w-full h-full overflow-y-auto">
            <UploadLogs />
          </div>
        }
      />
      <Route
        path="/analyze"
        element={
          <div className="p-0 w-full h-full overflow-y-auto">
            <AnalyzeLogs />
          </div>
        }
      />
      <Route
        path="/cases"
        element={
          <div className="p-0 w-full h-full overflow-y-auto">
            <AddCase />
          </div>
        }
      />
      <Route path="/plotter" element={<CoordinatePlotter />} />
    </Route>
    <Route path="/logs" element={<RawLogsViewer />} />
    <Route path="/watch" element={<WatchVideoPage />} />
  </Routes>
);

export default AppRoutes;

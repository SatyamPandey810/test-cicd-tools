import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import AppRoutes from "./routes";
import { BrowserRouter } from "react-router-dom";
import { SettingsProvider } from "../features/settings/utils/SettingsContext";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename="/logger-dev">
      <SettingsProvider>
        <AppRoutes />
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
);

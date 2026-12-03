import { createContext, useContext, useState, useEffect, type ReactNode } from "react";

export type Theme = "dark" | "lite" | "monokai" | "red";
export type FontSize = "small" | "medium" | "large";
export type FontFamily = "sans" | "serif" | "mono" | "hindi" | "gujarati" | "inter" | "roboto" | "poppins" | "lato" | "montserrat" | "raleway" | "oswald" | "ubuntu" | "quicksand" | "firacode";

interface SettingsState {
  theme: Theme;
  fontSize: FontSize;
  fontFamily: FontFamily;
}

interface SettingsContextType extends SettingsState {
  setTheme: (t: Theme) => void;
  setFontSize: (s: FontSize) => void;
  setFontFamily: (f: FontFamily) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SettingsState>(() => {
    const saved = localStorage.getItem("adts_app_settings");
    return saved ? JSON.parse(saved) : { theme: "dark", fontSize: "medium", fontFamily: "sans" };
  });

  useEffect(() => {
    localStorage.setItem("adts_app_settings", JSON.stringify(settings));
  }, [settings]);

  const setTheme = (theme: Theme) => setSettings((s) => ({ ...s, theme }));
  const setFontSize = (fontSize: FontSize) => setSettings((s) => ({ ...s, fontSize }));
  const setFontFamily = (fontFamily: FontFamily) => setSettings((s) => ({ ...s, fontFamily }));

  const generateCSS = () => {
    // Import Google Fonts
    let css = "@import url('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&family=Inter:wght@400;500;600;700&family=Lato:wght@400;700&family=Montserrat:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Sans+Gujarati:wght@400;500;600;700&family=Oswald:wght@400;500;600&family=Poppins:wght@400;500;600;700&family=Quicksand:wght@400;500;600;700&family=Raleway:wght@400;500;600;700&family=Roboto:wght@400;500;700&family=Ubuntu:wght@400;500;700&display=swap');\n";

    // Custom Scrollbar
    css += `
      @supports (-moz-appearance:none) {
        .custom-scrollbar {
          scrollbar-width: auto;
          scrollbar-color: #3b82f6 rgba(30, 41, 59, 0.3);
        }
      }
      .custom-scrollbar::-webkit-scrollbar {
        width: 16px;
        height: 16px;
      }
      .custom-scrollbar::-webkit-scrollbar-track {
        background: rgba(30, 41, 59, 0.3);
        border-radius: 8px;
      }
      .custom-scrollbar::-webkit-scrollbar-thumb {
        background-color: #3b82f6;
        border-radius: 10px;
        border: 4px solid transparent;
        background-clip: padding-box;
      }
      .custom-scrollbar::-webkit-scrollbar-thumb:hover {
        background-color: #2563eb;
      }
    `;

    // Font Size
    if (settings.fontSize === "small") css += "html { font-size: 12px !important; }\n";
    if (settings.fontSize === "medium") css += "html { font-size: 14px !important; }\n";
    if (settings.fontSize === "large") css += "html { font-size: 16px !important; }\n";
    // Font Family
    if (settings.fontFamily === "sans") css += "body, * { font-family: 'DM Sans', ui-sans-serif, system-ui, sans-serif !important; }\n";
    if (settings.fontFamily === "serif") css += "body, * { font-family: ui-serif, Georgia, Cambria, 'Times New Roman', Times, serif !important; }\n";
    if (settings.fontFamily === "mono") css += "body, * { font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important; }\n";
    if (settings.fontFamily === "hindi") css += "body, * { font-family: 'Noto Sans Devanagari', sans-serif !important; }\n";
    if (settings.fontFamily === "gujarati") css += "body, * { font-family: 'Noto Sans Gujarati', sans-serif !important; }\n";
    if (settings.fontFamily === "inter") css += "body, * { font-family: 'Inter', sans-serif !important; }\n";
    if (settings.fontFamily === "roboto") css += "body, * { font-family: 'Roboto', sans-serif !important; }\n";
    if (settings.fontFamily === "poppins") css += "body, * { font-family: 'Poppins', sans-serif !important; }\n";
    if (settings.fontFamily === "lato") css += "body, * { font-family: 'Lato', sans-serif !important; }\n";
    if (settings.fontFamily === "montserrat") css += "body, * { font-family: 'Montserrat', sans-serif !important; }\n";
    if (settings.fontFamily === "raleway") css += "body, * { font-family: 'Raleway', sans-serif !important; }\n";
    if (settings.fontFamily === "oswald") css += "body, * { font-family: 'Oswald', sans-serif !important; }\n";
    if (settings.fontFamily === "quicksand") css += "body, * { font-family: 'Quicksand', sans-serif !important; }\n";
    if (settings.fontFamily === "firacode") css += "body, * { font-family: 'Fira Code', monospace !important; }\n";

    // Theme Overrides
    if (settings.theme === "lite") {
      css += `
        .bg-\\[\\#0b1121\\] { background-color: #f8fafc !important; }
        .bg-slate-900 { background-color: #ffffff !important; }
        .bg-slate-800 { background-color: #f1f5f9 !important; }
        .bg-slate-950 { background-color: #e2e8f0 !important; }
        .text-white { color: #0f172a !important; }
        .text-slate-200 { color: #1e293b !important; }
        .text-slate-300 { color: #334155 !important; }
        .text-slate-400 { color: #475569 !important; }
        .border-slate-800 { border-color: #e2e8f0 !important; }
        .border-slate-700 { border-color: #cbd5e1 !important; }
        .border-slate-600 { border-color: #94a3b8 !important; }
      `;
    } else if (settings.theme === "monokai") {
      css += `
        .bg-\\[\\#0b1121\\] { background-color: #272822 !important; }
        .bg-slate-900 { background-color: #1e1f1c !important; }
        .bg-slate-800 { background-color: #3e3d32 !important; }
        .bg-slate-950 { background-color: #171814 !important; }
        .text-white { color: #f8f8f2 !important; }
        .text-slate-200 { color: #e6db74 !important; }
        .text-slate-300 { color: #a6e22e !important; }
        .text-slate-400 { color: #fd971f !important; }
        .border-slate-800 { border-color: #49483e !important; }
        .border-slate-700 { border-color: #75715e !important; }
        .border-slate-600 { border-color: #49483e !important; }
      `;
    } else if (settings.theme === "red") {
      css += `
  /* Backgrounds */
  .bg-\\[\\#0b1121\\] { background-color: #FFF5F5 !important; }
  .bg-slate-950 { background-color: #FEE2E2 !important; }
  .bg-slate-900 { background-color: #FEF2F2 !important; }
  .bg-slate-800 { background-color: #FECACA !important; }

  /* Text */
  .text-white { color: #7F1D1D !important; }
  .text-slate-200 { color: #991B1B !important; }
  .text-slate-300 { color: #B91C1C !important; }
  .text-slate-400 { color: #C90303 !important; }

  /* Borders */
  .border-slate-800 { border-color: #FECACA !important; }
  .border-slate-700 { border-color: #FCA5A5 !important; }
  .border-slate-600 { border-color: #C90303 !important; }

  /* Hover */
  .hover\\:bg-slate-800:hover {
    background-color: #FECACA !important;
  }

  .hover\\:border-indigo-500:hover {
    border-color: #C90303 !important;
  }

  .hover\\:text-indigo-300:hover {
    color: #C90303 !important;
  }
`;
    }

    return css;
  };

  return (
    <SettingsContext.Provider value={{ ...settings, setTheme, setFontSize, setFontFamily }}>
      <style>{generateCSS()}</style>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) throw new Error("useSettings must be used within a SettingsProvider");
  return context;
};
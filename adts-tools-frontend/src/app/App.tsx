import React, { useEffect } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { MenuIcon, Settings } from "lucide-react";
import { SettingsModal } from "../features/settings/components/SettingsModal";
import { fetchHealth } from "../services/analyser-service";
// import logo from "../assets/logo.png";

const SIDEBAR_LINKS = [
  {
    name: "Dashboard",
    path: "/",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="3" width="7" height="9"></rect>
        <rect x="14" y="3" width="7" height="5"></rect>
        <rect x="14" y="12" width="7" height="9"></rect>
        <rect x="3" y="16" width="7" height="5"></rect>
      </svg>
    ),
  },
  {
    name: "Plotter",
    path: "/plotter",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="22 12 18 12 15 21 9 3 0 12 2 12"></polyline>
      </svg>
    ),
  },
  {
    name: "Upload Logs",
    path: "/upload",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path>
      </svg>
    ),
  },
  {
    name: "Analyze Logs",
    path: "/analyze",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-0 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>
      </svg>
    ),
  },
  {
    name: "Cases",
    path: "/cases",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16c0 1.1.9 2 2 2h12a2 2 0 0 0 2-2V8l-0-6z" />
        <path d="M14 3v5h5M12 18v-6M9 15h6" />
      </svg>
    ),
  },
];

function App() {
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const response = await fetchHealth();
        if (response.status !== 200 || response.data?.status !== "ok") {
          toast.error(
            "Backend service is not healthy. Please check the backend.",
          );
        }
      } catch (error) {
        console.error("Health check failed:", error);
        toast.error(
          "Backend service is not healthy. Please check the backend.",
        );
      }
    };
    checkHealth();
  }, []);

  return (
    <div className="flex h-screen bg-[#0b1121] text-slate-200 font-sans overflow-hidden">
      <Toaster position="bottom-right" toastOptions={{ duration: 2000 }} />
      {/* Sidebar */}
      <aside
        className={`bg-slate-900 border-r border-slate-800 flex flex-col z-20 shadow-xl shrink-0 transition-all duration-300 ease-in-out ${
          isSidebarOpen ? "w-68" : "w-[76px]"
        }`}
      >
        <div
          className={`h-16 flex items-center border-b border-slate-800 shrink-0 px-4 transition-all duration-300 ${
            isSidebarOpen ? "justify-between" : "justify-center"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isSidebarOpen && (
              <div className="leading-tight shrink-0 flex gap-2 items-center">
                {/* <img src={logo} alt="Logo" className="w-15 h-15" /> */}
                <div className="text-sm font-bold text-white tracking-wide">
                  {import.meta.env.VITE_APPLICATION_NAME ?? "ADTS TOOLS KIT"} -{" "}
                  {import.meta.env.VITE_APPLICATION_VERSION ?? ""}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            title={isSidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
          >
            <MenuIcon className="w-5 h-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto py-0 px-3 space-y-1.5 overflow-x-hidden">
          {SIDEBAR_LINKS.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`flex items-center px-3 py-2.5 rounded-lg transition-colors ${
                isSidebarOpen ? "gap-3" : "justify-center"
              } ${
                location.pathname === link.path
                  ? "bg-indigo-600/10 text-indigo-400 font-bold"
                  : "text-slate-400 font-medium hover:bg-slate-800/50 hover:text-slate-200"
              }`}
              title={!isSidebarOpen ? link.name : undefined}
            >
              <div className="shrink-0">{link.icon}</div>
              {isSidebarOpen && (
                <span className="whitespace-nowrap">{link.name}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="p-3 mt-auto shrink-0 border-t border-slate-800">
          <button
            onClick={() => setIsSettingsOpen(true)}
            className={`w-full flex items-center px-3 py-2.5 rounded-lg transition-colors ${
              isSidebarOpen ? "gap-3" : "justify-center"
            } text-slate-400 font-medium hover:bg-slate-800/50 hover:text-slate-200`}
            title={!isSidebarOpen ? "Settings" : undefined}
          >
            <div className="shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            {isSidebarOpen && (
              <span className="whitespace-nowrap">Settings</span>
            )}
          </button>
        </div>
      </aside>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto relative bg-[#0b1121]">
        <Outlet />
      </main>
    </div>
  );
}

export default App;

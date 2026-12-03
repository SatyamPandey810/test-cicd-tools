import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { fetchFilterLogs } from "../../../services/analyser-service";
import { FilterControls } from "../../../components/FilterControls";

export function AnalyzeLogs() {
  const [analyzeRto, setAnalyzeRto] = useState("");
  const [analyzeTrack, setAnalyzeTrack] = useState("");
  const [analyzeDate, setAnalyzeDate] = useState("");
  const [isExpanded, setIsExpanded] = useState(true);

  // States for handling applicant data array & selection
  const [selectedApplNo] = useState("");
  
  
  const navigate = useNavigate();
  const ANALYZE_LOGS_SESSION_KEY = "adts_analyze_logs_session";

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ANALYZE_LOGS_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.analyzeRto) setAnalyzeRto(parsed.analyzeRto);
        if (parsed?.analyzeTrack) setAnalyzeTrack(parsed.analyzeTrack);
        if (parsed?.analyzeDate) setAnalyzeDate(parsed.analyzeDate);
      }
    } catch (error) {
      console.error("Failed to restore Analyze Logs session from local storage", error);
    }
  }, []);

  useEffect(() => {
    try {
      const session = { analyzeRto, analyzeTrack, analyzeDate };
      localStorage.setItem(ANALYZE_LOGS_SESSION_KEY, JSON.stringify(session));
    } catch (error) {
      console.error("Failed to persist Analyze Logs session to local storage", error);
    }
  }, [analyzeRto, analyzeTrack, analyzeDate]);

  const handleAnalyze = async () => {
    if (!analyzeRto || !analyzeTrack || !analyzeDate) return;
    

    const toastId = toast.loading("Fetching analyzed logs...");

    try {
      const response = await fetchFilterLogs(analyzeRto, analyzeTrack, analyzeDate);
      const data = response.data;

      if (!data || data.length === 0 || data.success === false || (Array.isArray(data.data) && data.data.length === 0)) {
        toast.error(data?.message || "No logs found matching the applied filters", { id: toastId });
        return;
      }

      localStorage.setItem("adts_thumbnail_url",""); // Clear any existing thumbnail URL from local storage
      toast.success(data.message || "Logs fetched successfully!", { id: toastId });
      
      let targetUrl = `/plotter?rto=${encodeURIComponent(analyzeRto)}&track=${encodeURIComponent(analyzeTrack)}&date=${encodeURIComponent(analyzeDate)}&analyzeLogs=true`;
      if (selectedApplNo) {
        targetUrl += `&applicantNo=${encodeURIComponent(selectedApplNo)}`;
      }

      navigate(targetUrl, {
        state: { analysisPayload: data, clearBgImage: true } // Pass the entire data object and a flag to clear background
      });
    } catch (error: any) {
      toast.error(error.response?.data?.error || error.response?.data?.message || error.message || "Failed to fetch analyzed logs.", { id: toastId });
    }
  };
  // const handleSearchResults = useCallback((response: any) => {
  //   // When search is cleared, response is null. Handle this gracefully.
  //   if (!response) {
  //     setApplicantData([]);
  //     setSelectedApplNo("");
  //     return;
  //   }
  //   const responseData = response.data; // Extract the actual data from the axios response
  //   // Check if response contains the data array from your JSON structure
  //   if (responseData && responseData.success && Array.isArray(responseData.data)) {
  //     setSearchAttempted(true); // Only set attempted on a valid response
  //     setApplicantData(responseData.data);
  //     if (responseData.data.length > 0) {
  //       const firstApp = responseData.data[0];
  //       setSelectedApplNo(firstApp.applNo); // Default to first result
  //       // Auto-fill other details from the selected applicant
  //       if (firstApp.rtoCode) setAnalyzeRto(firstApp.rtoCode);
  //       if (firstApp.testDate) setAnalyzeDate(firstApp.testDate);
  //       // Assuming track might come from the response, add if available
  //       // if (firstApp.track) setAnalyzeTrack(firstApp.track);
  //     } else {
  //       setSelectedApplNo("");
  //       // If data is empty, it means no results were found
  //     }
  //   } else {
  //     setApplicantData([]);
  //     setSelectedApplNo("");
  //     // Clear fields if no results
  //     setAnalyzeRto("");
  //     setAnalyzeDate("");
  //   }
  //   setError(null);
  // }, []);

  // const handleSearchError = useCallback(() => {
  //   setError("Failed to fetch applicant data.");
  //   setApplicantData([]);
  //   setSelectedApplNo("");
  //   setSearchAttempted(true);
  // }, []);

  // const handleSearchClear = useCallback(() => {
  //   setSearchAttempted(false);
  //   setError(null);
  // }, []);

  return (
    <div className="bg-slate-800 border border-slate-700  shadow-md relative overflow-hidden">
      {/* Collapsible Header */}
      <div 
        className="p-6 cursor-pointer flex items-center justify-between select-none"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <h2 className="text-xl font-bold text-white flex items-center gap-3">
          <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-lg">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
          Analyze Logs
        </h2>

        <div className="flex items-center gap-4">
          <svg
            className={`w-5 h-5 text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`}
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </div>
      </div>

      {/* Expanded Content View */}
      {isExpanded && (
        <div className="px-6 pb-6 space-y-6 border-t border-slate-700 pt-6">
{/*           
          <div className="bg-slate-900/40 p-5 border border-slate-700/60 rounded-xl space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Direct Applicant Lookup</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Search Applicant</label>
                <SearchApplicent 
                  onSearch={fetchApplicantByApplNo} 
                  onResultsFound={handleSearchResults}
                  onLoading={setLoading}
                  onClear={handleSearchClear}
                  onError={handleSearchError}
                  placeholder="Enter Application No. (min. 3 digits)"
                  debounceMs={600}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Select Applicant Result</label>
                <select
                  value={selectedApplNo}
                  onChange={(e) => setSelectedApplNo(e.target.value)}
                  disabled={applicantData.length === 0}
                  className="block w-full p-3 text-sm text-white border border-slate-700 rounded-lg bg-slate-950 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {applicantData.length === 0 ? (
                    <option value="">No applicants loaded</option>
                  ) : (
                    applicantData.map((app) => (
                      <option key={app._id} value={app.applNo}>
                        {app.name} — ({app.applNo})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {loading && <p className="text-indigo-400 text-sm animate-pulse flex items-center gap-2">🔄 Searching entries...</p>}
            {error && <p className="text-red-400 text-sm">❌ {error}</p>}
            {!loading && !error && searchAttempted && applicantData.length === 0 && <p className="text-amber-400 text-sm">ℹ️ No applicants found for the search query.</p>}
            
            {selectedApplNo && (
              <div className="text-xs text-slate-400 bg-slate-950/60 p-2 rounded border border-slate-800 inline-block">
                Active Selection Application ID: <span className="font-mono text-indigo-400 font-semibold">{selectedApplNo}</span>
              </div>
            )}
          </div>

          <hr className="border-slate-700" /> */}

          {/* Standard Log Filter Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <FilterControls
                rto={analyzeRto} setRto={setAnalyzeRto}
                track={analyzeTrack} setTrack={setAnalyzeTrack}
                disabled={!!selectedApplNo}
                theme="indigo"
              />
            </div>
            <div className="space-y-4">
              <FilterControls
                date={analyzeDate} setDate={setAnalyzeDate}
                disabled={!!selectedApplNo}
                theme="indigo"
              />
            </div>
          </div>
      
          <button 
            onClick={handleAnalyze}
            disabled={!analyzeRto || !analyzeTrack || !analyzeDate}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all mt-2 shadow-[0_0_15px_rgba(16,185,129,0.3)] disabled:shadow-none"
          >
            START ANALYZING
          </button>
        </div>
      )}
    </div>
  );
}
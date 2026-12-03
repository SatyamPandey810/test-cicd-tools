// import React from "react";
import { BarChart } from "lucide-react";

// TODO: Set to false when integrating with real API
// const USE_DUMMY_DATA = true; 

// function StatCard({ title, value, icon, bg, border }: { title: string, value: number, icon: React.ReactNode, bg: string, border: string }) {
//   return (
//     <div className={`p-6 rounded-2xl border ${border} ${bg} flex flex-col gap-4 shadow-sm`}>
//       <div className="flex items-center justify-between">
//         <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wide">{title}</h3>
//         <div className="p-2 bg-slate-900/50 rounded-lg shadow-inner">
//           {icon}
//         </div>
//       </div>
//       <div className="text-4xl font-black text-white font-mono">{value.toLocaleString()}</div>
//     </div>
//   );
// }

export default function HomePage() {
  // Dummy data implementation
  // const stats = USE_DUMMY_DATA ? {
  //   uploaded: 1542,
  //   analyzed: 1205,
  //   Cases: 340,
  //   resolved: 295
  // } : {
  //   uploaded: 0,
  //   analyzed: 0,
  //   Cases: 0,
  //   resolved: 0
  // };

  return (
    <div className="p-6 w-full space-y-8 h-full overflow-y-auto bg-[#0b1121] text-slate-200">
      <header>
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-3">
          <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-lg">
            <BarChart className="w-6 h-6" />
          </div>
          System Dashboard 
        </h1>
        {/* <p className="mt-2 text-sm text-slate-400">Overview of log processing and Case tracking metrics.</p> */}
      </header>
      {/* Cards Grid */}
      {/* <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard title="Uploaded Logs" value={stats.uploaded} icon={<UploadCloud className="text-blue-400" />} bg="bg-blue-500/10" border="border-blue-500/20" />
        <StatCard title="Analyzed Logs" value={stats.analyzed} icon={<Activity className="text-indigo-400" />} bg="bg-indigo-500/10" border="border-indigo-500/20" />
        <StatCard title="Total Cases" value={stats.Cases} icon={<AlertTriangle className="text-rose-400" />} bg="bg-rose-500/10" border="border-rose-500/20" />
        <StatCard title="Resolved" value={stats.resolved} icon={<CheckCircle2 className="text-emerald-400" />} bg="bg-emerald-500/10" border="border-emerald-500/20" />
      </div> */}

      {/* Simple Bar Chart */}
      {/* <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-lg">
        <div className="flex items-center justify-between mb-8">
          <h2 className="font-bold text-slate-400 uppercase tracking-wider text-xs">Activity Overview</h2>
          {USE_DUMMY_DATA && (
            <span className="text-[10px] font-mono font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
              DUMMY DATA
            </span>
          )}
        </div>
        <div className="space-y-6">
          {chartData.map((item, index) => (
            <div key={index} className="space-y-2.5">
              <div className="flex justify-between text-sm font-bold">
                <span className="text-slate-300">{item.label}</span>
                <span className="text-white font-mono">{item.value.toLocaleString()}</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden shadow-inner">
                <div
                  className={`h-full rounded-full ${item.color} transition-all duration-1000 ease-out`}
                  style={{ width: `${(item.value / maxStat) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div> */}
    </div>
  );
}
import React from "react";
import { Doughnut } from "react-chartjs-2";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

interface CpuUsageChartProps {
  percentage: number;
}

const CpuUsageChart: React.FC<CpuUsageChartProps> = ({ percentage }) => {
  const data = {
    labels: ["Used", "Free"],
    datasets: [
      {
        data: [percentage, 100 - percentage],
        backgroundColor: ["#4f46e5", "#374151"],
        borderColor: ["#312e81", "#1f2937"],
        borderWidth: 1,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "70%",
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        enabled: false,
      },
    },
  };

  return (
    <div className="relative w-64 h-64">
      <Doughnut data={data} options={options} />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="text-center">
          <span className="text-4xl font-bold text-white">{percentage.toFixed(1)}%</span>
          <p className="text-sm text-slate-400">CPU Usage</p>
        </div>
      </div>
    </div>
  );
};

export default CpuUsageChart;
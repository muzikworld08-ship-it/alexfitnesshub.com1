import React from "react";
import { Calendar, Trophy, TrendingUp } from "lucide-react";
import { useApp } from "../context/AppContext";

interface PersistentDashboardTabsProps {
  activeTab?: string;
}

export default function PersistentDashboardTabs({
  activeTab,
}: PersistentDashboardTabsProps) {
  const { currentView, setView } = useApp();

  const tabs = [
    {
      id: "my-plan",
      label: "My Plan",
      icon: Calendar,
      isActive: currentView === "daily-plan" || (currentView === "dashboard" && activeTab === "plan"),
      action: () => setView("daily-plan"),
    },
    {
      id: "active-challenges",
      label: "Active Challenges",
      icon: Trophy,
      isActive: currentView === "challenges",
      action: () => setView("challenges"),
    },
    {
      id: "program-progress",
      label: "Program Progress",
      icon: TrendingUp,
      isActive:
        ["dashboard", "weekly-reports", "daily-habit-tracker", "daily-calibration-desk", "handbook", "weight-trajectory"].includes(currentView) &&
        activeTab !== "plan",
      action: () => setView("dashboard"),
    },
  ];

  return (
    <div id="persistent_dashboard_tabs_bar" className="w-full max-w-4xl mx-auto mb-6 bg-white dark:bg-[#141414] p-1 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] flex gap-1 shadow-xs font-sans overflow-x-auto scrollbar-none min-w-0">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            onClick={tab.action}
            type="button"
            className={`flex-1 shrink-0 min-w-[100px] min-h-[42px] flex items-center justify-center gap-1.5 sm:gap-2 py-2 sm:py-2.5 px-2 sm:px-4 rounded-xl text-[10px] sm:text-xs font-extrabold uppercase tracking-wider transition-all duration-200 cursor-pointer select-none border-0 ${
              tab.isActive
                ? "bg-[#E10600] text-white shadow-md scale-[1.01]"
                : "bg-[#F7F7F7] dark:bg-[#1C1C1C] text-[#171717] dark:text-neutral-300 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 dark:hover:text-white"
            }`}
          >
            <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${tab.isActive ? "text-white" : "text-[#D4AF37]"}`} />
            <span className="truncate whitespace-nowrap">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

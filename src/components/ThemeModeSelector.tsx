import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useApp } from "../context/AppContext";
import { ThemePreference } from "../utils/themeManager";

interface ThemeModeSelectorProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "system", label: "System Default", shortLabel: "System", icon: Monitor },
  { id: "light", label: "Light Mode", shortLabel: "Light", icon: Sun },
  { id: "dark", label: "Dark Mode", shortLabel: "Dark", icon: Moon },
];

export const ThemeModeSelector: React.FC<ThemeModeSelectorProps> = ({
  compact = false,
  className = "",
}) => {
  const { themeMode, resolvedTheme, setThemeMode } = useApp();

  return (
    <div
      className={`rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] p-3 shadow-2xs ${className}`}
      role="group"
      aria-label="Appearance Theme Mode"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white">
          App Appearance
        </span>
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
          {themeMode === "system"
            ? `Auto (${resolvedTheme === "dark" ? "Dark" : "Light"})`
            : resolvedTheme === "dark"
              ? "Dark Active"
              : "Light Active"}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 bg-[#F7F7F7] dark:bg-[#141414] p-1 rounded-xl border border-[#E5E5E5] dark:border-[#303030]">
        {OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = themeMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setThemeMode(opt.id)}
              aria-pressed={active}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? "bg-[#E10600] text-white shadow-sm"
                  : "text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#1C1C1C]"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{compact ? opt.shortLabel : opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ThemeModeSelector;

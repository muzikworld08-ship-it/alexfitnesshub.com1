import React from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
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
  caption: string;
}> = [
  { id: "light", label: "Light", shortLabel: "Light", icon: Sun, caption: "Green header" },
  { id: "dark", label: "Dark", shortLabel: "Dark", icon: Moon, caption: "Red header" },
  { id: "system", label: "System", shortLabel: "System", icon: Monitor, caption: "Auto match" },
];

export const ThemeModeSelector: React.FC<ThemeModeSelectorProps> = ({
  compact = false,
  className = "",
}) => {
  const { themeMode, resolvedTheme, setThemeMode } = useApp();

  return (
    <div
      className={`rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3.5 shadow-2xs ${className}`}
      role="group"
      aria-label="Appearance Theme Mode"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
          App Appearance
        </span>
        <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
          {themeMode === "system"
            ? `Auto (${resolvedTheme === "dark" ? "Dark" : "Light"})`
            : resolvedTheme === "dark"
              ? "Dark active"
              : "Light active"}
        </span>
      </div>

      {compact ? (
        <div className="grid grid-cols-3 gap-1.5 bg-[var(--surface-2)] p-1 rounded-xl border border-[var(--line)]">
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
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setThemeMode(opt.id)}
                aria-pressed={active}
                className={`rounded-xl border p-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                  active
                    ? "border-[var(--primary)] ring-2 ring-[var(--primary)]/25 bg-[var(--surface-2)]"
                    : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--fg-subtle)]"
                }`}
              >
                {/* Live mini app preview card */}
                <div className="w-full h-14 rounded-lg overflow-hidden border border-[var(--line)] mb-2 relative">
                  {opt.id === "light" && (
                    <div className="w-full h-full bg-[#F8F9FA] flex flex-col">
                      <div className="h-4 bg-[#168447]" />
                      <div className="p-1.5 space-y-1 flex-1">
                        <div className="h-2.5 rounded bg-white border border-[#E4E6EA]" />
                        <div className="h-2 w-2/3 rounded bg-[#168447]/30" />
                      </div>
                    </div>
                  )}
                  {opt.id === "dark" && (
                    <div className="w-full h-full bg-[#0A0A0A] flex flex-col">
                      <div className="h-4 bg-[#E10600]" />
                      <div className="p-1.5 space-y-1 flex-1">
                        <div className="h-2.5 rounded bg-[#191919] border border-[#2C2C2C]" />
                        <div className="h-2 w-2/3 rounded bg-[#E10600]/45" />
                      </div>
                    </div>
                  )}
                  {opt.id === "system" && (
                    <div className="w-full h-full grid grid-cols-2">
                      <div className="bg-[#F8F9FA] flex flex-col">
                        <div className="h-4 bg-[#168447]" />
                        <div className="p-1 space-y-1 flex-1">
                          <div className="h-2.5 rounded bg-white border border-[#E4E6EA]" />
                          <div className="h-1.5 rounded bg-[#168447]/30" />
                        </div>
                      </div>
                      <div className="bg-[#0A0A0A] flex flex-col">
                        <div className="h-4 bg-[#E10600]" />
                        <div className="p-1 space-y-1 flex-1">
                          <div className="h-2.5 rounded bg-[#191919] border border-[#2C2C2C]" />
                          <div className="h-1.5 rounded bg-[#E10600]/45" />
                        </div>
                      </div>
                    </div>
                  )}
                  {active && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--primary)] text-white flex items-center justify-center shadow">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-[var(--fg)]">
                  <Icon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </div>
                <p className="text-[10px] text-[var(--fg-muted)] truncate">{opt.caption}</p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ThemeModeSelector;

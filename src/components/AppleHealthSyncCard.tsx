import React, { useState, useEffect } from "react";
import {
  Heart,
  Flame,
  Footprints,
  RefreshCw,
  CheckCircle2,
  Edit3,
  Activity,
  X,
  Info
} from "lucide-react";
import {
  getStoredAppleHealthData,
  syncFromWebHealthApi,
  AppleHealthData,
  isWebHealthApiAvailable
} from "../services/appleHealthSyncService";

interface AppleHealthSyncCardProps {
  onNavigate?: (view: string) => void;
  className?: string;
}

export const AppleHealthSyncCard: React.FC<AppleHealthSyncCardProps> = ({
  className = ""
}) => {
  const [healthData, setHealthData] = useState<AppleHealthData>(() =>
    getStoredAppleHealthData()
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [customStepsInput, setCustomStepsInput] = useState(String(healthData.steps));
  const [customCaloriesInput, setCustomCaloriesInput] = useState(
    String(healthData.activeCalories)
  );
  const [customDistanceInput, setCustomDistanceInput] = useState(
    String(healthData.distanceKm)
  );
  const [customGoalInput, setCustomGoalInput] = useState(String(healthData.stepGoal));
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const detail = (e as CustomEvent<AppleHealthData>).detail;
      if (detail) {
        setHealthData(detail);
      }
    };
    window.addEventListener("alexfit_apple_health_updated", handleUpdate);
    return () => window.removeEventListener("alexfit_apple_health_updated", handleUpdate);
  }, []);

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const updated = await syncFromWebHealthApi();
      setHealthData(updated);
      setSyncFeedback(
        updated.statusMessage ||
          (updated.isConnected
            ? `Updated from ${updated.syncSource}.`
            : "No automatic health provider connected on this device.")
      );
      setTimeout(() => setSyncFeedback(null), 5000);
    } catch {
      setSyncFeedback("Could not read health data on this device.");
      setTimeout(() => setSyncFeedback(null), 4000);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const newSteps = Math.max(0, parseInt(customStepsInput, 10) || 0);
    const newCals = Math.max(0, parseInt(customCaloriesInput, 10) || 0);
    const newDist = Math.max(0, parseFloat(customDistanceInput) || 0);
    const newGoal = Math.max(1000, parseInt(customGoalInput, 10) || 10000);

    const updated = await syncFromWebHealthApi(newSteps, newCals, newDist, newGoal);
    setHealthData(updated);
    setShowModal(false);
    setSyncFeedback("Manual health values saved.");
    setTimeout(() => setSyncFeedback(null), 4000);
  };

  const webApiDetected = isWebHealthApiAvailable();
  const hasAnyData =
    healthData.isConnected ||
    Boolean(healthData.hasManualEntry) ||
    healthData.steps > 0 ||
    healthData.activeCalories > 0 ||
    healthData.distanceKm > 0;
  const stepPercentage = Math.min(
    100,
    Math.round((healthData.steps / Math.max(1, healthData.stepGoal)) * 100)
  );
  const caloriePercentage = Math.min(
    100,
    Math.round((healthData.activeCalories / Math.max(1, healthData.calorieGoal)) * 100)
  );

  return (
    <>
      <div
        className={`rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-sm text-left ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-black uppercase tracking-tight text-[var(--text)]">
                  Health Data
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]">
                  {healthData.isConnected
                    ? healthData.syncSource
                    : healthData.hasManualEntry
                    ? "Manual entry"
                    : "Not connected"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
                {webApiDetected
                  ? "Connect Apple Health or Health Connect to read today's real metrics."
                  : "Automatic health sync is unavailable in this browser. Add your numbers manually if you like."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {webApiDetected && (
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={isSyncing}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "Syncing..." : "Sync"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCustomStepsInput(String(healthData.steps));
                setCustomCaloriesInput(String(healthData.activeCalories));
                setCustomDistanceInput(String(healthData.distanceKm));
                setCustomGoalInput(String(healthData.stepGoal));
                setShowModal(true);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] hover:opacity-90 border border-[var(--border)] text-[var(--text)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Enter manually</span>
            </button>
          </div>
        </div>

        {syncFeedback && (
          <div className="mb-4 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-medium flex items-center gap-2">
            {healthData.isConnected || healthData.hasManualEntry ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            )}
            <span>{syncFeedback}</span>
          </div>
        )}

        {!hasAnyData ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] p-5 text-center space-y-1">
            <p className="text-sm font-bold text-[var(--text)]">No health data yet</p>
            <p className="text-xs text-[var(--text-muted)]">
              {webApiDetected
                ? "Tap Sync to read today's steps, calories, and distance from your device, or enter them manually."
                : "Tap Enter manually to log today's steps, active calories, or distance."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Footprints className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Daily Steps
                </span>
                <span className="text-[10px] font-mono font-bold text-[var(--text-muted)]">
                  {stepPercentage}%
                </span>
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-black text-[var(--text)] tracking-tight tabular-nums">
                  {healthData.steps.toLocaleString()}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-medium">
                  Goal: {healthData.stepGoal.toLocaleString()} steps
                </div>
              </div>
              <div className="w-full bg-[var(--border)] h-2 rounded-full overflow-hidden mt-3">
                <div
                  className="bg-[var(--primary)] h-full rounded-full transition-all duration-500"
                  style={{ width: `${stepPercentage}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Active Calories
                </span>
                <span className="text-[10px] font-mono font-bold text-[var(--text-muted)]">
                  {caloriePercentage}%
                </span>
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-black text-[var(--text)] tracking-tight tabular-nums">
                  {healthData.activeCalories}{" "}
                  <span className="text-xs font-bold text-[var(--text-muted)]">kcal</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-medium">
                  Target: {healthData.calorieGoal} kcal
                </div>
              </div>
              <div className="w-full bg-[var(--border)] h-2 rounded-full overflow-hidden mt-3">
                <div
                  className="bg-[var(--primary)] h-full rounded-full transition-all duration-500"
                  style={{ width: `${caloriePercentage}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Distance
                </span>
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-black text-[var(--text)] tracking-tight tabular-nums">
                  {healthData.distanceKm}{" "}
                  <span className="text-xs font-bold text-[var(--text-muted)]">KM</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-medium truncate">
                  Source: {healthData.syncSource}
                </div>
              </div>
              <div className="text-[10px] font-mono text-[var(--text-muted)] mt-3 truncate">
                {healthData.lastSyncedAt
                  ? `Updated: ${new Date(healthData.lastSyncedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit"
                    })}`
                  : "Not updated yet"}
              </div>
            </div>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-[var(--surface)] rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[var(--border)] space-y-5 text-left">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h4 className="text-sm font-black text-[var(--text)] uppercase">
                  Manual Health Entry
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Enter your own numbers from your watch or phone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text)] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualEntry} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-[var(--text)] block mb-1">
                  Today's Step Count
                </label>
                <input
                  type="number"
                  min="0"
                  max="150000"
                  value={customStepsInput}
                  onChange={(e) => setCustomStepsInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-bold text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text)] block mb-1">
                  Active Calories Burned (kcal)
                </label>
                <input
                  type="number"
                  min="0"
                  max="15000"
                  value={customCaloriesInput}
                  onChange={(e) => setCustomCaloriesInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-bold text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text)] block mb-1">
                  Distance (km)
                </label>
                <input
                  type="number"
                  min="0"
                  max="200"
                  step="0.1"
                  value={customDistanceInput}
                  onChange={(e) => setCustomDistanceInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-bold text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text)] block mb-1">
                  Daily Step Goal
                </label>
                <input
                  type="number"
                  min="1000"
                  max="50000"
                  step="500"
                  value={customGoalInput}
                  onChange={(e) => setCustomGoalInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-bold text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                  required
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl border border-[var(--border)] text-[var(--text-muted)] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider shadow-sm cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default AppleHealthSyncCard;

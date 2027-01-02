import React, { useEffect, useMemo, useState } from "react";
import { Calendar, CheckCircle2, Copy, Eye, RefreshCw, Save, Sliders, UserCheck } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { fetchWithFirebaseAuth } from "../../lib/firebase";
import {
  ActivityType,
  MemberEnrollmentDoc,
  MemberWeeklyScheduleDoc,
  readAllMemberScheduleData,
  saveMemberEnrollment,
  saveMemberWeeklySchedule,
  VALID_ACTIVITY_TYPES,
  WEEKDAY_ORDER,
  WeekdayKey
} from "../../services/firestoreScheduleSync";
import {
  CORE_PROGRAM_CATALOG,
  getBrowserTimeZone,
  resolveDailySchedule,
  toLocalDateKey,
  WEEKDAY_LABELS,
  WEEKDAY_SHORT_LABELS
} from "../../services/universalSchedulingEngine";
import { CloudSyncStatusBadge } from "../CloudSyncStatusBadge";
import RestDayCard from "../RestDayCard";

interface AdminMemberScheduleManagerProps {
  selectedProgramId: string;
  totalWeeks: number;
  scheduleOverrides: Record<string, any>;
  onWeekCopied?: (targetWeek: number, updatedProgOverrides?: Record<string, any>) => void;
}

export const AdminMemberScheduleManager: React.FC<AdminMemberScheduleManagerProps> = ({
  selectedProgramId,
  totalWeeks,
  scheduleOverrides,
  onWeekCopied
}) => {
  const { allSystemUsers, exercises, user } = useApp();

  // Copy Week controls
  const [sourceWeek, setSourceWeek] = useState<number>(1);
  const [targetWeek, setTargetWeek] = useState<number>(Math.min(2, Math.max(2, totalWeeks)));
  const [isCopyingWeek, setIsCopyingWeek] = useState<boolean>(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  // Member selector & weekly schedule customization
  const [selectedMemberUid, setSelectedMemberUid] = useState<string>("");
  const [memberEnrollment, setMemberEnrollment] = useState<MemberEnrollmentDoc | null>(null);
  const [memberHasSavedSchedule, setMemberHasSavedSchedule] = useState<boolean>(false);
  const [selectedTrainingDays, setSelectedTrainingDays] = useState<WeekdayKey[]>([]);
  const [weekdayOverrides, setWeekdayOverrides] = useState<Partial<Record<WeekdayKey, { activityType: ActivityType; title?: string }>>>({});
  const [startDateKey, setStartDateKey] = useState<string>("");
  const [previewDateKey, setPreviewDateKey] = useState<string>(() => toLocalDateKey(new Date()));
  const [loadingMember, setLoadingMember] = useState<boolean>(false);
  const [savingMember, setSavingMember] = useState<boolean>(false);
  const [memberSaveMsg, setMemberSaveMsg] = useState<string | null>(null);
  const [memberErrorMsg, setMemberErrorMsg] = useState<string | null>(null);
  const [dailyHistory, setDailyHistory] = useState<Record<string, any>>({});

  useEffect(() => {
    if (!selectedMemberUid && allSystemUsers && allSystemUsers.length > 0) {
      setSelectedMemberUid(allSystemUsers[0].uid);
    }
  }, [allSystemUsers, selectedMemberUid]);

  // Load selected member's schedule + enrollment from Firestore / backend
  useEffect(() => {
    if (!selectedMemberUid || !selectedProgramId) return;
    let active = true;
    setLoadingMember(true);
    setMemberErrorMsg(null);

    (async () => {
      try {
        const direct = await readAllMemberScheduleData(selectedMemberUid, selectedProgramId);
        let enr = direct.enrollment;
        let wk = direct.weeklySchedule;

        if (!wk && !enr) {
          const res = await fetchWithFirebaseAuth(
            `/api/admin/member-schedule?userId=${encodeURIComponent(selectedMemberUid)}&programId=${encodeURIComponent(selectedProgramId)}`
          ).catch(() => null);
          if (res && res.ok) {
            const payload = await res.json().catch(() => ({}));
            enr = payload.enrollment || enr;
            wk = payload.weeklySchedule || wk;
          }
        }

        if (!active) return;
        setMemberEnrollment(enr || null);
        setDailyHistory(direct.dailyRoutines || {});
        setStartDateKey(enr?.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(enr.startDateKey) ? enr.startDateKey : "");
        const hasWkDays = Boolean(wk && Array.isArray(wk.selectedTrainingDays) && wk.selectedTrainingDays.length > 0);
        setMemberHasSavedSchedule(Boolean(hasWkDays || enr?.startDateKey));
        if (wk) {
          setSelectedTrainingDays(hasWkDays ? wk.selectedTrainingDays : []);
          setWeekdayOverrides(wk.weekdayOverrides || {});
        } else {
          setSelectedTrainingDays([]);
          setWeekdayOverrides({});
        }
      } catch (err: any) {
        if (active) setMemberErrorMsg(err?.message || "Failed loading member schedule.");
      } finally {
        if (active) setLoadingMember(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedMemberUid, selectedProgramId]);

  const handleToggleWeekday = (dayKey: WeekdayKey) => {
    setSelectedTrainingDays((prev) => {
      if (prev.includes(dayKey)) {
        return prev.filter((d) => d !== dayKey);
      }
      return WEEKDAY_ORDER.filter((d) => d === dayKey || prev.includes(d));
    });
  };

  const applyPresetFrequency = (count: 3 | 4 | 5 | 6 | 7) => {
    const presets: Record<number, WeekdayKey[]> = {
      3: ["mon", "wed", "fri"],
      4: ["mon", "tue", "thu", "fri"],
      5: ["mon", "tue", "wed", "thu", "fri"],
      6: ["mon", "tue", "wed", "thu", "fri", "sat"],
      7: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
    };
    setSelectedTrainingDays(presets[count]);
  };

  const handleCopyWeek = async () => {
    setIsCopyingWeek(true);
    setCopyFeedback(null);
    setCopyError(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/programs/copy-week", {
        method: "POST",
        body: JSON.stringify({
          programId: selectedProgramId,
          sourceWeek,
          targetWeek
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed copying week schedule.");
      }
      setCopyFeedback(`Copied Week ${sourceWeek} -> Week ${targetWeek} (${data.copiedSlotsCount || 7} day slots synced to Cloud Firestore).`);
      if (onWeekCopied) {
        onWeekCopied(targetWeek, data.programOverrides);
      }
    } catch (err: any) {
      setCopyError(err?.message || "Could not copy week schedule.");
    } finally {
      setIsCopyingWeek(false);
    }
  };

  const handleSaveMemberSchedule = async () => {
    if (!selectedMemberUid) return;
    if (selectedTrainingDays.length === 0) {
      setMemberErrorMsg("Select at least one training day (or click a frequency preset) before saving.");
      return;
    }
    setSavingMember(true);
    setMemberSaveMsg(null);
    setMemberErrorMsg(null);

    const tz = memberEnrollment?.timeZone || getBrowserTimeZone();
    const catalogMeta = CORE_PROGRAM_CATALOG.find((c) => c.id === selectedProgramId);
    const totalDays = memberEnrollment?.totalDays || catalogMeta?.totalDays || 0;
    const effectiveStartDateKey = startDateKey || toLocalDateKey(new Date(), tz);

    const weeklyPayload: Omit<MemberWeeklyScheduleDoc, "userId" | "updatedAt"> = {
      programId: selectedProgramId,
      trainingDaysPerWeek: selectedTrainingDays.length,
      selectedTrainingDays,
      weekdayOverrides,
      timeZone: tz,
      updatedBy: user?.email || "admin"
    };

    const enrollmentPayload: Omit<MemberEnrollmentDoc, "userId" | "updatedAt"> = {
      programId: selectedProgramId,
      startDateKey: effectiveStartDateKey,
      timeZone: tz,
      track: memberEnrollment?.track || "beginner",
      status: memberEnrollment?.status || "active",
      totalDays
    };

    try {
      const [clientWeeklyRes, clientEnrRes, apiRes] = await Promise.all([
        saveMemberWeeklySchedule(selectedMemberUid, weeklyPayload),
        saveMemberEnrollment(selectedMemberUid, enrollmentPayload),
        fetchWithFirebaseAuth("/api/admin/member-schedule", {
          method: "POST",
          body: JSON.stringify({
            userId: selectedMemberUid,
            programId: selectedProgramId,
            weeklySchedule: weeklyPayload,
            enrollment: enrollmentPayload
          })
        }).catch(() => null)
      ]);

      const apiOk = Boolean(apiRes && apiRes.ok);
      if (!clientWeeklyRes.ok && !apiOk) {
        throw new Error(clientWeeklyRes.error || "Failed saving member weekly schedule to Firestore.");
      }
      if (!clientEnrRes.ok && !apiOk) {
        throw new Error(clientEnrRes.error || "Failed saving member enrollment.");
      }
      setStartDateKey(effectiveStartDateKey);
      setMemberHasSavedSchedule(true);
      setMemberSaveMsg(
        `Saved ${selectedTrainingDays.length}-day/week schedule (${selectedTrainingDays.map((d) => WEEKDAY_SHORT_LABELS[d]).join(", ")}) for member.`
      );
    } catch (err: any) {
      setMemberErrorMsg(err?.message || "Failed updating member schedule.");
    } finally {
      setSavingMember(false);
    }
  };

  const catalogMeta = useMemo(
    () => CORE_PROGRAM_CATALOG.find((c) => c.id === selectedProgramId),
    [selectedProgramId]
  );

  // Live Member Daily View Preview (uses real member settings — never hardcoded mocks)
  const livePreview = useMemo(() => {
    const memberTz = memberEnrollment?.timeZone || getBrowserTimeZone();
    const previewWeekly: MemberWeeklyScheduleDoc | null =
      selectedTrainingDays.length > 0 || Object.keys(weekdayOverrides).length > 0
        ? {
            userId: selectedMemberUid || "preview",
            programId: selectedProgramId,
            trainingDaysPerWeek: selectedTrainingDays.length,
            selectedTrainingDays,
            weekdayOverrides,
            timeZone: memberTz
          }
        : null;
    const previewEnrollment: MemberEnrollmentDoc | null = startDateKey
      ? {
          userId: selectedMemberUid || "preview",
          programId: selectedProgramId,
          startDateKey,
          timeZone: memberTz,
          track: memberEnrollment?.track || "beginner",
          status: memberEnrollment?.status || "active",
          totalDays: memberEnrollment?.totalDays || catalogMeta?.totalDays || 0
        }
      : null;
    return resolveDailySchedule({
      programId: selectedProgramId,
      targetDate: previewDateKey,
      timeZone: memberTz,
      track: memberEnrollment?.track || "beginner",
      tier: "beginner",
      allExercises: exercises || [],
      scheduleOverrides,
      memberWeeklySchedule: previewWeekly,
      enrollment: previewEnrollment
    });
  }, [selectedMemberUid, selectedProgramId, selectedTrainingDays, weekdayOverrides, startDateKey, previewDateKey, memberEnrollment, catalogMeta, exercises, scheduleOverrides]);

  const previewHistoryRecord = dailyHistory[previewDateKey];

  return (
    <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-7 space-y-6 text-[#171717] dark:text-white">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-white/10">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-[#9A7B1C] dark:text-[#D4AF37] flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" />
            <span>Universal Week Duplicator & Member Schedule Personalizer</span>
          </p>
          <h3 className="text-lg sm:text-xl font-black text-[#171717] dark:text-white mt-1">
            Copy Weeks & Customize Member Training Days (Preserves Completed History)
          </h3>
        </div>
        <CloudSyncStatusBadge />
      </div>

      {/* 1. COPY WEEK PANEL */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#F7F7F7] dark:bg-black/70 border border-[#E5E5E5] dark:border-white/10 space-y-3">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block mb-1">
                Source Week
              </label>
              <select
                value={sourceWeek}
                onChange={(e) => setSourceWeek(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-white/15 text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] outline-none"
              >
                {Array.from({ length: Math.min(26, Math.max(1, totalWeeks)) }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>Week {w}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block mb-1">
                Target Week
              </label>
              <select
                value={targetWeek}
                onChange={(e) => setTargetWeek(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-white/15 text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] outline-none"
              >
                {Array.from({ length: Math.min(26, Math.max(2, totalWeeks)) }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>Week {w}</option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 flex items-end">
              <button
                type="button"
                onClick={handleCopyWeek}
                disabled={isCopyingWeek}
                className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {isCopyingWeek ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
                <span>{isCopyingWeek ? "Copying..." : "Copy Week"}</span>
              </button>
            </div>
          </div>
        </div>

        {copyFeedback && (
          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{copyFeedback}</span>
          </p>
        )}
        {copyError && (
          <p className="text-xs font-bold text-rose-600 dark:text-[#FF8A80]">{copyError}</p>
        )}
      </div>

      {/* 2. MEMBER CUSTOMIZATION & LIVE DAILY VIEW PREVIEW */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Customize Member Weekly Schedule */}
        <div className="xl:col-span-7 p-4 sm:p-5 rounded-2xl bg-[#F7F7F7] dark:bg-black/70 border border-[#E5E5E5] dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
              <span>Customize Member Weekly Schedule</span>
            </h4>
            {loadingMember && (
              <span className="text-[11px] text-[#9A7B1C] dark:text-[#D4AF37] flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" /> Loading member...
              </span>
            )}
          </div>

          {!loadingMember && !memberHasSavedSchedule && selectedMemberUid && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-600/40 text-xs font-bold text-amber-900 dark:text-amber-200">
              No schedule configured for this member yet. Pick their training days and start date below, then click Save.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block mb-1">
                Select Member
              </label>
              <select
                value={selectedMemberUid}
                onChange={(e) => setSelectedMemberUid(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-white/15 text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] outline-none"
              >
                {(allSystemUsers || []).map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName || m.email} ({m.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block mb-1">
                Enrollment Start Date
              </label>
              <input
                type="date"
                value={startDateKey}
                onChange={(e) => setStartDateKey(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-white/15 text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] outline-none"
              />
            </div>
          </div>

          {/* Preset Weekly Frequency Buttons */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block">
              Weekly Frequency Preset ({selectedTrainingDays.length} Training Days / Week)
            </span>
            <div className="flex flex-wrap gap-2">
              {([3, 4, 5, 6, 7] as const).map((freq) => (
                <button
                  key={freq}
                  type="button"
                  onClick={() => applyPresetFrequency(freq)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    selectedTrainingDays.length === freq
                      ? "bg-[#E53935] border-[#E53935] text-white"
                      : "bg-white dark:bg-[#18181D] border-[#D4D4D4] dark:border-white/15 text-[#444444] dark:text-neutral-300 hover:border-[#999999] dark:hover:border-white/35"
                  }`}
                >
                  {freq} Days/Wk
                </button>
              ))}
            </div>
          </div>

          {/* Weekday Active Toggles + Explicit Activity Override */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block">
              Active Training Days & Per-Weekday Activity Override
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WEEKDAY_ORDER.map((dayKey) => {
                const isActive = selectedTrainingDays.includes(dayKey);
                const overrideVal = weekdayOverrides[dayKey]?.activityType || (isActive ? "WORKOUT" : "REST");
                return (
                  <div
                    key={dayKey}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                      isActive
                        ? "bg-white dark:bg-[#18181D] border-[#D4AF37]/60 dark:border-[#D4AF37]/40 shadow-2xs"
                        : "bg-[#EAEAEA]/60 dark:bg-black/50 border-[#D4D4D4] dark:border-white/10 opacity-85"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleWeekday(dayKey)}
                      className="flex items-center gap-2 text-xs font-bold text-left cursor-pointer min-w-0"
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                          isActive ? "bg-[#E53935] border-[#E53935]" : "border-[#999999] dark:border-white/30"
                        }`}
                      />
                      <span className="text-[#171717] dark:text-white truncate">{WEEKDAY_LABELS[dayKey]}</span>
                    </button>

                    <select
                      value={overrideVal}
                      onChange={(e) => {
                        const act = e.target.value as ActivityType;
                        setWeekdayOverrides((prev) => ({
                          ...prev,
                          [dayKey]: { activityType: act }
                        }));
                        if (act !== "REST" && !isActive) {
                          handleToggleWeekday(dayKey);
                        } else if (act === "REST" && isActive) {
                          handleToggleWeekday(dayKey);
                        }
                      }}
                      className="px-2 py-1 rounded-lg bg-[#F7F7F7] dark:bg-black border border-[#D4D4D4] dark:border-white/15 text-[11px] font-bold text-[#171717] dark:text-white"
                    >
                      {VALID_ACTIVITY_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveMemberSchedule}
              disabled={savingMember || !selectedMemberUid}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 transition disabled:opacity-50 cursor-pointer"
            >
              {savingMember ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{savingMember ? "Saving Schedule..." : "Save Member Weekly Schedule"}</span>
            </button>
          </div>

          {memberSaveMsg && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{memberSaveMsg}</p>}
          {memberErrorMsg && <p className="text-xs font-bold text-rose-600 dark:text-[#FF8A80]">{memberErrorMsg}</p>}
        </div>

        {/* Right: Preview Member Daily View */}
        <div className="xl:col-span-5 p-4 sm:p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/40 dark:border-[#D4AF37]/30 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
              <span>Preview Member Daily View</span>
            </h4>
            <span className="text-[11px] font-mono text-[#9A7B1C] dark:text-[#D4AF37] font-bold">
              Week {livePreview.weekNumber} · Day {livePreview.dayNumber}
            </span>
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 block mb-1 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Preview Calendar Date (Timezone: {memberEnrollment?.timeZone || getBrowserTimeZone()})</span>
            </label>
            <input
              type="date"
              value={previewDateKey}
              onChange={(e) => setPreviewDateKey(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-black border border-[#D4D4D4] dark:border-white/15 text-xs font-bold text-[#171717] dark:text-white focus:border-[#D4AF37] outline-none"
            />
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-black border border-[#E5E5E5] dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-[#9A7B1C] dark:text-[#D4AF37]">
                {livePreview.weekdayLabel} ({livePreview.dateKey})
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                  livePreview.activityType === "REST"
                    ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40"
                    : livePreview.activityType === "CARDIO"
                    ? "bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/40"
                    : livePreview.activityType === "UNASSIGNED"
                    ? "bg-[#EAEAEA] dark:bg-neutral-800 text-[#444444] dark:text-neutral-300 border border-[#D4D4D4] dark:border-white/20"
                    : livePreview.activityType === "COMBINED"
                    ? "bg-amber-50 dark:bg-amber-950 text-[#9A7B1C] dark:text-[#D4AF37] border border-amber-300 dark:border-[#D4AF37]/40"
                    : "bg-[#E53935]/10 dark:bg-[#E53935]/20 text-[#C62828] dark:text-[#FF8A80] border border-[#E53935]/30 dark:border-[#E53935]/40"
                }`}
              >
                {livePreview.activityType}
              </span>
            </div>

            <h5 className="text-base font-black text-[#171717] dark:text-white">{livePreview.title}</h5>

            {previewHistoryRecord?.completed && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Completed History Preserved ({previewHistoryRecord.completedAtIso || "Recorded"})
              </div>
            )}

            {livePreview.isRestDay && (
              <div className="pt-1 space-y-3">
                <RestDayCard
                  programId={selectedProgramId}
                  programName={catalogMeta?.name || selectedProgramId}
                  dayNumber={livePreview.dayNumber}
                  totalDays={livePreview.totalDays || undefined}
                  weekdayLabel={livePreview.weekdayLabel}
                  dateKey={livePreview.dateKey}
                  restNotes={livePreview.restNotes}
                  nextTrainingWeekdayLabel={livePreview.nextTrainingWeekdayLabel}
                  nextTrainingDateKey={livePreview.nextTrainingDateKey}
                  disableAutoLog={true}
                />
                <button
                  type="button"
                  onClick={() => {
                    const wdKey = livePreview.weekdayKey;
                    setSelectedTrainingDays((prev) =>
                      prev.includes(wdKey) ? prev : WEEKDAY_ORDER.filter((d) => d === wdKey || prev.includes(d))
                    );
                    setWeekdayOverrides((prev) => ({
                      ...prev,
                      [wdKey]: { activityType: "WORKOUT" }
                    }));
                  }}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider cursor-pointer transition"
                >
                  Turn {livePreview.weekdayLabel} Into Workout Day
                </button>
              </div>
            )}

            {livePreview.isUnassigned && (
              <p className="text-xs text-[#555555] dark:text-neutral-400">
                Unassigned schedule slot — honest empty state shown to member (zero invented workouts).
              </p>
            )}

            {livePreview.cardioPlan && (
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-500/30 text-xs space-y-1">
                <p className="font-bold text-sky-800 dark:text-sky-200">
                  Cardio Protocol: {livePreview.cardioPlan.distance} ({livePreview.cardioPlan.durationMinutes} mins)
                </p>
                <p className="text-[#444444] dark:text-neutral-300">{livePreview.cardioPlan.instructions}</p>
              </div>
            )}

            {livePreview.workoutExercises.length > 0 && (
              <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {livePreview.workoutExercises.map((ex, i) => (
                  <li key={ex.id || i} className="text-xs text-[#171717] dark:text-neutral-200 flex items-center justify-between gap-2 bg-[#F7F7F7] dark:bg-white/5 px-2.5 py-1.5 rounded-lg">
                    <span className="font-bold truncate">{i + 1}. {ex.exerciseName}</span>
                    <span className="text-[#9A7B1C] dark:text-[#D4AF37] font-mono shrink-0">{ex.sets} × {ex.reps}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

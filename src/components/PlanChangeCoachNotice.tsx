import React, { useEffect, useState } from "react";
import { MessageSquareText, X } from "lucide-react";
import {
  dismissPlanChangeNotice,
  fetchLatestPlanChangeRemote,
  getLatestPlanChange,
  isPlanChangeDismissed,
  subscribePlanChanges,
  type PlanChangeNoticeRecord,
} from "../services/planChangeService";

interface PlanChangeCoachNoticeProps {
  userId?: string;
  onOpenCoach?: () => void;
}

export default function PlanChangeCoachNotice({
  userId,
  onOpenCoach,
}: PlanChangeCoachNoticeProps) {
  const [notice, setNotice] = useState<PlanChangeNoticeRecord | null>(() => {
    const latest = getLatestPlanChange(userId);
    return latest && !isPlanChangeDismissed(userId, latest.id) ? latest : null;
  });

  useEffect(() => {
    let active = true;
    const latestLocal = getLatestPlanChange(userId);
    setNotice(latestLocal && !isPlanChangeDismissed(userId, latestLocal.id) ? latestLocal : null);
    void fetchLatestPlanChangeRemote(userId).then((remote) => {
      if (!active || !remote) return;
      setNotice(isPlanChangeDismissed(userId, remote.id) ? null : remote);
    });
    const unsub = subscribePlanChanges((rec) => {
      if (!active) return;
      setNotice(rec && !isPlanChangeDismissed(userId, rec.id) ? rec : null);
    }, userId);
    return () => {
      active = false;
      unsub();
    };
  }, [userId]);

  if (!notice) return null;

  return (
    <div
      data-testid="coach-plan-change-notice"
      className="rounded-2xl bg-[var(--surface)] border border-[#E10600]/30 p-3.5 shadow-xs space-y-1.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#E10600]/12 border border-[#E10600]/30 text-[#E10600] flex items-center justify-center shrink-0">
            <MessageSquareText className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#E10600] leading-tight">
              {notice.title}
            </p>
            <p className="text-[11px] text-[var(--fg-muted)] leading-tight">
              Coach Aura · {new Date(notice.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            dismissPlanChangeNotice(userId, notice.id);
            setNotice(null);
          }}
          aria-label="Dismiss coach plan update"
          className="p-1 rounded-lg text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="text-xs text-[var(--fg)] space-y-1 pl-9">
        <p>
          <span className="font-bold">What changed: </span>
          {notice.whatChanged}
        </p>
        <p className="text-[var(--fg-muted)]">
          <span className="font-bold text-[var(--fg)]">Why: </span>
          {notice.why}
        </p>
        {onOpenCoach && (
          <button
            type="button"
            onClick={onOpenCoach}
            className="text-[11px] font-bold text-[#E10600] hover:underline pt-0.5 cursor-pointer"
          >
            Ask Coach Aura about this change
          </button>
        )}
      </div>
    </div>
  );
}

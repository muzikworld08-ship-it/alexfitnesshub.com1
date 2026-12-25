import React, { useEffect, useState } from "react";
import { AlertTriangle, ShieldCheck, Trash2 } from "lucide-react";
import { doc, updateDoc } from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../../lib/firestoreDiagnostics";

export const INJURY_AREA_OPTIONS = [
  "Knee",
  "Lower back",
  "Upper back",
  "Shoulder",
  "Elbow",
  "Wrist",
  "Hip",
  "Ankle",
];

const LOCAL_KEY_PREFIX = "afh_injury_memory_v1_";

export interface InjuryMemoryState {
  enabled: boolean;
  consentAt: string | null;
  injuries: string[];
}

export function loadLocalInjuryMemory(uid?: string): InjuryMemoryState {
  if (typeof window === "undefined") {
    return { enabled: false, consentAt: null, injuries: [] };
  }
  try {
    const raw = window.localStorage.getItem(`${LOCAL_KEY_PREFIX}${uid || "guest"}`);
    if (!raw) return { enabled: false, consentAt: null, injuries: [] };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      consentAt: typeof parsed?.consentAt === "string" ? parsed.consentAt : null,
      injuries: Array.isArray(parsed?.injuries) ? parsed.injuries.slice(0, 8) : [],
    };
  } catch {
    return { enabled: false, consentAt: null, injuries: [] };
  }
}

export function saveLocalInjuryMemory(uid: string | undefined, state: InjuryMemoryState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${LOCAL_KEY_PREFIX}${uid || "guest"}`,
      JSON.stringify(state)
    );
  } catch {}
}

export function clearLocalInjuryMemory(uid?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${LOCAL_KEY_PREFIX}${uid || "guest"}`);
  } catch {}
}

interface InjuryMemoryConsentCardProps {
  uid?: string;
  onMemoryChange: (state: InjuryMemoryState) => void;
}

export default function InjuryMemoryConsentCard({
  uid,
  onMemoryChange,
}: InjuryMemoryConsentCardProps) {
  const [state, setState] = useState<InjuryMemoryState>(() => loadLocalInjuryMemory(uid));
  const [confirmForget, setConfirmForget] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadLocalInjuryMemory(uid);
    setState(loaded);
    onMemoryChange(loaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const persist = async (next: InjuryMemoryState, successMessage: string) => {
    setState(next);
    saveLocalInjuryMemory(uid, next);
    onMemoryChange(next);
    setNotice(null);

    if (uid && uid !== "guest" && db && !isMockFirebase) {
      setSaving(true);
      try {
        await updateDoc(doc(db, "users", uid), {
          injuryMemoryEnabled: next.enabled,
          injuryMemoryConsentAt: next.consentAt,
          rememberedInjuries: next.enabled ? next.injuries : [],
        });
        recordFirestoreWrite("users", 1);
        recordFirestoreSuccess();
      } catch (err: any) {
        recordFirestoreError(
          "users",
          String(err?.code || "unknown"),
          String(err?.message || err),
          isQuotaErrorObject(err)
        );
      } finally {
        setSaving(false);
      }
    }
    setNotice(successMessage);
  };

  const handleToggle = () => {
    if (state.enabled) {
      void persist(
        { enabled: false, consentAt: null, injuries: [] },
        "Injury memory turned off."
      );
    } else {
      void persist(
        {
          enabled: true,
          consentAt: new Date().toISOString(),
          injuries: state.injuries,
        },
        "Injury memory enabled with your consent."
      );
    }
  };

  const toggleArea = (area: string) => {
    const nextInjuries = state.injuries.includes(area)
      ? state.injuries.filter((a) => a !== area)
      : [...state.injuries, area];
    void persist(
      { ...state, injuries: nextInjuries },
      nextInjuries.length ? "Updated remembered areas." : "No injury areas selected."
    );
  };

  const handleForgetAll = async () => {
    clearLocalInjuryMemory(uid);
    setConfirmForget(false);
    await persist(
      { enabled: false, consentAt: null, injuries: [] },
      "Your saved health & injury info has been deleted."
    );
  };

  return (
    <section
      aria-labelledby="injury-memory-heading"
      className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 text-[var(--primary)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3
              id="injury-memory-heading"
              className="text-xs sm:text-sm font-black uppercase tracking-tight text-[var(--fg)]"
            >
              Injury Memory (Optional)
            </h3>
            <p className="text-[11px] text-[var(--fg-muted)] leading-snug mt-0.5">
              By turning this on, you consent to saving selected joint or injury areas so the AI Coach can tailor safer exercise tips. We never diagnose medical conditions — for pain, consult a healthcare professional.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={state.enabled}
          aria-label="Enable optional injury memory"
          disabled={saving}
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
            state.enabled
              ? "bg-[var(--primary)] border-[var(--primary)]"
              : "bg-[var(--surface-2)] border-[var(--line)]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              state.enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {state.enabled && (
        <div className="space-y-2 pt-1 border-t border-[var(--line)]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block">
            Select areas you want the coach to keep in mind
          </span>
          <div className="flex flex-wrap gap-1.5">
            {INJURY_AREA_OPTIONS.map((area) => {
              const active = state.injuries.includes(area);
              return (
                <button
                  key={area}
                  type="button"
                  onClick={() => toggleArea(area)}
                  className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                    active
                      ? "bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300"
                      : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                  }`}
                >
                  {area}
                </button>
              );
            })}
          </div>
          {state.injuries.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 flex items-start gap-2 text-[11px] text-[var(--fg)]">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Active reminder for AI Coach only: {state.injuries.join(", ")}. You can turn this off or forget your health info anytime.
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--line)]">
        <span className="text-[11px] text-[var(--fg-muted)]">
          {notice || (state.enabled ? "Consent active." : "Off by default — no health info saved.")}
        </span>

        {confirmForget ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleForgetAll()}
              className="min-h-[32px] px-2.5 rounded-lg bg-[var(--danger)] text-white text-[11px] font-bold cursor-pointer"
            >
              Confirm Forget
            </button>
            <button
              type="button"
              onClick={() => setConfirmForget(false)}
              className="min-h-[32px] px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmForget(true)}
            className="min-h-[32px] px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--danger)] text-[11px] font-bold text-[var(--danger)] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Forget my health info</span>
          </button>
        )}
      </div>
    </section>
  );
}

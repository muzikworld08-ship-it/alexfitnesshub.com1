import React, { useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { AlertCircle, CheckCircle2, UserCheck } from "lucide-react";
import { db, auth } from "../lib/firebase";
import { useApp } from "../context/AppContext";
import { normalizeUserGender } from "../utils/audienceFilter";

/**
 * Prompts signed-in users who do not yet have a Female or Male gender saved
 * in their Firestore profile to choose one before viewing gender-scoped content.
 */
export default function GenderSelectionModal() {
  const { user, updateProfileDetails } = useApp();
  const isAuthenticated = Boolean(user?.uid);
  const [selected, setSelected] = useState<"Female" | "Male" | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAuthenticated || !user?.uid) return null;

  const savedGender = normalizeUserGender(user.gender);
  if (savedGender === "Female" || savedGender === "Male") return null;

  const isAdmin =
    user.role === "admin" ||
    String(user.email || "").toLowerCase() === "muzikworld08@gmail.com";
  // Admins can still pick, but don't block the admin desk on login
  if (isAdmin) return null;

  const handleSave = async () => {
    if (!selected) {
      setError("Please select Female or Male to continue.");
      return;
    }
    if (!db || !auth?.currentUser?.uid) {
      setError("Sign-in session unavailable. Please refresh and sign in again.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setDoc(
        doc(db, "users", auth.currentUser.uid),
        {
          gender: selected,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      if (typeof updateProfileDetails === "function") {
        await updateProfileDetails({ gender: selected });
      }
    } catch (err: any) {
      setError(err?.message || "Could not save your selection to Cloud Firestore. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gender-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-6 shadow-2xl space-y-5">
        <div className="space-y-2 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E10600]/10 text-[#E10600] flex items-center justify-center">
            <UserCheck className="w-6 h-6" />
          </div>
          <h2 id="gender-modal-title" className="text-xl font-black text-[#171717] dark:text-white tracking-tight">
            Personalize Your Training Feed
          </h2>
          <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
            Choose your profile audience so AlexFitnessHub shows only workouts, challenges, and AI plans tailored for you.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {(["Female", "Male"] as const).map((option) => {
            const active = selected === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setSelected(option);
                  setError(null);
                }}
                className={`min-h-[52px] rounded-2xl border-2 font-black text-sm tracking-wide transition cursor-pointer flex items-center justify-center gap-2 ${
                  active
                    ? "border-[#E10600] bg-[#E10600]/10 text-[#E10600]"
                    : "border-[#E5E5E5] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white hover:border-[#E10600]/60"
                }`}
              >
                {active && <CheckCircle2 className="w-4 h-4" />}
                <span>{option}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !selected}
          className="w-full min-h-[48px] rounded-2xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-50 text-white text-xs font-black uppercase tracking-widest transition cursor-pointer"
        >
          {saving ? "Saving to Cloud..." : "Save & Continue"}
        </button>
      </div>
    </div>
  );
}

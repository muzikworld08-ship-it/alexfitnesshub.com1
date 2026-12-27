import React, { useRef, useState } from "react";
import { Loader2, Mic, MicOff, Plus, Sparkles } from "lucide-react";
import { auth } from "../../lib/firebase";
import { apiFetch } from "../../platform/apiClient";
import { InlineValidationText, triggerRecordHaptic } from "../ui/InteractivePrimitives";
import EditableEstimatedIngredients, {
  sumMealIngredients,
  type EditableMealIngredient,
} from "./EditableEstimatedIngredients";
import { buildClientTimeContextPayload } from "../../services/dateTimeService";

interface ParsedMeal {
  mealName: string;
  items: Array<{
    name: string;
    portion: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }>;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  nutritionSource: string;
}

interface VoiceMealLoggerProps {
  onLogMeal?: (meal: {
    name: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export default function VoiceMealLogger({ onLogMeal }: VoiceMealLoggerProps) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedMeal | null>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  const toggleMic = () => {
    setError(null);
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setError("Voice dictation isn't available in this browser — type your meal below instead.");
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
          setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setListening(false);
        setError("Microphone capture failed or permission was denied.");
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setError("Could not start microphone input.");
    }
  };

  const handleParse = async () => {
    if (text.trim().length < 3) {
      setError("Speak or type what you ate first.");
      return;
    }
    setError(null);
    setParsing(true);
    setParsed(null);
    try {
      const token = await auth.currentUser?.getIdToken().catch(() => "");
      const res = await apiFetch("/api/nutrition/parse-text", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text: text.trim(),
          clientTimeContext: buildClientTimeContextPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Could not parse your meal right now.");
        return;
      }
      setParsed(data as ParsedMeal);
      triggerRecordHaptic(18);
    } catch {
      setError("Network error while parsing meal text.");
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            Voice &amp; Text Meal Log
          </h3>
          <p className="text-[11px] text-[var(--fg-muted)]">
            Speak or type a meal to get an <strong>Estimated</strong> macro breakdown.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleMic}
          aria-label={listening ? "Stop recording" : "Speak meal"}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all ${
            listening
              ? "bg-[var(--danger)] text-white animate-pulse"
              : "bg-[var(--primary)] text-white"
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
      </div>

      <textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='e.g., "Two boiled eggs, one cup of oats, and a small banana"'
        className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
      />

      <button
        type="button"
        disabled={parsing}
        onClick={() => void handleParse()}
        className="w-full h-10 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
      >
        {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        <span>{parsing ? "Estimating..." : "Estimate Meal"}</span>
      </button>

      <InlineValidationText error={error} />

      {parsed && (
        <div className="rounded-xl bg-[var(--surface-2)] p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[var(--fg)]">{parsed.mealName}</span>
            <span className="text-[10px] font-black uppercase text-[var(--warning)]">Estimated</span>
          </div>
          <p className="font-semibold text-[var(--fg)] tabular-nums">
            ~{parsed.totalCalories} kcal · P {parsed.totalProteinG}g · C {parsed.totalCarbsG}g · F {parsed.totalFatG}g
          </p>
          <EditableEstimatedIngredients
            items={parsed.items}
            onChange={(nextItems: EditableMealIngredient[]) => {
              const totals = sumMealIngredients(nextItems);
              setParsed({
                ...parsed,
                items: nextItems,
                totalCalories: totals.calories,
                totalProteinG: totals.proteinG,
                totalCarbsG: totals.carbsG,
                totalFatG: totals.fatG,
              });
            }}
          />
          {onLogMeal && (
            <button
              type="button"
              onClick={() => {
                onLogMeal({
                  name: parsed.mealName,
                  calories: parsed.totalCalories,
                  proteinG: parsed.totalProteinG,
                  carbsG: parsed.totalCarbsG,
                  fatG: parsed.totalFatG,
                });
                setParsed(null);
                setText("");
              }}
              className="w-full h-9 rounded-lg bg-[var(--primary)] text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add to Food Log
            </button>
          )}
        </div>
      )}
    </div>
  );
}

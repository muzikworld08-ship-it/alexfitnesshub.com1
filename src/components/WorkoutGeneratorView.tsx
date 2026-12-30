import React, { useState } from "react";
import { Sparkles, Cpu, Dumbbell, Apple, PlusCircle, CheckCircle2, Loader2, ArrowRight } from "lucide-react";
import PageHero from "./PageHero";
import { callGroqAiChat, extractJsonFromAiReply } from "../server/groqService";
import { triggerHapticImpact, triggerHapticNotification } from "../utils/haptics";

export default function WorkoutGeneratorView({ setView }: { setView?: (v: string) => void }) {
  const [goal, setGoal] = useState("Hypertrophy & Muscle Growth");
  const [level, setLevel] = useState("Intermediate");
  const [environment, setEnvironment] = useState("Gym");
  const [generating, setGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<{
    title: string;
    macroTargets: { calories: number; protein: number; carbs: number; fats: number };
    workouts: Array<{ title: string; focus: string; exercises: Array<{ name: string; sets: string; reps: string }> }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerHapticImpact();
    setGenerating(true);
    setError(null);

    try {
      const prompt = `Generate a structured 3-day workout split and daily macro targets for a ${level} athlete with goal "${goal}" training in a ${environment} environment. Return valid JSON with keys: title (string), macroTargets ({calories, protein, carbs, fats}), workouts ([{title, focus, exercises:[{name, sets, reps}]}])`;
      const res = await callGroqAiChat({
        systemInstruction: "You are an elite master strength coach and sports nutritionist. Return only valid JSON.",
        userMessage: prompt,
        jsonMode: true,
      });

      if (!res.ok || !res.reply) {
        throw new Error(res.error || "AI generation failed.");
      }

      const parsed = extractJsonFromAiReply(res.reply);
      if (!parsed.ok || !parsed.data) {
        throw new Error("Could not parse AI response JSON.");
      }

      setGeneratedPlan(parsed.data);
      void triggerHapticNotification();
    } catch (err: any) {
      setError(err?.message || "Failed to generate AI workout and macro plan. Please retry.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8 text-white">
      <PageHero
        title="AI Workout & Macro Plan Generator"
        description="Generate customized multi-day workout splits and precision macro nutrition targets instantly."
      />

      <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 md:p-8 shadow-xl space-y-6">
        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">Primary Goal</label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-neutral-950 border border-neutral-800 text-sm font-bold text-white focus:outline-none focus:border-red-500"
            >
              <option>Hypertrophy & Muscle Growth</option>
              <option>Raw Strength & Powerlifting</option>
              <option>Fat Loss & Athletic Shred</option>
              <option>Functional Mobility & Endurance</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">Training Level</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-neutral-950 border border-neutral-800 text-sm font-bold text-white focus:outline-none focus:border-red-500"
            >
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">Environment</label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-neutral-950 border border-neutral-800 text-sm font-bold text-white focus:outline-none focus:border-red-500"
            >
              <option>Gym</option>
              <option>Home</option>
              <option>Both</option>
            </select>
          </div>

          <div className="md:col-span-3 pt-2 flex items-center justify-between">
            {error && <span className="text-xs text-red-500 font-medium">{error}</span>}
            <button
              type="submit"
              disabled={generating}
              className="ml-auto min-h-[48px] px-8 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-sm flex items-center gap-2 shadow-lg shadow-red-600/30 cursor-pointer disabled:opacity-50"
            >
              {generating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
              <span>{generating ? "Generating AI Plan..." : "Generate AI Workout & Macros"}</span>
            </button>
          </div>
        </form>

        {generatedPlan && (
          <div className="mt-8 border-t border-neutral-800 pt-6 space-y-6 animate-fade-in">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <span className="text-xs text-red-500 font-black uppercase tracking-wider">AI Generated Routine</span>
                <h3 className="text-xl font-black">{generatedPlan.title}</h3>
              </div>
              {generatedPlan.macroTargets && (
                <div className="flex items-center gap-3 bg-neutral-950 border border-neutral-800 rounded-2xl p-4">
                  <div className="text-center px-3 border-r border-neutral-800">
                    <span className="text-[10px] text-neutral-400 uppercase block font-bold">Calories</span>
                    <span className="text-sm font-black text-red-500">{generatedPlan.macroTargets.calories} kcal</span>
                  </div>
                  <div className="text-center px-3 border-r border-neutral-800">
                    <span className="text-[10px] text-neutral-400 uppercase block font-bold">Protein</span>
                    <span className="text-sm font-black text-emerald-400">{generatedPlan.macroTargets.protein}g</span>
                  </div>
                  <div className="text-center px-3 border-r border-neutral-800">
                    <span className="text-[10px] text-neutral-400 uppercase block font-bold">Carbs</span>
                    <span className="text-sm font-black text-amber-400">{generatedPlan.macroTargets.carbs}g</span>
                  </div>
                  <div className="text-center px-3">
                    <span className="text-[10px] text-neutral-400 uppercase block font-bold">Fats</span>
                    <span className="text-sm font-black text-blue-400">{generatedPlan.macroTargets.fats}g</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {generatedPlan.workouts?.map((w, idx) => (
                <div key={idx} className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 space-y-4">
                  <div className="border-b border-neutral-800 pb-3">
                    <span className="text-[11px] font-bold text-red-500 uppercase tracking-wider">Session {idx + 1}</span>
                    <h4 className="font-bold text-sm text-white">{w.title}</h4>
                    <p className="text-xs text-neutral-400">{w.focus}</p>
                  </div>
                  <div className="space-y-2">
                    {w.exercises?.map((ex, exIdx) => (
                      <div key={exIdx} className="bg-neutral-900 border border-neutral-800/80 rounded-xl p-3 text-xs flex items-center justify-between">
                        <span className="font-bold text-neutral-200">{ex.name}</span>
                        <span className="font-mono text-neutral-400">{ex.sets} • {ex.reps}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => {
                  void triggerHapticImpact();
                  setView?.("challenges");
                }}
                className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <span>Save to My Training Hub</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

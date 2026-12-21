import React, { useState, useMemo } from "react";
import { X, Search, Dumbbell, Play, ShieldAlert, Award, Heart, CheckCircle2, ChevronRight, Plus } from "lucide-react";
import { Exercise } from "../../data/exercises";
import { DailyWorkoutExerciseItem } from "../../types/dailyWorkout";
import { useApp } from "../../context/AppContext";

interface MasterLibraryBrowserModalProps {
  onClose: () => void;
  onAddExerciseToRoutine?: (exercise: DailyWorkoutExerciseItem) => void;
}

export default function MasterLibraryBrowserModal({
  onClose,
  onAddExerciseToRoutine
}: MasterLibraryBrowserModalProps) {
  const { exercises: customExercises } = useApp();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);

  const customLibrary = useMemo(
    () => (Array.isArray(customExercises) ? customExercises : []).filter(e => String(e?.id || "").startsWith("custom_ex_")),
    [customExercises]
  );

  const categories = useMemo(() => {
    return [
      { id: "all", label: `All Custom Exercises (${customLibrary.length})` },
      { id: "immortal", label: "90 Days Immortal" },
      { id: "women", label: "Women Confidence" },
      { id: "belly", label: "5-Month Belly Fat Shred" },
      { id: "home", label: "Home Workouts" },
      { id: "chest", label: "Chest & Triceps" },
      { id: "back", label: "Back & Biceps" },
      { id: "legs", label: "Legs & Glutes" },
      { id: "cardio", label: "Cardio & Calisthenics" }
    ];
  }, [customLibrary.length]);

  const filteredExercises = useMemo(() => {
    let pool = customLibrary;

    if (selectedCategory === "immortal") {
      pool = pool.filter(e => e.programAssignments?.includes("90-days-immortal") || (e.category || "").includes("Gym"));
    } else if (selectedCategory === "women") {
      pool = pool.filter(e => e.categories?.includes("Women Confidence Program") || (e.category || "").includes("Women") || e.categories?.includes("Glutes"));
    } else if (selectedCategory === "belly") {
      pool = pool.filter(e => e.categories?.includes("Abs") || e.categories?.includes("Core") || (e.name || "").toLowerCase().includes("plank") || (e.name || "").toLowerCase().includes("crunch"));
    } else if (selectedCategory === "home") {
      pool = pool.filter(e => e.categories?.includes("Home Workouts") || e.equipment?.includes("Bodyweight"));
    } else if (selectedCategory === "chest") {
      pool = pool.filter(e => (e.category || "").toLowerCase().includes("chest") || (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).some(m => String(m || "").toLowerCase().includes("chest") || String(m || "").toLowerCase().includes("tricep")));
    } else if (selectedCategory === "back") {
      pool = pool.filter(e => (e.category || "").toLowerCase().includes("back") || (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).some(m => String(m || "").toLowerCase().includes("back") || String(m || "").toLowerCase().includes("bicep")));
    } else if (selectedCategory === "legs") {
      pool = pool.filter(e => (e.category || "").toLowerCase().includes("leg") || (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).some(m => String(m || "").toLowerCase().includes("quad") || String(m || "").toLowerCase().includes("glute") || String(m || "").toLowerCase().includes("leg")));
    } else if (selectedCategory === "cardio") {
      pool = pool.filter(e => (e.category || "").toLowerCase().includes("cardio") || (Array.isArray(e.categories) ? e.categories : []).some(c => String(c || "").toLowerCase().includes("calisthenics") || String(c || "").toLowerCase().includes("hiit")));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      pool = pool.filter(e =>
        (e.name || "").toLowerCase().includes(q) ||
        (e.category || "").toLowerCase().includes(q) ||
        (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).some(m => String(m || "").toLowerCase().includes(q)) ||
        (Array.isArray(e.equipment) ? e.equipment : []).some(eq => String(eq || "").toLowerCase().includes(q))
      );
    }

    return pool;
  }, [customLibrary, searchQuery, selectedCategory]);

  const handleAdd = (ex: Exercise) => {
    if (!onAddExerciseToRoutine) return;
    const item: DailyWorkoutExerciseItem = {
      id: ex.id,
      name: ex.name,
      sets: 3,
      reps: "10-12 reps",
      restSeconds: 60,
      tempo: "3-0-1-0",
      coachingCues: ex.movementExecution || "Maintain strict core stability and full range.",
      targetMuscle: ex.musclesWorked?.[0] || ex.muscleGroups?.[0] || ex.category,
      equipment: ex.equipment && ex.equipment.length > 0 ? ex.equipment : ["Bodyweight"],
      difficulty: ex.difficulty,
      gifUrl: ex.gifUrl,
      instructions: ex.instructions || ["Set position.", "Execute with control.", "Return to start."],
      startingPosition: ex.startingPosition,
      movementExecution: ex.movementExecution,
      finishingPosition: ex.finishingPosition,
      safetyTips: ex.safetyTips,
      commonMistakes: ex.commonMistakes,
      matchedMasterExercise: ex
    };
    onAddExerciseToRoutine(item);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in text-[#171717] dark:text-white">
      <div className="bg-white dark:bg-[#121216] rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden animate-scale-up">
        {/* Top Bar */}
        <div className="p-4 sm:p-6 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between bg-[#F7F7F7] dark:bg-[#0B0B0F] gap-3">
          <div>
            <span className="text-[10px] font-mono font-black uppercase text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
              Custom Admin Library • {customLibrary.length} Custom Exercises
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight mt-1">
              Admin Master Exercise Library
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close library browser"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2.5 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-2xl hover:bg-[#E5E5E5]/60 dark:hover:bg-[#18181D] transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Controls */}
        <div className="p-4 border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#737373] dark:text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search custom exercises by name, body part, equipment..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full min-h-[42px] pl-10 pr-4 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 border border-[#D4D4D4] dark:border-neutral-800 rounded-2xl text-xs focus:outline-none focus:border-[#E53935] font-sans"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition font-sans cursor-pointer ${
                  selectedCategory === cat.id
                    ? "bg-[#E53935] text-white shadow-sm"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-600"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Two-Column Grid: List & Detail Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto lg:overflow-hidden">
          {/* Left: Exercise Cards List */}
          <div className="lg:col-span-6 p-4 overflow-y-auto space-y-2 border-b lg:border-b-0 lg:border-r border-[#E5E5E5] dark:border-neutral-800 max-h-[360px] lg:max-h-[520px]">
            {filteredExercises.map(ex => {
              const isSelected = selectedExercise?.id === ex.id;
              return (
                <div
                  key={ex.id}
                  onClick={() => setSelectedExercise(ex)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? "bg-[#FEF2F2] dark:bg-[#18181D] border-[#8A6D12] dark:border-[#F4D06F] shadow-md ring-1 ring-[#D4AF37]/40"
                      : "bg-[#F7F7F7] dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-600 hover:bg-[#ECECEF] dark:hover:bg-[#18181D]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden flex-shrink-0 flex items-center justify-center relative">
                      {ex.gifUrl ? (
                        <img
                          src={ex.gifUrl}
                          alt={ex.name}
                          className="w-full h-full object-contain"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <Dumbbell className="w-5 h-5 text-neutral-500" />
                      )}
                    </div>

                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-mono font-bold uppercase text-[#8A6D12] dark:text-[#F4D06F] bg-[#D4AF37]/15 px-1.5 py-0.5 rounded border border-[#D4AF37]/30">
                          {ex.musclesWorked?.[0] || ex.muscleGroups?.[0] || ex.category}
                        </span>
                        <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400">
                          {(Array.isArray(ex.equipment) ? ex.equipment.join(", ") : String(ex.equipment || "")) || "Bodyweight"}
                        </span>
                      </div>
                      <h4 className="text-xs font-black text-[#171717] dark:text-white leading-tight truncate">
                        {ex.name}
                      </h4>
                      <p className="text-[10px] text-[#555555] dark:text-neutral-400 line-clamp-1">
                        {ex.movementExecution || ex.startingPosition}
                      </p>
                    </div>
                  </div>

                  {onAddExerciseToRoutine && (
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        handleAdd(ex);
                      }}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center p-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-emerald-600 hover:text-white text-[#333333] dark:text-neutral-300 transition flex-shrink-0 cursor-pointer"
                      title="Add to workout"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right: Selected Exercise Detailed Inspector */}
          <div className="lg:col-span-6 p-5 sm:p-6 overflow-y-auto lg:max-h-[520px] bg-[#F7F7F7] dark:bg-[#0B0B0F] space-y-6">
            {selectedExercise ? (
              <div className="space-y-6">
                <div className="bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden p-4 flex items-center justify-center relative">
                  {selectedExercise.gifUrl ? (
                    <img
                      src={selectedExercise.gifUrl}
                      alt={selectedExercise.name}
                      className="max-h-[240px] w-auto object-contain rounded-xl"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="text-center p-8 text-neutral-500">
                      <Dumbbell className="w-12 h-12 mx-auto text-neutral-600" />
                    </div>
                  )}
                  <span className="absolute bottom-2 right-2 text-[9px] font-mono font-bold px-2 py-0.5 bg-black/80 text-white border border-[var(--border)] dark:border-white/15 rounded">
                    Admin GIF Asset
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                      {selectedExercise.category}
                    </span>
                    <span className="text-[10px] font-mono font-bold uppercase bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30 px-2.5 py-0.5 rounded-full">
                      {selectedExercise.difficulty}
                    </span>
                    <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400">
                      {(Array.isArray(selectedExercise.equipment) ? selectedExercise.equipment.join(", ") : String(selectedExercise.equipment || "")) || "Bodyweight"}
                    </span>
                  </div>

                  <h3 className="text-xl font-black text-[#171717] dark:text-white tracking-tight">
                    {selectedExercise.name}
                  </h3>

                  <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
                    <strong className="text-[#171717] dark:text-white">Primary Focus: </strong>
                    {(selectedExercise.musclesWorked || selectedExercise.muscleGroups || []).join(", ")}
                  </p>
                </div>

                {/* Biomechanics Breakdown */}
                <div className="space-y-3 text-xs text-[#333333] dark:text-neutral-300 bg-white dark:bg-[#121216] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                  <div className="space-y-1">
                    <strong className="text-[#8A6D12] dark:text-[#F4D06F] block font-mono text-[10px] uppercase">Starting Position:</strong>
                    <p className="text-[#333333] dark:text-neutral-300 leading-relaxed">{selectedExercise.startingPosition || "Establish balanced postural tension."}</p>
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <strong className="text-[#8A6D12] dark:text-[#F4D06F] block font-mono text-[10px] uppercase">Movement Execution:</strong>
                    <p className="text-[#333333] dark:text-neutral-300 leading-relaxed">{selectedExercise.movementExecution || "Lift under full continuous muscular tension."}</p>
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <strong className="text-[#8A6D12] dark:text-[#F4D06F] block font-mono text-[10px] uppercase">Finishing Position:</strong>
                    <p className="text-[#333333] dark:text-neutral-300 leading-relaxed">{selectedExercise.finishingPosition || "Complete full repetition under eccentric control."}</p>
                  </div>
                </div>

                {onAddExerciseToRoutine && (
                  <button
                    onClick={() => handleAdd(selectedExercise)}
                    className="w-full min-h-[44px] py-3 bg-[#E53935] hover:bg-[#C62828] text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 shadow-md shadow-red-950/30 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add This Drill to Today's Routine
                  </button>
                )}
              </div>
            ) : (
              <div className="text-center py-14 sm:py-20 text-[#555555] dark:text-neutral-400 space-y-3">
                <Dumbbell className="w-12 h-12 mx-auto text-[#A3A3A3] dark:text-neutral-600 animate-pulse" />
                <h4 className="text-sm font-bold text-[#171717] dark:text-neutral-200">Select any exercise from the library</h4>
                <p className="text-xs max-w-xs mx-auto text-[#555555] dark:text-neutral-400">
                  Click on any of the verified exercises to inspect its live animated GIF, starting position, and coaching cues.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F] flex items-center justify-between gap-3 text-xs text-[#555555] dark:text-neutral-400 font-mono">
          <span>Showing {filteredExercises.length} Verified Exercises</span>
          <button
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 bg-white dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-[#22222A] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white font-bold rounded-xl text-xs transition cursor-pointer"
          >
            Done Browsing
          </button>
        </div>
      </div>
    </div>
  );
}

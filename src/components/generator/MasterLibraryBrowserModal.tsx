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
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in text-white">
      <div className="bg-[#121216] rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-neutral-800 overflow-hidden animate-scale-up">
        {/* Top Bar */}
        <div className="p-4 sm:p-6 border-b border-neutral-800 flex items-center justify-between bg-[#0B0B0F]">
          <div>
            <span className="text-[10px] font-mono font-black uppercase text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
              Custom Admin Library • {customLibrary.length} Custom Exercises
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight mt-1">
              Admin Master Exercise Library
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 text-neutral-400 hover:text-white rounded-2xl hover:bg-[#18181D] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Controls */}
        <div className="p-4 border-b border-neutral-800 bg-[#121216] space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search custom exercises by name, body part, equipment..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-[#18181D] text-white placeholder-neutral-500 border border-neutral-800 rounded-2xl text-xs focus:outline-none focus:border-[#E53935] font-sans"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition font-sans cursor-pointer ${
                  selectedCategory === cat.id
                    ? "bg-[#E53935] text-white shadow-sm"
                    : "bg-[#18181D] text-neutral-300 border border-neutral-800 hover:border-neutral-600"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Two-Column Grid: List & Detail Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-hidden">
          {/* Left: Exercise Cards List */}
          <div className="lg:col-span-6 p-4 overflow-y-auto space-y-2 border-r border-neutral-800 max-h-[520px]">
            {filteredExercises.map(ex => {
              const isSelected = selectedExercise?.id === ex.id;
              return (
                <div
                  key={ex.id}
                  onClick={() => setSelectedExercise(ex)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? "bg-[#18181D] border-[#F4D06F] shadow-md ring-1 ring-[#F4D06F]/50"
                      : "bg-[#0B0B0F] border-neutral-800 hover:border-neutral-600 hover:bg-[#18181D]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl bg-[#111] border border-neutral-800 overflow-hidden flex-shrink-0 flex items-center justify-center relative">
                      {ex.gifUrl ? (
                        <img
                          src={ex.gifUrl}
                          alt={ex.name}
                          className="w-full h-full object-contain"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <Dumbbell className="w-5 h-5 text-neutral-600" />
                      )}
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-mono font-bold uppercase text-[#F4D06F] bg-[#D4AF37]/15 px-1.5 py-0.5 rounded border border-[#D4AF37]/30">
                          {ex.musclesWorked?.[0] || ex.muscleGroups?.[0] || ex.category}
                        </span>
                        <span className="text-[9px] font-mono text-neutral-400">
                          {(Array.isArray(ex.equipment) ? ex.equipment.join(", ") : String(ex.equipment || "")) || "Bodyweight"}
                        </span>
                      </div>
                      <h4 className="text-xs font-black text-white leading-tight">
                        {ex.name}
                      </h4>
                      <p className="text-[10px] text-neutral-400 line-clamp-1">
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
                      className="p-2 rounded-xl bg-[#18181D] border border-neutral-700 hover:bg-emerald-600 hover:text-white text-neutral-300 transition flex-shrink-0 cursor-pointer"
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
          <div className="lg:col-span-6 p-6 overflow-y-auto max-h-[520px] bg-[#0B0B0F] space-y-6">
            {selectedExercise ? (
              <div className="space-y-6">
                <div className="bg-[#111] border border-neutral-800 rounded-2xl overflow-hidden p-4 flex items-center justify-center relative">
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
                  <span className="absolute bottom-2 right-2 text-[9px] font-mono font-bold px-2 py-0.5 bg-black/80 text-white border border-white/15 rounded">
                    Admin GIF Asset
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                      {selectedExercise.category}
                    </span>
                    <span className="text-[10px] font-mono font-bold uppercase bg-[#D4AF37]/15 text-[#F4D06F] border border-[#D4AF37]/30 px-2.5 py-0.5 rounded-full">
                      {selectedExercise.difficulty}
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400">
                      {(Array.isArray(selectedExercise.equipment) ? selectedExercise.equipment.join(", ") : String(selectedExercise.equipment || "")) || "Bodyweight"}
                    </span>
                  </div>

                  <h3 className="text-xl font-black text-white tracking-tight">
                    {selectedExercise.name}
                  </h3>

                  <p className="text-xs text-neutral-300 leading-relaxed font-sans">
                    <strong className="text-white">Primary Focus: </strong>
                    {(selectedExercise.musclesWorked || selectedExercise.muscleGroups || []).join(", ")}
                  </p>
                </div>

                {/* Biomechanics Breakdown */}
                <div className="space-y-3 text-xs text-neutral-300 bg-[#121216] p-4 rounded-2xl border border-neutral-800">
                  <div className="space-y-1">
                    <strong className="text-[#F4D06F] block font-mono text-[10px] uppercase">Starting Position:</strong>
                    <p className="text-neutral-300 leading-relaxed">{selectedExercise.startingPosition || "Establish balanced postural tension."}</p>
                  </div>
                  <div className="space-y-1 pt-2 border-t border-neutral-800">
                    <strong className="text-[#F4D06F] block font-mono text-[10px] uppercase">Movement Execution:</strong>
                    <p className="text-neutral-300 leading-relaxed">{selectedExercise.movementExecution || "Lift under full continuous muscular tension."}</p>
                  </div>
                  <div className="space-y-1 pt-2 border-t border-neutral-800">
                    <strong className="text-[#F4D06F] block font-mono text-[10px] uppercase">Finishing Position:</strong>
                    <p className="text-neutral-300 leading-relaxed">{selectedExercise.finishingPosition || "Complete full repetition under eccentric control."}</p>
                  </div>
                </div>

                {onAddExerciseToRoutine && (
                  <button
                    onClick={() => handleAdd(selectedExercise)}
                    className="w-full py-3 bg-[#E53935] hover:bg-[#C62828] text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 shadow-md shadow-red-950/40 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add This Drill to Today's Routine
                  </button>
                )}
              </div>
            ) : (
              <div className="text-center py-20 text-neutral-400 space-y-3">
                <Dumbbell className="w-12 h-12 mx-auto text-neutral-600 animate-pulse" />
                <h4 className="text-sm font-bold text-neutral-200">Select any exercise from the library</h4>
                <p className="text-xs max-w-xs mx-auto text-neutral-400">
                  Click on any of the 237 master exercises on the left to inspect its live animated GIF, starting position, and coaching cues.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-neutral-800 bg-[#0B0B0F] flex items-center justify-between text-xs text-neutral-400 font-mono">
          <span>Showing {filteredExercises.length} of 237 Verified Exercises</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[#18181D] hover:bg-[#22222A] border border-neutral-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
          >
            Done Browsing
          </button>
        </div>
      </div>
    </div>
  );
}

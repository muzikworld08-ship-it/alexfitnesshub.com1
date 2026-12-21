import React, { useState, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { Exercise } from "../data/exercises";
import WorkoutVisual from "./WorkoutVisual";
import PageHero from "./PageHero";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { 
  Sparkles, Lock, ChevronRight, Bookmark, Search, Trash2, 
  Dumbbell, CheckCircle2, Award, Calendar, HelpCircle, X, Check, Clipboard
} from "lucide-react";

interface SavedExercisesViewProps {
  setView: (view: string) => void;
}

export default function SavedExercisesView({ setView }: SavedExercisesViewProps) {
  const { 
    user, 
    exercises, 
    savedWorkouts, 
    toggleSaveWorkout, 
    logWorkoutCompletion 
  } = useApp();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);

  React.useEffect(() => {
    if (selectedExerciseId) {
      // Reset scroll position of the backdrop container to top immediately and on next frame
      const resetScroll = () => {
        const backdrop = document.getElementById("saved-modal-backdrop");
        if (backdrop) {
          backdrop.scrollTop = 0;
        }
      };

      resetScroll();
      const timer = setTimeout(resetScroll, 50);

      return () => {
        clearTimeout(timer);
      };
    }
  }, [selectedExerciseId]);

  // Form states for completion logger
  const [loggedReps, setLoggedReps] = useState("10");
  const [loggedWeight, setLoggedWeight] = useState("60");
  const [loggedNotes, setLoggedNotes] = useState("");
  const [logSuccess, setLogSuccess] = useState(false);

  const isUserPremium = Boolean(user?.subscriptionStatus === "premium" || user?.role === "admin");

  // Filter bookmarked exercises
  const bookmarkedExercises = useMemo(() => {
    return exercises.filter((ex) => savedWorkouts.includes(ex.id));
  }, [exercises, savedWorkouts]);

  // Unique categories in saved list
  const categories = useMemo(() => {
    const list = new Set<string>();
    bookmarkedExercises.forEach(e => {
      if (e.categories && Array.isArray(e.categories)) {
        e.categories.forEach(cat => list.add(cat));
      } else if (e.category) {
        list.add(e.category);
      }
    });
    return ["All", ...Array.from(list)];
  }, [bookmarkedExercises]);

  // Filter and Search saved list
  const filteredExercises = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return bookmarkedExercises.filter((ex) => {
      // 1. Category Filter
      const matchesCategory = selectedCategory === "All" || 
        ex.category === selectedCategory || 
        (ex.categories && ex.categories.includes(selectedCategory));
      
      if (!matchesCategory) return false;
      if (!query) return true;

      const nameLower = ex.name.toLowerCase();
      const catLower = ex.category.toLowerCase();
      const bodyPartLower = (ex.bodyPart || "").toLowerCase();
      const musclesWorkedLower = (ex.musclesWorked || []).map(m => m.toLowerCase());
      const queryTerms = query.split(/\s+/).filter(t => t.length > 0);

      // Check if all search terms match the exercise in some way
      return queryTerms.every(term => {
        if (nameLower.includes(term)) return true;
        if (Array.isArray(ex.categories) && ex.categories.some(cat => String(cat || "").toLowerCase().includes(term))) return true;
        if (ex.category && ex.category.toLowerCase().includes(term)) return true;
        if (Array.isArray(ex.muscleGroups) && ex.muscleGroups.some(m => String(m || "").toLowerCase().includes(term))) return true;
        if (musclesWorkedLower.some(m => m.includes(term))) return true;
        if (bodyPartLower.includes(term)) return true;
        if (Array.isArray(ex.equipment) && ex.equipment.some(eq => String(eq || "").toLowerCase().includes(term))) return true;
        
        // Movement pattern synonym logic
        if (term === "push" || term === "pushing" || term === "chest") {
          return nameLower.includes("push") || nameLower.includes("press") || nameLower.includes("extension") || nameLower.includes("dip") || nameLower.includes("kickback") || catLower.includes("chest") || catLower.includes("shoulders") || catLower.includes("triceps") || bodyPartLower.includes("chest");
        }
        if (term === "pull" || term === "pulling" || term === "back") {
          return nameLower.includes("pull") || nameLower.includes("row") || nameLower.includes("curl") || nameLower.includes("deadlift") || nameLower.includes("raise") || catLower.includes("back") || catLower.includes("biceps") || bodyPartLower.includes("back");
        }
        return false;
      });
    });
  }, [bookmarkedExercises, searchQuery, selectedCategory]);

  const selectedExercise = useMemo(() => {
    if (!selectedExerciseId) return null;
    return exercises.find(ex => ex.id === selectedExerciseId) || null;
  }, [exercises, selectedExerciseId]);

  const handleOpenDetail = (ex: Exercise) => {
    setSelectedExerciseId(ex.id);
    setLogSuccess(false);
    setLoggedNotes("");
  };

  const handleLogCompletion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExercise) return;
    
    logWorkoutCompletion(
      selectedExercise.id,
      parseInt(loggedReps) || 0,
      parseFloat(loggedWeight) || 0,
      loggedNotes
    );

    setLogSuccess(true);
    setTimeout(() => {
      setLogSuccess(false);
    }, 3000);
  };

  const needsUpgrade = (ex: Exercise) => ex.isPremium && !isUserPremium;

  return (
    <div id="saved-exercises-root" className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8 bg-transparent text-white min-h-screen w-full max-w-full overflow-x-hidden">
      <GymPageBackdrop tone="obsidian" />
      
      {/* 1. HERO TITLE BLOCK */}
      <PageHero
        tone="dark"
        title="Your Saved Workouts"
        subtitle={`Curated Saved Vault (${bookmarkedExercises.length} Exercises)`}
        description="Curate and master your core biomechanical patterns. Pin your favorites here, preview video templates, log performance history, and sync stats automatically to the secure cloud."
        imageUrl="https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?q=80&w=600&auto=format&fit=crop"
        category="CURATED WORKOUT VAULT"
      />

      {/* 2. SEARCH & RECOMMENDATION SECTION */}
      {bookmarkedExercises.length > 0 && (
        <div className="bg-[var(--surface)] dark:bg-[#121216] rounded-2xl border border-[var(--border)] dark:border-neutral-800 p-5 flex flex-col md:flex-row gap-4 items-center justify-between shadow-sm">
          {/* Custom Styled Input bar */}
          <div className="relative w-full md:max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-[#E53935] pointer-events-none" />
            <input 
              type="text" 
              placeholder="Search by exercise name or primary muscle family..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-[var(--border)] dark:border-neutral-800 bg-[var(--surface)] dark:bg-[#18181D] text-[var(--text)] dark:text-white placeholder:text-neutral-500 text-xs font-sans focus:outline-hidden focus:border-[#E53935] transition-all outline-hidden font-bold"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#E53935] hover:text-red-400 text-xs font-black px-1.5 cursor-pointer"
              >
                ×
              </button>
            )}
          </div>

          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setSelectedCategory(cat);
                  setSearchQuery("");
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#E53935] text-white shadow-xs"
                    : "bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 text-neutral-300 hover:border-[#E53935] hover:text-white"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. EXERCISES GRID LISTING */}
      {bookmarkedExercises.length === 0 ? (
        <div className="py-20 px-8 text-center border-2 border-dashed border-[var(--border)] dark:border-neutral-800 rounded-3xl bg-[var(--surface)] dark:bg-[#121216] max-w-3xl mx-auto flex flex-col items-center justify-center shadow-xs">
          <div className="w-16 h-16 rounded-full bg-[#E53935]/15 border border-[#E53935]/30 flex items-center justify-center mb-4">
            <Bookmark className="w-8 h-8 text-[#E53935]" />
          </div>
          <h3 className="text-lg font-sans font-extrabold text-[var(--text)] dark:text-white leading-tight">Your Saved Vault is Empty</h3>
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 max-w-md mx-auto mt-2 leading-relaxed">
            As you explore the workout library, bookmark technical movements so you can store tips, record practice sets, and customize coaching media.
          </p>
          <button
            onClick={() => setView("library")}
            className="mt-6 min-h-[44px] px-5 py-2.5 bg-[#E53935] hover:bg-[#D32F2F] text-white text-[10px] font-mono font-black uppercase tracking-widest rounded-xl transition shadow-md active:scale-95 cursor-pointer"
          >
            Go to Workout Library
          </button>
        </div>
      ) : filteredExercises.length === 0 ? (
        <div className="p-12 text-center border-2 border-dashed border-[var(--border)] dark:border-neutral-800 rounded-2xl bg-[var(--surface)] dark:bg-[#121216] shadow-xs">
          <HelpCircle className="w-10 h-10 text-[#E53935] mx-auto mb-3" />
          <h4 className="text-sm font-bold text-[var(--text)] dark:text-white">No saved matches found</h4>
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 max-w-sm mx-auto mt-1">Try adapting your search tag or filter query.</p>
          <button 
            onClick={() => { setSearchQuery(""); setSelectedCategory("All"); }}
            className="mt-4 min-h-[44px] px-5 py-2 bg-[#E53935] hover:bg-[#D32F2F] text-white text-[10px] font-bold rounded-lg uppercase tracking-widest font-mono transition cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredExercises.map((ex) => {
            const hasUpgrade = needsUpgrade(ex);
            return (
              <div 
                key={ex.id}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl bg-[var(--surface)] dark:bg-[#121216] border border-[var(--border)] dark:border-neutral-800 hover:border-[#E53935] hover:shadow-lg transition-all"
              >
                {/* Visual Media Header Block */}
                <div className="relative w-full aspect-[16/10] bg-[#111] overflow-hidden flex items-center justify-center">
                  <WorkoutVisual 
                    exerciseId={ex.id}
                    category={ex.category} 
                    muscleGroups={ex.muscleGroups} 
                    exerciseName={ex.name} 
                    className="w-full h-full object-contain" 
                    customMediaUrl={ex.customMediaUrl}
                    customMediaType={ex.customMediaType}
                    isCard={true}
                  />
                  
                  {/* Premium Tag */}
                  {ex.isPremium && (
                    <div className="absolute top-3 left-3 bg-[#D4AF37] text-black text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-sm flex items-center gap-1 z-20">
                      <Sparkles className="w-3 h-3 text-black fill-black" />
                      PREMIUM
                    </div>
                  )}

                  {/* Difficulty Tag */}
                  <div className="absolute top-3 right-3 bg-[#E53935] text-white text-[9px] font-sans font-bold uppercase px-2.5 py-1 rounded border border-[var(--border)] dark:border-white/20 z-20">
                    {ex.difficulty}
                  </div>
                </div>

                {/* Content Body Block */}
                <div className="p-5 flex flex-col justify-between flex-1 bg-white dark:bg-[#121216]">
                  <div>
                    <div className="text-[9px] text-[#8A6D12] dark:text-[#D4AF37] uppercase font-sans tracking-wide mb-1.5 font-bold">{ex.category}</div>
                    <h3 className="font-sans font-black text-base text-[#171717] dark:text-white tracking-tight leading-snug group-hover:text-[#E53935] dark:group-hover:text-[#F4D06F] transition-colors">
                      {ex.name}
                    </h3>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1.5 line-clamp-2 leading-relaxed">
                      {(Array.isArray(ex.instructions) && ex.instructions[0]) ? ex.instructions[0] : "Focus on high structural execution on every repetition."}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {(Array.isArray(ex.equipment) ? ex.equipment : [String(ex.equipment || "Bodyweight")]).map((eq) => (
                        <span key={eq} className="bg-[#F7F7F7] dark:bg-[#18181D] text-[9px] font-sans font-extrabold text-[#333333] dark:text-neutral-300 px-2 py-1 rounded uppercase border border-[#E5E5E5] dark:border-neutral-800">
                          {eq}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Footer actions */}
                  <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-2">
                    <button
                      onClick={() => toggleSaveWorkout(ex.id)}
                      className="min-h-[40px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E53935] hover:text-white text-[#333333] dark:text-neutral-300 text-[10px] px-3.5 py-2 rounded-lg font-bold uppercase transition-all flex items-center gap-1 shadow-xs cursor-pointer border border-[#E5E5E5] dark:border-neutral-800"
                      title="Remove from saved list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>

                    <button
                      onClick={() => handleOpenDetail(ex)}
                      className="min-h-[40px] px-4 py-2 rounded-lg text-[10px] font-bold text-white uppercase bg-[#E53935] hover:bg-[#D32F2F] flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                    >
                      {hasUpgrade ? (
                        <>
                          <Lock className="w-3.5 h-3.5 text-red-200" />
                          Premium Limit
                        </>
                      ) : (
                        <>
                          View & Log
                          <ChevronRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Protected Upgrade Overlay for Premium variants */}
                {hasUpgrade && (
                  <div className="absolute inset-0 z-10 bg-black/90 p-6 flex flex-col justify-center items-center text-center text-white border border-[#D4AF37]/30 rounded-2xl">
                    <div className="h-10 w-10 bg-[#E53935]/20 text-[#E53935] border border-[#E53935]/40 rounded-full flex items-center justify-center mb-2 animate-bounce">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h4 className="text-xs font-black tracking-wider uppercase text-[#8A6508] dark:text-[#F4D06F]">Premium Locked</h4>
                    <p className="text-[10px] text-[var(--text-muted)] dark:text-neutral-300 max-w-xs mt-1.5 leading-snug">
                      Access precise instructions, multi-angle biomechanical loops, and active performance trackers.
                    </p>
                    <button
                      onClick={() => handleOpenDetail(ex)}
                      className="mt-3.5 px-4 py-2 bg-[#E53935] text-white text-[10px] font-black uppercase rounded-lg shadow-sm hover:bg-[#D32F2F] transition-all cursor-pointer"
                    >
                      Preview Benefits
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. MODAL DETAILED OVERLAY ZONE */}
      {selectedExercise && (
        <div 
          id="saved-modal-backdrop"
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedExerciseId(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm cursor-pointer animate-fade-in p-2 sm:p-4"
        >
          <div className="relative w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] bg-white dark:bg-[#121216] rounded-3xl border border-[#E53935]/50 shadow-2xl flex flex-col cursor-default animate-slide-down overflow-hidden">
            
            {/* Header control banner */}
            <div className="px-6 py-4 border-b border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <span className="bg-[#E53935] text-white text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded">
                  {selectedExercise.category}
                </span>
                <span className="text-xs text-[#555555] dark:text-neutral-400">•</span>
                <span className="text-xs font-bold text-[#8A6D12] dark:text-[#F4D06F]">Saved Target ID</span>
              </div>
              <button
                onClick={() => setSelectedExerciseId(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#E53935] text-[#333333] dark:text-neutral-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Modal Core Content */}
            <div id="saved-modal-scroll-container" className="p-6 sm:p-8 space-y-8 overflow-y-auto flex-1">
              <div className="grid md:grid-cols-12 gap-8">
                
                {/* Standard Media Visual Column */}
                <div className="md:col-span-7 space-y-4">
                  <h4 className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-widest">
                    Execution Demonstration Loop
                  </h4>
                  <WorkoutVisual 
                    exerciseId={selectedExercise.id}
                    category={selectedExercise.category} 
                    muscleGroups={selectedExercise.muscleGroups} 
                    exerciseName={selectedExercise.name} 
                    className="h-72 w-full rounded-2xl overflow-hidden bg-[#111]" 
                    customMediaUrl={selectedExercise.customMediaUrl}
                    customMediaType={selectedExercise.customMediaType}
                  />

                  {/* Muscles Worked Matrix Map */}
                  <div className="p-5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                    <h5 className="text-[10px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-widest mb-3">Target Muscles Worked</h5>
                    <div className="flex flex-wrap gap-1.5">
                      {(Array.isArray(selectedExercise.musclesWorked) ? selectedExercise.musclesWorked : (Array.isArray(selectedExercise.muscleGroups) ? selectedExercise.muscleGroups : [selectedExercise.category || "Full Body"])).map((muscle) => (
                        <span key={muscle} className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-sans font-bold px-2.5 py-1 rounded">
                          {muscle}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Metadata and Logging Panel */}
                <div className="md:col-span-5 space-y-6 flex flex-col justify-between">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-sans font-black text-[#171717] dark:text-white tracking-tight leading-tight">
                      {selectedExercise.name}
                    </h2>
                    
                    {/* Equipment labels */}
                    <div className="mt-3 flex flex-wrap gap-1.5 pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
                      {(Array.isArray(selectedExercise.equipment) ? selectedExercise.equipment : [String(selectedExercise.equipment || "Bodyweight")]).map((eq) => (
                        <span key={eq} className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-sans font-bold text-[#171717] dark:text-neutral-200 px-2 py-0.5 rounded">
                          {eq}
                        </span>
                      ))}
                      <span className="bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[10px] font-sans font-bold text-[#8A6D12] dark:text-[#F4D06F] px-2 py-0.5 rounded">
                        {selectedExercise.difficulty}
                      </span>
                    </div>

                    {/* Check if upgrade required */}
                    {needsUpgrade(selectedExercise) ? (
                      <div className="mt-6 p-5 rounded-2xl border border-dashed border-[#E53935]/40 bg-[#E53935]/10 space-y-4">
                        <div className="flex gap-3">
                          <Lock className="w-5 h-5 text-[#E53935] mt-0.5 shrink-0" />
                          <div>
                            <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-[#171717] dark:text-white">Biomechanical Upgrade Required</h4>
                            <p className="text-[10px] text-[#333333] dark:text-neutral-300 mt-1 leading-relaxed">
                              Upgrade to unlocked master accounts to read precise instructions, alternative setups, injury prevention tips, and complete logs.
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => setView("pricing")}
                          className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] text-white text-[10px] font-mono font-black uppercase tracking-widest shadow-lg transition cursor-pointer"
                        >
                          Unlock All Premium Exercises
                        </button>
                      </div>
                    ) : (
                      <div className="mt-6 space-y-4">
                        {/* Dynamic Step Instructions */}
                        <div>
                          <h4 className="text-[10px] font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase tracking-widest mb-2">Step-by-step Execution</h4>
                          <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
                            {(Array.isArray(selectedExercise.instructions)
                              ? selectedExercise.instructions
                              : (typeof selectedExercise.instructions === "string" && (selectedExercise.instructions as string).trim()
                                  ? [selectedExercise.instructions]
                                  : ["Execute movement with controlled tempo and proper alignment."])
                            ).map((inst, i) => (
                              <li key={i} className="pl-1 text-[#333333] dark:text-neutral-300"><span className="font-semibold text-[#171717] dark:text-white">{inst}</span></li>
                            ))}
                          </ol>
                        </div>

                        {/* Starting/Execution states */}
                        <div className="mt-6 space-y-3.5 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                          <div>
                            <span className="text-[10px] font-mono font-bold text-[#E53935] uppercase tracking-widest block">Position:</span>
                            <span className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">{selectedExercise.startingPosition}</span>
                          </div>
                          <div>
                            <span className="text-[10px] font-mono font-bold text-[#E53935] uppercase tracking-widest block">Execution:</span>
                            <span className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">{selectedExercise.movementExecution}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Practice Completion Logger */}
                  {!needsUpgrade(selectedExercise) && (
                    <div className="mt-8 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] p-5 rounded-2xl border">
                      <div className="flex items-center gap-2 mb-4">
                        <Clipboard className="w-4 h-4 text-[#E53935]" />
                        <h4 className="text-[10px] font-mono font-bold text-[#171717] dark:text-white uppercase tracking-widest leading-none">Record Log Training Set</h4>
                      </div>

                      <form onSubmit={handleLogCompletion} className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[9px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider block mb-1">Reps Performed</label>
                            <input 
                              type="number" 
                              value={loggedReps}
                              onChange={(e) => setLoggedReps(e.target.value)}
                              className="w-full min-h-[40px] bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white px-3 py-1.5 rounded-lg text-xs focus:ring-1 focus:ring-[#E53935] outline-none" 
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider block mb-1">Load / Weight (KG)</label>
                            <input 
                              type="number" 
                              value={loggedWeight}
                              onChange={(e) => setLoggedWeight(e.target.value)}
                              className="w-full min-h-[40px] bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white px-3 py-1.5 rounded-lg text-xs focus:ring-1 focus:ring-[#E53935] outline-none" 
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[9px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider block mb-1">Performance Form Notes</label>
                          <textarea 
                            rows={2}
                            placeholder="e.g., felt solid elbow lockout, slow negative velocity."
                            value={loggedNotes}
                            onChange={(e) => setLoggedNotes(e.target.value)}
                            className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white px-3 py-1.5 rounded-lg text-xs placeholder-neutral-500 focus:ring-1 focus:ring-[#E53935] outline-none resize-none"
                          />
                        </div>

                        <button
                          type="submit"
                          className="w-full min-h-[44px] py-2 bg-[#E53935] hover:bg-[#D32F2F] text-white font-mono font-bold text-[10px] uppercase tracking-wider rounded-xl shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Submit Session Log</span>
                        </button>
                      </form>

                      {logSuccess && (
                        <div className="mt-3 p-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 rounded-lg text-[10px] font-mono flex items-center gap-1">
                          <Check className="w-3 h-3 shrink-0" />
                          <span>Session successfully logged in your personal analytics!</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom standard quick footer */}
            <div className="px-6 py-4 border-t border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] flex items-center justify-end flex-shrink-0">
              <button
                onClick={() => setSelectedExerciseId(null)}
                className="min-h-[44px] px-4 py-2 bg-[#E53935] hover:bg-[#D32F2F] text-white font-mono text-[10px] font-bold uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                Close Panel
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}

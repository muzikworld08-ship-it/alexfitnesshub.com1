import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flame,
  Plus,
  Search,
  Sparkles,
  Trophy
} from "lucide-react";
import {
  NATURAL_FOOD_CATEGORY_LABELS,
  NATURAL_FOODS_CATALOG,
  type NaturalFoodCategory,
  type NaturalFoodItem
} from "../../data/naturalFoods";
import {
  getLocalDateKey,
  loadNutritionChallenges,
  NUTRITION_CHALLENGES_SEED,
  saveNutritionEntry,
  type NutritionChallengeDef,
  type NutritionEntry
} from "../../services/nutritionService";

const GUIDE_SECTIONS: Array<{
  id: string;
  title: string;
  summary: string;
  bullets: string[];
}> = [
  {
    id: "macros",
    title: "1. Calories & Macros Explained",
    summary: "Calories govern energy balance; protein, carbohydrates, and fats shape muscle retention, performance, and hormones.",
    bullets: [
      "Protein (4 kcal/g): Preserves lean muscle during fat loss and drives recovery. Aim for ~1.6–2.0 g per kg bodyweight.",
      "Carbohydrates (4 kcal/g): Primary high-output workout fuel stored as muscle glycogen from whole tubers, grains, beans, and fruits.",
      "Healthy Fats (9 kcal/g): Essential for hormone health and fat-soluble vitamins A, D, E, K—sourced from nuts, seeds, avocado, and oily fish."
    ]
  },
  {
    id: "plate",
    title: "2. Balanced Plate from Natural Foods",
    summary: "Build 80% of meals visually using minimally processed local staples without obsessive weighing.",
    bullets: [
      "Half Plate Fiber & Color: Steamed leafy greens (ugwu, spinach, cabbage, okra) + fresh produce.",
      "Palm-Sized Protein: Grilled fish, chicken breast, eggs, or beans/lentils.",
      "Cupped-Hand Clean Carb: Unpolished ofada/brown rice, boiled yam, unripe plantain, oats, or sweet potato + thumb of healthy fat."
    ]
  },
  {
    id: "hydration",
    title: "3. Hydration & Electrolytes",
    summary: "Even mild 2% dehydration reduces strength output, focus, and mimics hunger cravings.",
    bullets: [
      "Start with 500 ml plain water within 20 minutes of waking before coffee or tea.",
      "Sweaty workouts lose sodium & potassium—pair plain water with potassium-rich banana, watermelon, or citrus.",
      "Replace sodas and boxed juices with chilled water infused with cucumber, fresh lime, or ginger."
    ]
  },
  {
    id: "timing",
    title: "4. Meal Timing Around Workouts",
    summary: "Total daily intake matters most, while smart timing improves training quality and reduces soreness.",
    bullets: [
      "60–90 min before training: Easily digested whole carb + light protein (e.g., banana + oats or boiled yam + egg).",
      "Within 2 hours post-workout: Balanced protein + carb meal to replenish glycogen and trigger muscle repair.",
      "Evening light meals: Favor lean protein, cooked vegetables, and fiber over heavy fried snacks late at night."
    ]
  },
  {
    id: "budget",
    title: "5. Healthy Shopping on a Budget",
    summary: "Elite nutrition does not require imported powders or expensive diet snacks.",
    bullets: [
      "Buy high-value local proteins in bulk: eggs, honey beans, frozen mackerel, chicken thighs (skin trimmed), soybeans.",
      "Stock shelf-stable natural seeds & nuts (groundnuts, egusi, sesame, oats, millet) for cheap micronutrient density.",
      "Shop seasonal in-market fruits (pawpaw, watermelon, agbalumo, banana) when prices drop."
    ]
  },
  {
    id: "labels",
    title: "6. Reading Food Labels & Hidden Sugars",
    summary: "Packaged foods often hide added sugar under 40+ names inside savory sauces, cereals, and yoghurt.",
    bullets: [
      "Check the ingredient list first—items appear by weight from highest to lowest.",
      "Watch hidden sugar aliases: high-fructose corn syrup, dextrose, maltodextrin, cane juice, fruit concentrate, glucose syrup.",
      "Whole fruits contain natural sugars packaged inside fiber; packaged drinks spike blood sugar rapidly with near-zero fullness."
    ]
  },
  {
    id: "habits",
    title: "7. Sustainable Eating Habits",
    summary: "Consistency over 12 weeks beats any extreme 7-day crash plan.",
    bullets: [
      "Follow the 80/20 rule: 80% nutrient-dense whole foods, 20% cultural meals enjoyed slowly without guilt.",
      "Eat slowly without scrolling—your gut fullness hormones take ~15 minutes to reach the brain.",
      "Prepare simple proteins & boiled staples ahead twice weekly so healthy choices stay effortless on busy days."
    ]
  }
];

interface Props {
  uid: string;
  entries: NutritionEntry[];
  joinedChallengeIds: string[];
  onToggleJoinChallenge: (challengeId: string) => Promise<void>;
  onFoodLogged: () => Promise<void>;
  onToast: (msg: string) => void;
}

export default function NutritionGuideTab({
  uid,
  entries,
  joinedChallengeIds,
  onToggleJoinChallenge,
  onFoodLogged,
  onToast
}: Props) {
  const todayKey = getLocalDateKey();
  const [openGuideId, setOpenGuideId] = useState<string>("macros");
  const [selectedCategory, setSelectedCategory] = useState<"all" | NaturalFoodCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFood, setSelectedFood] = useState<NaturalFoodItem | null>(null);

  const [challenges, setChallenges] = useState<NutritionChallengeDef[]>(NUTRITION_CHALLENGES_SEED);
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>({});
  const [completingChallengeId, setCompletingChallengeId] = useState<string | null>(null);

  useEffect(() => {
    void loadNutritionChallenges().then(setChallenges);
  }, []);

  const filteredFoods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return NATURAL_FOODS_CATALOG.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.localNames.some((ln) => ln.toLowerCase().includes(q)) ||
        item.benefits.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery]);

  // Challenge completion map from entries (type === "challenge")
  const challengeCheckInsByChallenge = useMemo(() => {
    const map = new Map<string, Set<string>>();
    entries.forEach((e) => {
      if (e.type === "challenge" && e.challengeId) {
        if (!map.has(e.challengeId)) map.set(e.challengeId, new Set<string>());
        map.get(e.challengeId)!.add(e.date);
      }
    });
    return map;
  }, [entries]);

  const handleCompleteChallengeToday = async (ch: NutritionChallengeDef) => {
    setCompletingChallengeId(ch.id);
    const completedSet = challengeCheckInsByChallenge.get(ch.id) || new Set<string>();
    const nextDay = completedSet.has(todayKey) ? completedSet.size : completedSet.size + 1;
    await saveNutritionEntry(uid, {
      type: "challenge",
      date: todayKey,
      challengeId: ch.id,
      challengeTitle: ch.title,
      dayCompleted: nextDay,
      taskChecked: ch.dailyTasks[0] || "Completed today's check-in"
    });
    onToast(`${ch.title} checked in for today (Day ${nextDay}/${ch.durationDays})!`);
    await onFoodLogged();
    setCompletingChallengeId(null);
  };

  const handleLogNaturalFood = async (item: NaturalFoodItem) => {
    await saveNutritionEntry(uid, {
      type: "food",
      date: todayKey,
      mealSlot: "Snack",
      mealName: `${item.name} (${item.serving})`,
      ingredients: [item.name],
      calories: item.estimatedKcal,
      proteinG: item.proteinG,
      carbsG: item.carbsG,
      fatG: item.fatG,
      fiberG: item.fiberG,
      notes: "Whole natural food from Guide (Estimated)"
    });
    onToast(`Logged ${item.name} (${item.estimatedKcal} kcal Estimated) to Diary.`);
    setSelectedFood(null);
    await onFoodLogged();
  };

  return (
    <div className="space-y-6">
      {/* SECTION A: 7 PROFESSIONAL GUIDE SECTIONS */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#E10600]" />
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
              Professional Nutrition Guide
            </h2>
          </div>
          <span className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">7 Pillars</span>
        </div>

        <div className="space-y-2">
          {GUIDE_SECTIONS.map((sec) => {
            const isOpen = openGuideId === sec.id;
            return (
              <div
                key={sec.id}
                className="rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.03] border border-[var(--border)] dark:border-white/10 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenGuideId(isOpen ? "" : sec.id)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-black text-white">{sec.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-0.5">{sec.summary}</div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--text-muted)] dark:text-neutral-400 shrink-0 transition-transform ${
                      isOpen ? "rotate-180 text-[#E10600]" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <ul className="px-4 pb-3.5 pt-1 space-y-2 border-t border-[var(--border)] dark:border-white/10 text-xs text-neutral-200 list-disc list-inside">
                    {sec.bullets.map((b, i) => (
                      <li key={i} className="leading-relaxed text-[11px]">
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION B: NATURAL FOODS BROWSER */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
              Natural Whole-Food Browser
            </h2>
          </div>
          <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
            {filteredFoods.length} items shown
          </span>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] dark:text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search natural foods or local names (e.g. egusi, agbalumo, tiger nuts)..."
            className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-black/50 border border-[var(--border)] dark:border-white/15 text-xs text-white placeholder:text-neutral-500 focus:border-[#E10600] focus:outline-none"
          />
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
              selectedCategory === "all"
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
            }`}
          >
            All ({NATURAL_FOODS_CATALOG.length})
          </button>
          {(Object.keys(NATURAL_FOOD_CATEGORY_LABELS) as NaturalFoodCategory[]).map((cat) => {
            const count = NATURAL_FOODS_CATALOG.filter((f) => f.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                }`}
              >
                {NATURAL_FOOD_CATEGORY_LABELS[cat]} ({count})
              </button>
            );
          })}
        </div>

        {/* Cards List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredFoods.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedFood(selectedFood?.id === item.id ? null : item)}
              className="p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.07] border border-[var(--border)] dark:border-white/10 space-y-2 cursor-pointer transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-black text-white">{item.name}</div>
                  {item.localNames.length > 0 && (
                    <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate">
                      Also: {item.localNames.join(", ")}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-black text-[#FF6B6B] tabular-nums">
                    ~{item.estimatedKcal} kcal
                  </span>
                  <div className="text-[9px] text-amber-300 font-mono">Estimated</div>
                </div>
              </div>

              <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-300 line-clamp-2">{item.benefits}</div>

              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] dark:text-neutral-400 pt-1 border-t border-[var(--border)] dark:border-white/10">
                <span>Serving: {item.serving}</span>
                <span className="font-mono">P{item.proteinG}g C{item.carbsG}g F{item.fatG}g</span>
              </div>

              {selectedFood?.id === item.id && (
                <div
                  className="pt-2 border-t border-[var(--border)] dark:border-white/10 space-y-2 text-[11px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start gap-1.5 text-sky-300">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>Best time:</strong> {item.bestTimeToEat}
                    </span>
                  </div>
                  <div className="flex items-start gap-1.5 text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>Allergy caution:</strong> {item.allergyCaution}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLogNaturalFood(item)}
                    className="w-full min-h-[36px] rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log Serving to Diary</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* SECTION C: NUTRITION CHALLENGES */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
              Nutrition Challenges
            </h2>
          </div>
          <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
            {joinedChallengeIds.length} Joined
          </span>
        </div>

        <div className="space-y-3">
          {challenges.map((ch) => {
            const isJoined = joinedChallengeIds.includes(ch.id);
            const completedDates = challengeCheckInsByChallenge.get(ch.id) || new Set<string>();
            const doneToday = completedDates.has(todayKey);
            const streakCount = completedDates.size;

            return (
              <div
                key={ch.id}
                className="p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-white">{ch.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#D4AF37]/15 text-[#F4D06F] border border-[#D4AF37]/30">
                        {ch.badge}
                      </span>
                      {streakCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 flex items-center gap-1">
                          <Flame className="w-3 h-3" /> {streakCount}/{ch.durationDays}d
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-1">{ch.subtitle}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onToggleJoinChallenge(ch.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer ${
                      isJoined
                        ? "bg-white/10 text-neutral-200 border border-[var(--border)] dark:border-white/15"
                        : "bg-[#E10600] hover:bg-red-600 text-white"
                    }`}
                  >
                    {isJoined ? "Joined ✓" : "Join"}
                  </button>
                </div>

                {isJoined && (
                  <div className="space-y-2 pt-2 border-t border-[var(--border)] dark:border-white/10">
                    <div className="space-y-1.5">
                      {ch.dailyTasks.map((task, idx) => {
                        const taskKey = `${ch.id}_${idx}`;
                        const checked = Boolean(checkedTasks[taskKey]) || doneToday;
                        return (
                          <label
                            key={taskKey}
                            className="flex items-center gap-2 text-[11px] text-neutral-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCheckedTasks((prev) => ({
                                  ...prev,
                                  [taskKey]: !prev[taskKey]
                                }))
                              }
                              className="rounded accent-[#E10600]"
                            />
                            <span className={checked ? "line-through text-neutral-500" : ""}>{task}</span>
                          </label>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={doneToday || completingChallengeId === ch.id}
                      onClick={() => void handleCompleteChallengeToday(ch)}
                      className={`w-full min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        doneToday
                          ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                          : "bg-[#E10600] hover:bg-red-600 text-white"
                      }`}
                    >
                      {doneToday ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Completed Today</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>
                            {completingChallengeId === ch.id ? "Saving..." : "Complete Today"}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-neutral-500 text-center pb-2 flex items-center justify-center gap-1.5">
        <Award className="w-3.5 h-3.5 text-neutral-500" />
        <span>Educational guidance, not medical advice.</span>
      </p>
    </div>
  );
}

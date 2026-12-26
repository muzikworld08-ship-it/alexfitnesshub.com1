export interface DailyCheckInSnapshot {
  date: string;
  sleepHours?: number;
  sorenessLevel?: number; // 1 (fresh) to 5 (very sore)
  energyLevel?: number; // 1 (low) to 5 (high)
  stressLevel?: number; // 1 (calm) to 5 (high)
}

export interface BodyNeedsInput {
  caloriesEaten?: number | null;
  caloriesTarget?: number | null;
  proteinG?: number | null;
  proteinTargetG?: number | null;
  waterMl?: number | null;
  waterTargetMl?: number | null;
  sessionsLast7Days?: number | null;
  avgRpeLast7Days?: number | null;
  consecutiveTrainingDays?: number | null;
  setsByMuscleGroup?: Record<string, number> | null;
  lowNutrients?: string[] | null;
  checkIn?: DailyCheckInSnapshot | null;
  loggedDaysWindow?: number;
}

export interface BodyNeedSuggestion {
  id: string;
  title: string;
  action: string;
  why: string;
  facts: string[];
  priority: number; // higher = show first
  category: "nutrition" | "hydration" | "training" | "recovery";
}

export interface BodyNeedsResult {
  hasEnoughData: boolean;
  daysWindow: number;
  suggestions: BodyNeedSuggestion[];
  summaryContext: string;
}

/**
 * Rule-based "What My Body Needs Today" engine (Part 4.3).
 * Never invents missing values as zero. Gives practical habit guidance only — no medical diagnosis.
 */
export function bodyNeeds(input: BodyNeedsInput): BodyNeedsResult {
  const daysWindow = Math.max(1, Math.min(30, input.loggedDaysWindow || 7));
  const suggestions: BodyNeedSuggestion[] = [];

  let dataSignals = 0;
  if (typeof input.caloriesEaten === "number" && input.caloriesEaten > 0) dataSignals++;
  if (typeof input.proteinG === "number" && input.proteinG > 0) dataSignals++;
  if (typeof input.waterMl === "number" && input.waterMl > 0) dataSignals++;
  if (typeof input.sessionsLast7Days === "number" && input.sessionsLast7Days >= 0) dataSignals++;
  if (input.checkIn && (input.checkIn.sleepHours || input.checkIn.sorenessLevel || input.checkIn.energyLevel)) {
    dataSignals++;
  }

  if (dataSignals < 2) {
    return {
      hasEnoughData: false,
      daysWindow,
      suggestions: [],
      summaryContext: "Not enough recent logs yet to compute body-needs suggestions.",
    };
  }

  // 1. Recovery signals from daily check-in
  if (input.checkIn) {
    const sleep = input.checkIn.sleepHours;
    const soreness = input.checkIn.sorenessLevel;
    const stress = input.checkIn.stressLevel;
    if ((typeof sleep === "number" && sleep < 6.5) || (typeof soreness === "number" && soreness >= 4)) {
      const facts: string[] = [];
      if (typeof sleep === "number" && sleep < 6.5) facts.push(`Sleep logged: ${sleep}h (below 6.5h)`);
      if (typeof soreness === "number" && soreness >= 4) facts.push(`Soreness rated ${soreness}/5`);
      if (typeof stress === "number" && stress >= 4) facts.push(`Stress rated ${stress}/5`);
      suggestions.push({
        id: "recovery_easier_day",
        title: "Keep today lighter",
        action: "Swap heavy sets for mobility, walking, or a shorter technique session today.",
        why: "Short sleep or high soreness can reduce coordination and recovery quality between sessions.",
        facts,
        priority: 95,
        category: "recovery",
      });
    }
  }

  // 2. Hydration gap
  if (typeof input.waterMl === "number" && typeof input.waterTargetMl === "number" && input.waterTargetMl > 0) {
    const gap = Math.round(input.waterTargetMl - input.waterMl);
    if (gap >= 500) {
      suggestions.push({
        id: "hydration_gap",
        title: `Close a ${gap} ml water gap`,
        action: `Add 1–2 glasses of water before your next meal or workout.`,
        why: "Steady fluid intake supports workout performance, focus, and daily energy.",
        facts: [
          `Logged: ${Math.round(input.waterMl)} ml`,
          `Target: ${Math.round(input.waterTargetMl)} ml`,
        ],
        priority: gap >= 1200 ? 85 : 68,
        category: "hydration",
      });
    }
  }

  // 3. Protein remaining
  if (typeof input.proteinG === "number" && typeof input.proteinTargetG === "number" && input.proteinTargetG > 0) {
    const rem = Math.round(input.proteinTargetG - input.proteinG);
    if (rem >= 20) {
      suggestions.push({
        id: "protein_remaining",
        title: `Add ~${rem}g protein`,
        action: "Include eggs, fish, poultry, beans, Greek yogurt, or tofu in your next meal or snack.",
        why: "Meeting your estimated daily protein target helps repair muscle tissue after training.",
        facts: [
          `Protein logged: ${Math.round(input.proteinG)}g`,
          `Estimated target: ${Math.round(input.proteinTargetG)}g`,
        ],
        priority: rem >= 45 ? 88 : 72,
        category: "nutrition",
      });
    }
  }

  // 4. Calories remaining
  if (typeof input.caloriesEaten === "number" && typeof input.caloriesTarget === "number" && input.caloriesTarget > 0) {
    const rem = Math.round(input.caloriesTarget - input.caloriesEaten);
    if (rem >= 300) {
      suggestions.push({
        id: "calories_remaining",
        title: `~${rem} kcal remaining today`,
        action: "Round out the day with a balanced meal combining complex carbs, lean protein, and vegetables.",
        why: "Fueling steadily keeps energy consistent and prevents late-day under-eating.",
        facts: [
          `Calories logged: ${Math.round(input.caloriesEaten)} kcal`,
          `Estimated target: ${Math.round(input.caloriesTarget)} kcal`,
        ],
        priority: 62,
        category: "nutrition",
      });
    }
  }

  // 5. Training load (consecutive days / avg RPE / 7-day sessions)
  const consec = input.consecutiveTrainingDays ?? 0;
  const avgRpe = input.avgRpeLast7Days ?? 0;
  const sessions = input.sessionsLast7Days ?? null;
  if (consec >= 4 || avgRpe >= 8.5) {
    const facts: string[] = [];
    if (consec >= 4) facts.push(`${consec} consecutive training days`);
    if (avgRpe >= 8.5) facts.push(`Average RPE ${avgRpe.toFixed(1)}/10`);
    if (sessions !== null) facts.push(`${sessions} sessions in the last 7 days`);
    suggestions.push({
      id: "deload_signal",
      title: "Schedule a recovery day soon",
      action: "Plan an active recovery walk or full rest day in the next 24–48 hours.",
      why: "Stacking several consecutive or very hard days raises fatigue and slows strength progress.",
      facts,
      priority: 82,
      category: "training",
    });
  } else if (sessions !== null && sessions < 2) {
    suggestions.push({
      id: "consistency_session",
      title: "Fit in a short movement block",
      action: "Aim for a 20–30 minute bodyweight workout or brisk walk today.",
      why: "Even short sessions keep momentum strong during busy weeks.",
      facts: [`${sessions} session(s) logged in the last ${daysWindow} days`],
      priority: 58,
      category: "training",
    });
  }

  // 6. Muscle group volume balance if present
  if (input.setsByMuscleGroup && Object.keys(input.setsByMuscleGroup).length >= 2) {
    const entries = Object.entries(input.setsByMuscleGroup).sort((a, b) => a[1] - b[1]);
    const lowest = entries[0];
    const highest = entries[entries.length - 1];
    if (lowest && highest && highest[1] - lowest[1] >= 6) {
      suggestions.push({
        id: "muscle_balance",
        title: `Balance ${lowest[0]} work`,
        action: `Add 2–3 extra sets for ${lowest[0]} in your next session.`,
        why: "Keeping muscle-group volume balanced supports well-rounded strength and posture.",
        facts: [
          `${lowest[0]}: ${lowest[1]} sets`,
          `${highest[0]}: ${highest[1]} sets`,
        ],
        priority: 54,
        category: "training",
      });
    }
  }

  // 7. Low nutrient coverage if available
  if (Array.isArray(input.lowNutrients) && input.lowNutrients.length > 0) {
    suggestions.push({
      id: "nutrient_coverage",
      title: "Boost colorful whole foods",
      action: `Include foods rich in ${input.lowNutrients.slice(0, 3).join(", ")} today.`,
      why: "Variety across fruits, vegetables, legumes, nuts, and seeds covers key micronutrients.",
      facts: [`Lower logged coverage: ${input.lowNutrients.slice(0, 3).join(", ")}`],
      priority: 50,
      category: "nutrition",
    });
  }

  // Ensure at least 3 helpful data-grounded items when we have enough data
  if (suggestions.length < 3 && dataSignals >= 2) {
    suggestions.push({
      id: "steady_habits",
      title: "Keep your steady rhythm going",
      action: "Stick to your regular meal timing, water bottle refills, and sleep window tonight.",
      why: "Consistent daily basics compound faster than occasional extreme days.",
      facts: [`Based on ${dataSignals} tracked signals from your recent logs`],
      priority: 40,
      category: "recovery",
    });
  }

  const ordered = suggestions.sort((a, b) => b.priority - a.priority).slice(0, 5);
  const summaryContext = ordered
    .map((s) => `- ${s.title}: ${s.action} (${s.facts.join("; ")})`)
    .join("\n");

  return {
    hasEnoughData: true,
    daysWindow,
    suggestions: ordered,
    summaryContext,
  };
}

const DAILY_CHECKIN_PREFIX = "afh_daily_checkin_v1_";

export function loadDailyCheckIn(userId?: string): DailyCheckInSnapshot | null {
  if (typeof window === "undefined") return null;
  const safeId = String(userId || "guest").replace(/[^a-zA-Z0-9_-]+/g, "_");
  try {
    const raw = window.localStorage.getItem(`${DAILY_CHECKIN_PREFIX}${safeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyCheckInSnapshot;
    return parsed && typeof parsed === "object" && typeof parsed.date === "string"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function saveLocalDailyCheckIn(
  userId: string | undefined,
  snapshot: DailyCheckInSnapshot
): void {
  if (typeof window === "undefined") return;
  const safeId = String(userId || "guest").replace(/[^a-zA-Z0-9_-]+/g, "_");
  try {
    window.localStorage.setItem(`${DAILY_CHECKIN_PREFIX}${safeId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}


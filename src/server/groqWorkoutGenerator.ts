import {
  callGroqAiChat,
  extractJsonFromAiReply,
  getGroqModel,
  isGroqConfigured,
} from "./groqService.ts";

export interface VerifiedExerciseCandidate {
  id: string;
  name: string;
  equipment: string;
  muscleGroup: string;
  category: string;
  instructions?: string;
  gifUrl?: string;
  maleGifUrl?: string;
  femaleGifUrl?: string;
  audience?: string;
  locations?: string[];
  levels?: string[];
  approvedInjuryFlags?: string[];
}

export interface GeneratedWorkoutDrill {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  category: string;
  sets: number;
  reps: string;
  restSeconds: number;
  note: string;
  instructions: string;
  gifUrl?: string;
  maleGifUrl?: string;
  femaleGifUrl?: string;
}

export interface GeneratedWorkoutDay {
  dayNumber: number;
  weekNumber: number;
  dayOfWeek: number;
  title: string;
  focus: string;
  isRecoveryDay: boolean;
  drills: GeneratedWorkoutDrill[];
}

export interface GroqWorkoutRequest {
  programId: string;
  programTitle: string;
  level: "beginner" | "intermediate" | "advanced";
  location: "home" | "gym" | "both";
  equipment: string[];
  gender?: string;
  age?: number;
  trainingExperience?: string;
  targetMuscleGroups?: string[];
  daysPerWeek: number;
  durationWeeks: number;
  sessionDurationMinutes: number;
  injuries: string[];
  goal: string;
  restDays?: number[];
  previousWorkoutHistory?: string[];
  adminRules?: string;
  excludeExerciseIds?: string[];
  candidates: VerifiedExerciseCandidate[];
  timeContextSummary?: string;
  isEquipmentCompatible: (
    itemEquip: string[],
    userEquip: string[],
    loc: "home" | "gym" | "both",
    exName: string
  ) => boolean;
}

export interface GroqWorkoutGenerationResult {
  ok: boolean;
  provider?: "groq";
  model?: string;
  plan?: {
    title: string;
    summary: string;
    durationWeeks: number;
    daysPerWeek: number;
    days: GeneratedWorkoutDay[];
  };
  droppedUnverifiedCount: number;
  safetyNotice: string;
  eligibleExerciseCount: number;
  error?: string;
  statusCode?: number;
}

function buildLevelPrescriptionGuidelines(level: "beginner" | "intermediate" | "advanced"): string {
  if (level === "beginner") {
    return [
      "LEVEL GUIDELINES — BEGINNER:",
      "- Select fundamental, controlled movement patterns with low technical complexity.",
      "- Prescribe 2 to 3 sets per exercise, 10 to 15 reps (or 25-40s holds), 60 to 90s rest.",
      "- Include clear form cues focused on posture, breathing, and tempo.",
      "- Keep sessions focused: 5 to 7 distinct exercises per training day.",
    ].join("\n");
  }
  if (level === "intermediate") {
    return [
      "LEVEL GUIDELINES — INTERMEDIATE:",
      "- Balance compound strength lifts with targeted accessory movements.",
      "- Prescribe 3 to 4 sets per exercise, 8 to 12 reps (or 35-50s holds), 60 to 90s rest.",
      "- Build progressive weekly overload across multi-week blocks without repeating identical day lineups.",
      "- Include 6 to 8 distinct exercises per training day.",
    ].join("\n");
  }
  return [
    "LEVEL GUIDELINES — ADVANCED:",
    "- Use challenging compound progressions, unilateral stability, and targeted conditioning.",
    "- Prescribe 3 to 5 sets per exercise, 6 to 12 reps (or 40-60s holds), 60 to 120s rest for heavy compounds.",
    "- Program clear week-to-week volume/intensity progression and structured recovery.",
    "- Include 7 to 10 distinct exercises per training day.",
  ].join("\n");
}

function buildVerifiedAllowlist(req: GroqWorkoutRequest): Map<string, VerifiedExerciseCandidate> {
  const allowed = new Map<string, VerifiedExerciseCandidate>();
  const reqAudience = String(req.gender || "").trim().toLowerCase();
  const excludedSet = new Set((req.excludeExerciseIds || []).map((x) => String(x || "").trim()));
  const injurySet = new Set(
    (req.injuries || []).map((i) => String(i || "").trim().toLowerCase()).filter((i) => i && i !== "none")
  );
  const userEquip = (req.equipment || [])
    .map((e) => String(e || "").trim().toLowerCase())
    .filter(Boolean);

  for (const raw of req.candidates.slice(0, 600)) {
    const id = String(raw?.id || "").trim();
    const name = String(raw?.name || "").trim();
    if (!id || !name || excludedSet.has(id)) continue;

    const eq = String(raw?.equipment || "bodyweight").trim().toLowerCase();
    const itemAudience = String(raw?.audience || "everyone").trim().toLowerCase();
    const locs = Array.isArray(raw?.locations)
      ? raw.locations.map((l) => String(l || "").toLowerCase()).filter(Boolean)
      : [];
    const levels = Array.isArray(raw?.levels)
      ? raw.levels.map((l) => String(l || "").toLowerCase()).filter(Boolean)
      : [];
    const injuryFlags = Array.isArray(raw?.approvedInjuryFlags)
      ? raw.approvedInjuryFlags.map((f) => String(f || "").toLowerCase()).filter(Boolean)
      : [];

    // Audience filter
    if (
      (reqAudience === "female" || reqAudience === "women") &&
      (itemAudience === "male" || itemAudience === "men")
    ) {
      continue;
    }
    if (
      (reqAudience === "male" || reqAudience === "men") &&
      (itemAudience === "female" || itemAudience === "women")
    ) {
      continue;
    }

    // Injury exclusion check
    if (injurySet.size > 0 && injuryFlags.some((flag) => injurySet.has(flag))) {
      continue;
    }

    // Location check (when tagged)
    if (req.location !== "both" && locs.length > 0 && !locs.includes("both") && !locs.includes(req.location)) {
      continue;
    }

    // Level check (when tagged)
    if (levels.length > 0 && !levels.includes(req.level)) {
      continue;
    }

    // Strict equipment compatibility check
    const eqTokens = eq.split(/[,;/]+/).map((s) => s.trim()).filter(Boolean);
    if (!req.isEquipmentCompatible(eqTokens.length > 0 ? eqTokens : ["bodyweight"], userEquip, req.location, name)) {
      continue;
    }

    if (!allowed.has(id)) {
      const sanitizeUrl = (u: unknown) =>
        typeof u === "string" && (/^https?:\/\//i.test(u.trim()) || u.trim().startsWith("/assets/") || u.trim().startsWith("/api/cdn-image"))
          ? u.trim()
          : undefined;
      const maleGif = sanitizeUrl(raw?.maleGifUrl);
      const femaleGif = sanitizeUrl(raw?.femaleGifUrl);
      const defaultGif = sanitizeUrl(raw?.gifUrl);
      const selectedGif =
        (reqAudience === "female" || reqAudience === "women" || reqAudience === "woman") && femaleGif
          ? femaleGif
          : (reqAudience === "male" || reqAudience === "men" || reqAudience === "man") && maleGif
          ? maleGif
          : defaultGif || maleGif || femaleGif;
      allowed.set(id, {
        id,
        name: name.slice(0, 120),
        equipment: eq.slice(0, 80) || "bodyweight",
        muscleGroup: String(raw?.muscleGroup || raw?.category || "Full Body").trim().slice(0, 80),
        category: String(raw?.category || "Strength").trim().slice(0, 80),
        instructions: String(raw?.instructions || "").trim().slice(0, 600),
        gifUrl: selectedGif,
        ...(maleGif ? { maleGifUrl: maleGif } : {}),
        ...(femaleGif ? { femaleGifUrl: femaleGif } : {}),
        audience: itemAudience,
        locations: locs,
        levels,
        approvedInjuryFlags: injuryFlags,
      });
    }
  }

  return allowed;
}

function sanitizeParsedDays(params: {
  rawDays: any[];
  allowedMap: Map<string, VerifiedExerciseCandidate>;
  expectedDaysCount: number;
  level: "beginner" | "intermediate" | "advanced";
}): { days: GeneratedWorkoutDay[]; droppedUnverifiedCount: number } {
  let droppedUnverifiedCount = 0;
  const days: GeneratedWorkoutDay[] = [];
  const defaultSets = params.level === "beginner" ? 3 : params.level === "intermediate" ? 3 : 4;
  const defaultRest = params.level === "beginner" ? 60 : params.level === "intermediate" ? 60 : 75;

  for (let i = 0; i < params.rawDays.length; i++) {
    const rawDay = params.rawDays[i];
    if (!rawDay || typeof rawDay !== "object") continue;
    const dayNumber = Math.max(1, Math.round(Number(rawDay.dayNumber) || i + 1));
    const weekNumber = Math.floor((dayNumber - 1) / 7) + 1;
    const dayOfWeek = ((dayNumber - 1) % 7) + 1;
    const isRecoveryDay = Boolean(rawDay.isRecoveryDay);
    const rawDrills = Array.isArray(rawDay.drills) ? rawDay.drills : [];
    const seenInDay = new Set<string>();
    const drills: GeneratedWorkoutDrill[] = [];

    if (!isRecoveryDay) {
      for (const rd of rawDrills) {
        const candidateId = String(rd?.exerciseId || rd?.id || "").trim();
        const verified = params.allowedMap.get(candidateId);
        if (!verified) {
          droppedUnverifiedCount += 1;
          continue;
        }
        if (seenInDay.has(verified.id)) continue;
        seenInDay.add(verified.id);

        const sets = Math.max(1, Math.min(8, Math.round(Number(rd?.sets) || defaultSets)));
        const reps = String(rd?.reps || (params.level === "beginner" ? "10-12" : "8-12")).trim().slice(0, 40);
        const restSeconds = Math.max(15, Math.min(300, Math.round(Number(rd?.restSeconds) || defaultRest)));
        const note = String(rd?.note || "").trim().slice(0, 220);

        drills.push({
          exerciseId: verified.id,
          exerciseName: verified.name,
          muscleGroup: verified.muscleGroup,
          equipment: verified.equipment,
          category: verified.category,
          sets,
          reps,
          restSeconds,
          note,
          instructions: verified.instructions || note || "Perform with controlled form and steady breathing.",
          ...(verified.gifUrl ? { gifUrl: verified.gifUrl } : {}),
          ...(verified.maleGifUrl ? { maleGifUrl: verified.maleGifUrl } : {}),
          ...(verified.femaleGifUrl ? { femaleGifUrl: verified.femaleGifUrl } : {}),
        });
      }
    }

    days.push({
      dayNumber,
      weekNumber,
      dayOfWeek,
      title: String(rawDay.title || (isRecoveryDay ? "Active Recovery & Mobility" : `Day ${dayNumber} Training`)).trim().slice(0, 120),
      focus: String(rawDay.focus || (isRecoveryDay ? "Recovery" : "Full Body")).trim().slice(0, 80),
      isRecoveryDay: isRecoveryDay || drills.length === 0,
      drills,
    });

    if (days.length >= params.expectedDaysCount) break;
  }

  return { days, droppedUnverifiedCount };
}

/**
 * Generates a verified, multi-day or multi-week workout programme via Groq AI.
 * Strictly validates every exercise ID against the supplied exercise database.
 */
export async function generateGroqWorkoutProgram(
  req: GroqWorkoutRequest
): Promise<GroqWorkoutGenerationResult> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      droppedUnverifiedCount: 0,
      safetyNotice: "",
      eligibleExerciseCount: 0,
      error: "GROQ_API_KEY is not configured on the server. Add GROQ_API_KEY in Settings -> Secrets to enable Groq AI workout generation.",
    };
  }

  const allowedMap = buildVerifiedAllowlist(req);
  if (allowedMap.size < 3) {
    return {
      ok: false,
      statusCode: 400,
      droppedUnverifiedCount: 0,
      safetyNotice: "",
      eligibleExerciseCount: allowedMap.size,
      error: "Fewer than 3 verified exercises matched the selected equipment, location, level, gender, and injury safety filters. Broaden the filters or approve more exercise tags.",
    };
  }

  const durationWeeks = Math.max(1, Math.min(4, Math.round(req.durationWeeks || 1)));
  const daysPerWeek = Math.max(1, Math.min(7, Math.round(req.daysPerWeek || 3)));
  const totalDays = durationWeeks === 1 ? daysPerWeek : durationWeeks * 7;
  const maxCatalogForPrompt = 130;
  const catalogList = Array.from(allowedMap.values()).slice(0, maxCatalogForPrompt);

  const systemInstruction = [
    "You are AlexFitnessHub's certified strength & conditioning architect powered by Groq.",
    "STRICT DATABASE RULES:",
    "1. You MUST ONLY select exercises from the provided verified_exercises array using their EXACT `id` as `exerciseId`.",
    "2. NEVER invent exercise IDs, never rename exercises, and never reference exercises outside verified_exercises.",
    "3. Respect every injury exclusion, equipment constraint, training location, gender suitability, and session duration.",
    "4. Ensure strong exercise variety: zero duplicate exercises within the same day and minimal overlap between consecutive training days.",
    "5. Output ONLY valid JSON matching the requested schema — no markdown, no commentary outside JSON.",
    buildLevelPrescriptionGuidelines(req.level),
    req.timeContextSummary || "",
    req.adminRules ? `ADMIN PROGRAM RULES:\n${req.adminRules.slice(0, 800)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const safetyNotice = req.injuries.length > 0
    ? `Filtered out exercises flagged for: ${req.injuries.join(", ")}. Review before publishing. Not medical advice — consult a qualified professional for pain or injury.`
    : `Generated strictly from ${allowedMap.size} verified library exercises matched to ${req.level}, ${req.location}, and selected equipment.`;

  // For multi-week requests, generate one week at a time cleanly so Groq JSON stays compact & reliable
  const allDays: GeneratedWorkoutDay[] = [];
  let totalDropped = 0;
  let usedModel = getGroqModel();
  let planTitle = `${req.programTitle} (${req.level.charAt(0).toUpperCase() + req.level.slice(1)})`;
  let planSummary = "";

  for (let week = 1; week <= durationWeeks; week++) {
    const daysInThisWeek = durationWeeks === 1 ? daysPerWeek : 7;
    const startDayNum = (week - 1) * 7 + 1;
    const priorWeekExerciseIds = allDays
      .slice(-Math.min(allDays.length, 4))
      .flatMap((d) => d.drills.map((dr) => dr.exerciseId));

    const userPayload = {
      programTitle: req.programTitle,
      weekNumber: week,
      totalWeeks: durationWeeks,
      startDayNumber: startDayNum,
      daysToGenerate: daysInThisWeek,
      targetTrainingDaysThisWeek: Math.min(daysPerWeek, daysInThisWeek),
      restDaysPreferred: req.restDays || [],
      athleteProfile: {
        gender: req.gender || "Unspecified",
        age: req.age || null,
        fitnessLevel: req.level,
        trainingExperience: req.trainingExperience || req.level,
        goal: req.goal,
        location: req.location,
        equipment: req.equipment.length > 0 ? req.equipment : ["bodyweight only"],
        targetMuscleGroups: req.targetMuscleGroups || [],
        sessionDurationMinutes: req.sessionDurationMinutes,
        injuriesExcluded: req.injuries,
        previousWorkoutHistory: (req.previousWorkoutHistory || []).slice(0, 8),
      },
      progressionGuidance:
        week === 1
          ? "Foundation week: establish crisp technique and balanced full-split volume."
          : `Week ${week} progression: advance volume or intensity moderately vs Week ${week - 1} while rotating accessory movements.`,
      recentlyUsedExerciseIdsToMinimize: Array.from(new Set(priorWeekExerciseIds)).slice(0, 20),
      requiredOutputSchema: {
        title: "string",
        summary: "string",
        days: [
          {
            dayNumber: startDayNum,
            title: "string",
            focus: "string",
            isRecoveryDay: false,
            drills: [
              {
                exerciseId: "EXACT_ID_FROM_verified_exercises",
                sets: 3,
                reps: "10-12",
                restSeconds: 60,
                note: "short form cue",
              },
            ],
          },
        ],
      },
      verified_exercises: catalogList.map((ex) => ({
        id: ex.id,
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        equipment: ex.equipment,
        category: ex.category,
      })),
    };

    let weekResult: GeneratedWorkoutDay[] | null = null;
    let lastWeekErr = "Groq failed to return a valid workout week.";

    for (let attempt = 1; attempt <= 2; attempt++) {
      const retryPrompt =
        attempt === 1
          ? JSON.stringify(userPayload)
          : `${JSON.stringify(userPayload)}\n\nRETRY NOTICE: Previous response had an issue (${lastWeekErr}). Return ONLY valid JSON with exact exerciseId values copied verbatim from verified_exercises.`;

      const groqRes = await callGroqAiChat({
        systemInstruction,
        userMessage: retryPrompt,
        maxTokens: 3800,
        temperature: attempt === 1 ? 0.45 : 0.25,
        jsonMode: true,
        timeoutMs: 40000,
        maxRetries: 2,
      });

      if (!groqRes.ok || !groqRes.reply) {
        lastWeekErr = groqRes.error || "Groq request failed.";
        if (groqRes.status === 401 || groqRes.status === 503) {
          return {
            ok: false,
            statusCode: groqRes.status,
            droppedUnverifiedCount: totalDropped,
            safetyNotice,
            eligibleExerciseCount: allowedMap.size,
            error: lastWeekErr,
          };
        }
        continue;
      }

      usedModel = groqRes.model || usedModel;
      const parsedRes = extractJsonFromAiReply(groqRes.reply);
      if (!parsedRes.ok || !parsedRes.data || !Array.isArray(parsedRes.data.days)) {
        lastWeekErr = parsedRes.error || "Response JSON did not include a days array.";
        continue;
      }

      const { days, droppedUnverifiedCount } = sanitizeParsedDays({
        rawDays: parsedRes.data.days,
        allowedMap,
        expectedDaysCount: daysInThisWeek,
        level: req.level,
      });
      totalDropped += droppedUnverifiedCount;

      const trainingDays = days.filter((d) => !d.isRecoveryDay && d.drills.length > 0);
      if (trainingDays.length === 0) {
        lastWeekErr = "None of the returned exercise IDs matched the verified exercise library.";
        continue;
      }

      // Normalize day numbers sequentially across multi-week blocks
      days.forEach((d, idx) => {
        d.dayNumber = startDayNum + idx;
        d.weekNumber = week;
        d.dayOfWeek = idx + 1;
      });

      if (week === 1) {
        planTitle = String(parsedRes.data.title || planTitle).trim().slice(0, 120);
        planSummary = String(parsedRes.data.summary || "").trim().slice(0, 400);
      }

      weekResult = days;
      break;
    }

    if (!weekResult) {
      return {
        ok: false,
        statusCode: 502,
        droppedUnverifiedCount: totalDropped,
        safetyNotice,
        eligibleExerciseCount: allowedMap.size,
        error: `Groq could not generate a verified Week ${week}: ${lastWeekErr}`,
      };
    }

    allDays.push(...weekResult);
  }

  return {
    ok: true,
    provider: "groq",
    model: usedModel,
    plan: {
      title: planTitle,
      summary:
        planSummary ||
        `${durationWeeks}-week ${req.level} ${req.location} programme targeting ${req.goal} (${daysPerWeek} days/week, ~${req.sessionDurationMinutes} min/session).`,
      durationWeeks,
      daysPerWeek,
      days: allDays.slice(0, totalDays),
    },
    droppedUnverifiedCount: totalDropped,
    safetyNotice,
    eligibleExerciseCount: allowedMap.size,
  };
}

/**
 * Regenerates a single workout day via Groq AI using ONLY verified library exercises.
 */
export async function regenerateGroqWorkoutDay(
  req: GroqWorkoutRequest & {
    dayNumber: number;
    dayFocus?: string;
    currentDayTitle?: string;
  }
): Promise<{
  ok: boolean;
  provider?: "groq";
  model?: string;
  day?: GeneratedWorkoutDay;
  droppedUnverifiedCount: number;
  error?: string;
  statusCode?: number;
}> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      droppedUnverifiedCount: 0,
      error: "GROQ_API_KEY is not configured on the server.",
    };
  }

  const allowedMap = buildVerifiedAllowlist(req);
  if (allowedMap.size < 3) {
    return {
      ok: false,
      statusCode: 400,
      droppedUnverifiedCount: 0,
      error: "Fewer than 3 verified exercises matched the selected constraints.",
    };
  }

  const catalogList = Array.from(allowedMap.values()).slice(0, 120);
  const systemInstruction = [
    "You are AlexFitnessHub's certified strength & conditioning coach powered by Groq.",
    "Regenerate ONE single workout day using ONLY exact `id` values from `verified_exercises`.",
    "Avoid repeating exercises listed in `excludeExerciseIds` where alternatives exist.",
    "Return ONLY valid JSON: { dayNumber, title, focus, isRecoveryDay, drills: [{ exerciseId, sets, reps, restSeconds, note }] }.",
    buildLevelPrescriptionGuidelines(req.level),
  ].join("\n\n");

  const groqRes = await callGroqAiChat({
    systemInstruction,
    userMessage: JSON.stringify({
      dayNumber: req.dayNumber,
      requestedFocus: req.dayFocus || "Full Body",
      previousTitle: req.currentDayTitle || `Day ${req.dayNumber}`,
      goal: req.goal,
      level: req.level,
      location: req.location,
      equipment: req.equipment,
      sessionDurationMinutes: req.sessionDurationMinutes,
      injuriesExcluded: req.injuries,
      verified_exercises: catalogList.map((ex) => ({
        id: ex.id,
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        equipment: ex.equipment,
        category: ex.category,
      })),
    }),
    maxTokens: 1600,
    temperature: 0.55,
    jsonMode: true,
    timeoutMs: 30000,
    maxRetries: 2,
  });

  if (!groqRes.ok || !groqRes.reply) {
    return {
      ok: false,
      statusCode: groqRes.status || 502,
      droppedUnverifiedCount: 0,
      error: groqRes.error || "Groq failed to regenerate day.",
    };
  }

  const parsedRes = extractJsonFromAiReply(groqRes.reply);
  if (!parsedRes.ok || !parsedRes.data) {
    return {
      ok: false,
      statusCode: 502,
      droppedUnverifiedCount: 0,
      error: parsedRes.error || "Groq returned malformed JSON for day regeneration.",
    };
  }

  const { days, droppedUnverifiedCount } = sanitizeParsedDays({
    rawDays: [{ ...parsedRes.data, dayNumber: req.dayNumber }],
    allowedMap,
    expectedDaysCount: 1,
    level: req.level,
  });

  if (!days[0] || (!days[0].isRecoveryDay && days[0].drills.length === 0)) {
    return {
      ok: false,
      statusCode: 502,
      droppedUnverifiedCount,
      error: "Groq did not return any verified exercises matching your constraints.",
    };
  }

  return {
    ok: true,
    provider: "groq",
    model: groqRes.model,
    day: days[0],
    droppedUnverifiedCount,
  };
}

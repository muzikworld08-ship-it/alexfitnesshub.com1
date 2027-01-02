import type { Express, Request, Response } from "express";
import { callGroqAiChat, extractJsonFromAiReply, isGroqConfigured } from "./groqService";

export type AiWorkoutLevel = "beginner" | "intermediate" | "advanced";

export interface PrescriptionExerciseInput {
  id: string;
  name: string;
  muscleGroups?: string[];
  category?: string;
  isTimeBased?: boolean;
}

export interface PrescribedExerciseDTO {
  exerciseKey: string;
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  restLabel: string;
  timerSeconds: number | null;
  durationLabel: string | null;
  coachingCue: string;
}

export interface WorkoutDayPrescriptionDTO {
  workoutDayKey: string;
  workoutTitle: string;
  level: AiWorkoutLevel;
  model: string;
  generatedAt: string;
  exercises: PrescribedExerciseDTO[];
}

export function normalizeAiWorkoutLevel(raw?: unknown): AiWorkoutLevel {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("adv") || s.includes("pro") || s.includes("expert")) return "advanced";
  if (s.includes("inter") || s.includes("mod")) return "intermediate";
  return "beginner";
}

export function formatHoldDurationLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return "";
  if (s < 60) return `${s} sec`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${mins} min ${rem} sec` : `${mins} min`;
}

export function formatRestDurationLabel(seconds: number): string {
  const s = Math.max(10, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function isLikelyTimeBasedExercise(name: string, category?: string, explicitFlag?: boolean): boolean {
  if (explicitFlag) return true;
  const hay = `${name} ${category || ""}`.toLowerCase();
  return /\b(plank|hold|wall\s*sit|hollow\s*body|dead\s*hang|isometric|l-sit|bridge\s*hold|side\s*plank|stretch|run|jog|walk|sprint|cycle|row|jump\s*rope|mountain\s*climber|battle\s*rope|treadmill|elliptical|bike)\b/.test(
    hay
  );
}

export function validatePrescriptionPayload(
  rawData: any,
  inputExercises: PrescriptionExerciseInput[],
  meta: { workoutDayKey: string; workoutTitle: string; level: AiWorkoutLevel; model: string }
): { ok: true; plan: WorkoutDayPrescriptionDTO } | { ok: false; error: string } {
  const rows: any[] = Array.isArray(rawData?.exercises) ? rawData.exercises : [];
  if (rows.length === 0) {
    return { ok: false, error: "Groq AI did not return exercise prescriptions." };
  }

  const byKey = new Map<string, any>();
  const byName = new Map<string, any>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const k = String(row.exerciseKey || row.id || "").trim().toLowerCase();
    const n = String(row.name || "").trim().toLowerCase();
    if (k) byKey.set(k, row);
    if (n) byName.set(n, row);
  }

  const prescribed: PrescribedExerciseDTO[] = [];
  for (const ex of inputExercises) {
    const keyLower = ex.id.trim().toLowerCase();
    const nameLower = ex.name.trim().toLowerCase();
    const match = byKey.get(keyLower) || byName.get(nameLower);
    if (!match) {
      return { ok: false, error: `Groq AI response omitted prescription for "${ex.name}".` };
    }

    const setsNum = Math.round(Number(match.sets));
    if (!Number.isFinite(setsNum) || setsNum < 1 || setsNum > 10) {
      return { ok: false, error: `Invalid sets value returned for "${ex.name}".` };
    }

    const restNum = Math.round(Number(match.restSeconds));
    if (!Number.isFinite(restNum) || restNum < 10 || restNum > 300) {
      return { ok: false, error: `Invalid rest timer returned for "${ex.name}".` };
    }

    const rawTimer = match.timerSeconds === null || match.timerSeconds === undefined ? null : Math.round(Number(match.timerSeconds));
    const timeBased = isLikelyTimeBasedExercise(ex.name, ex.category, ex.isTimeBased);
    const validTimer =
      rawTimer !== null && Number.isFinite(rawTimer) && rawTimer >= 10 && rawTimer <= 3600
        ? rawTimer
        : null;

    const repsText = String(match.reps || "").trim().slice(0, 60);
    const durationLabel = validTimer ? formatHoldDurationLabel(validTimer) : null;

    if (!repsText && !durationLabel) {
      return { ok: false, error: `Missing reps or timer for "${ex.name}".` };
    }

    prescribed.push({
      exerciseKey: ex.id,
      name: ex.name,
      sets: setsNum,
      reps: timeBased && durationLabel ? durationLabel : repsText || durationLabel || "",
      restSeconds: restNum,
      restLabel: formatRestDurationLabel(restNum),
      timerSeconds: validTimer,
      durationLabel,
      coachingCue: String(match.coachingCue || match.note || "").trim().slice(0, 180),
    });
  }

  return {
    ok: true,
    plan: {
      workoutDayKey: meta.workoutDayKey,
      workoutTitle: meta.workoutTitle,
      level: meta.level,
      model: meta.model,
      generatedAt: new Date().toISOString(),
      exercises: prescribed,
    },
  };
}

export function registerGroqWorkoutPrescriptionRoutes(app: Express): void {
  app.post("/api/groq/prescribe-workout-day", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    if (!isGroqConfigured()) {
      return res.status(503).json({
        success: false,
        errorCode: "NOT_CONFIGURED",
        error:
          "GROQ_API_KEY is not configured on the server yet. Add it in Settings → Secrets so AI can set your sets, reps, and timers.",
      });
    }

    const body = req.body || {};
    const workoutDayKey = String(body.workoutDayKey || "").trim().slice(0, 160);
    const workoutTitle = String(body.workoutTitle || "Workout Day").trim().slice(0, 160);
    const level = normalizeAiWorkoutLevel(body.userLevel || body.level);
    const rawExercises: any[] = Array.isArray(body.exercises) ? body.exercises : [];

    if (!workoutDayKey || rawExercises.length === 0) {
      return res.status(400).json({
        success: false,
        errorCode: "INVALID_REQUEST",
        error: "workoutDayKey and at least one exercise are required.",
      });
    }

    const exercises: PrescriptionExerciseInput[] = rawExercises
      .slice(0, 24)
      .map((ex, idx) => ({
        id: String(ex?.id || ex?.exerciseKey || `ex_${idx}`).trim().slice(0, 120),
        name: String(ex?.name || `Exercise ${idx + 1}`).trim().slice(0, 140),
        muscleGroups: Array.isArray(ex?.muscleGroups)
          ? ex.muscleGroups.map((m: any) => String(m).trim()).filter(Boolean).slice(0, 6)
          : [],
        category: typeof ex?.category === "string" ? ex.category.trim().slice(0, 60) : "",
        isTimeBased: Boolean(ex?.isTimeBased),
      }))
      .filter((ex) => ex.name.length > 0);

    const systemInstruction = `You are an elite strength and conditioning coach for Alex Fitness.
Prescribe personalized sets, reps, restSeconds, and timerSeconds for EVERY exercise in the user's workout day, tailored strictly to their fitness level (${level}).
Rules:
- Return ONLY valid JSON matching the exact schema below. No markdown fences or commentary.
- Scale difficulty genuinely to "${level}":
  * beginner: conservative sets (2-3), controlled reps (10-12 or shorter holds e.g. 30-60s plank), longer recovery (60-90s).
  * intermediate: solid volume (3-4 sets), focused reps (8-12 or holds like 60-90s / 1 min 30 sec plank), rest 45-75s.
  * advanced: challenging volume (4-5 sets), demanding rep ranges or holds (e.g. 120-180s / 2-3 min plank), sharp rest 30-60s.
- For time-based / isometric / plank / cardio exercises, ALWAYS set "timerSeconds" as an integer in seconds (e.g., 60 for 1 min, 90 for 1 min 30 sec, 120 for 2 min) and write "reps" in human-readable minutes/seconds (e.g. "1 min 30 sec").
- For rep-based strength exercises, set "timerSeconds": null and provide crisp rep targets (e.g. "10-12 reps").
- Include EVERY exerciseKey exactly as provided. Do NOT skip any exercise.
Schema:
{
  "exercises": [
    {
      "exerciseKey": "exact id",
      "name": "exact name",
      "sets": 3,
      "reps": "10-12 reps" or "1 min 30 sec",
      "restSeconds": 60,
      "timerSeconds": null or integer seconds,
      "coachingCue": "one crisp level-specific cue"
    }
  ]
}`;

    const userMessage = JSON.stringify({
      workoutTitle,
      userLevel: level,
      exercises: exercises.map((ex) => ({
        exerciseKey: ex.id,
        name: ex.name,
        muscleGroups: ex.muscleGroups,
        category: ex.category,
        timeBased: isLikelyTimeBasedExercise(ex.name, ex.category, ex.isTimeBased),
      })),
    });

    const aiRes = await callGroqAiChat({
      systemInstruction,
      userMessage,
      maxTokens: 1600,
      temperature: 0.25,
      jsonMode: true,
      timeoutMs: 20000,
      maxRetries: 2,
    });

    if (!aiRes.ok || !aiRes.reply) {
      return res.status(aiRes.status === 503 ? 503 : 502).json({
        success: false,
        errorCode: aiRes.status === 503 ? "NOT_CONFIGURED" : "AI_ERROR",
        error: aiRes.error || "Groq AI could not generate prescriptions right now. Please retry.",
      });
    }

    const parsed = extractJsonFromAiReply(aiRes.reply);
    if (!parsed.ok) {
      return res.status(502).json({
        success: false,
        errorCode: "MALFORMED_RESPONSE",
        error: parsed.error || "Groq AI returned unreadable data. Please retry.",
      });
    }

    const validated = validatePrescriptionPayload(parsed.data, exercises, {
      workoutDayKey,
      workoutTitle,
      level,
      model: aiRes.model || "groq",
    });

    if (validated.ok === false) {
      return res.status(502).json({
        success: false,
        errorCode: "VALIDATION_FAILED",
        error: validated.error,
      });
    }

    return res.status(200).json({
      success: true,
      plan: validated.plan,
    });
  });
}

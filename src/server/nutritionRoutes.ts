import type { Express, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";

export interface NutritionRouteDeps {
  verifyFirebaseIdToken: (
    token: string
  ) => Promise<{ uid: string; email?: string; email_verified?: boolean; premium?: boolean } | null>;
}

export interface SanitizedMealAnalysis {
  mealName: string;
  ingredients: string[];
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  confidence: number;
}

const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_NOTES_LENGTH = 400;

function stripDataUrlPrefix(raw: string): string {
  return raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "").replace(/\s+/g, "");
}

function estimateBase64Bytes(cleanBase64: string): number {
  const padding = cleanBase64.endsWith("==") ? 2 : cleanBase64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((cleanBase64.length * 3) / 4) - padding);
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampConfidence(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.75;
  return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
}

export function sanitizeMealAnalysisOutput(raw: any): SanitizedMealAnalysis {
  const mealName =
    typeof raw?.mealName === "string" && raw.mealName.trim().length > 0
      ? raw.mealName.trim().slice(0, 120)
      : "Analyzed Meal";

  const ingredients = Array.isArray(raw?.ingredients)
    ? raw.ingredients
        .map((item: unknown) => (typeof item === "string" ? item.trim().slice(0, 60) : ""))
        .filter((s: string) => s.length > 0)
        .slice(0, 20)
    : [];

  return {
    mealName,
    ingredients,
    calories: clampInt(raw?.calories, 0, 5000, 0),
    proteinG: clampInt(raw?.proteinG, 0, 500, 0),
    carbsG: clampInt(raw?.carbsG, 0, 500, 0),
    fatG: clampInt(raw?.fatG, 0, 500, 0),
    fiberG: clampInt(raw?.fiberG, 0, 200, 0),
    confidence: clampConfidence(raw?.confidence)
  };
}

export function registerNutritionRoutes(app: Express, deps: NutritionRouteDeps): void {
  let cachedAi: GoogleGenAI | null = null;

  const getAi = (): GoogleGenAI | null => {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    if (!key || key === "MY_GEMINI_API_KEY" || key.length < 10) {
      return null;
    }
    if (!cachedAi) {
      cachedAi = new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build"
          }
        }
      });
    }
    return cachedAi;
  };

  app.post("/api/nutrition/analyze", async (req: Request, res: Response) => {
    try {
      const authHeader = String(req.headers.authorization || "");
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!token) {
        return res.status(401).json({ error: "Authentication required to analyze meals." });
      }

      const decoded = await deps.verifyFirebaseIdToken(token);
      if (!decoded?.uid) {
        return res.status(401).json({ error: "Invalid or expired authentication session." });
      }

      const rawNotes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
      const notes = rawNotes.slice(0, MAX_NOTES_LENGTH);

      const rawImage = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
      const cleanBase64 = rawImage ? stripDataUrlPrefix(rawImage) : "";

      if (!cleanBase64 && !notes) {
        return res.status(400).json({ error: "Provide a meal photo or notes to analyze." });
      }

      if (cleanBase64) {
        if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
          return res.status(400).json({ error: "Malformed image payload." });
        }
        const byteSize = estimateBase64Bytes(cleanBase64);
        if (byteSize > MAX_IMAGE_BYTES) {
          return res.status(413).json({
            error: "Meal photo exceeds 400 KB limit after compression."
          });
        }
      }

      const ai = getAi();
      if (!ai) {
        return res.status(503).json({
          error: "Meal AI analyzer is not configured on the server. Enter macros manually.",
          fallback: true
        });
      }

      const inputParts: any[] = [];
      if (cleanBase64) {
        inputParts.push({
          type: "image",
          mime_type: "image/jpeg",
          data: cleanBase64
        });
      }
      inputParts.push({
        type: "text",
        text: notes
          ? `Analyze the meal shown and any user context: "${notes}". Return realistic portion nutrition estimates.`
          : "Analyze the meal shown in the photo and return realistic portion nutrition estimates."
      });

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "You are an expert sports nutritionist specializing in African and international whole-food meals. Estimate realistic calories and macros conservatively for one serving.",
        input: inputParts,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              mealName: { type: "string" },
              ingredients: {
                type: "array",
                items: { type: "string" }
              },
              calories: { type: "number" },
              proteinG: { type: "number" },
              carbsG: { type: "number" },
              fatG: { type: "number" },
              fiberG: { type: "number" },
              confidence: { type: "number" }
            },
            required: [
              "mealName",
              "ingredients",
              "calories",
              "proteinG",
              "carbsG",
              "fatG",
              "fiberG",
              "confidence"
            ]
          }
        }
      });

      const jsonText = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(jsonText);
      const sanitized = sanitizeMealAnalysisOutput(parsed);

      return res.json({
        success: true,
        result: sanitized
      });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err || "Meal analysis failed");
      console.warn("[Nutrition Analyze Notice]:", msg);
      return res.status(502).json({
        error: "Could not analyze meal right now. Enter calories & macros manually.",
        fallback: true
      });
    }
  });
}

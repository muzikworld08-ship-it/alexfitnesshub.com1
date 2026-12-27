import type { Express, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { buildAiTimeSystemInstruction, resolveServerTimeContext } from "./dateTimeContext";

export interface FoodRouteDeps {
  verifyFirebaseIdToken: (
    token: string
  ) => Promise<{ uid: string; email?: string; email_verified?: boolean; premium?: boolean } | null>;
}

function getBearerToken(req: Request): string {
  const auth = String(req.headers.authorization || "");
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

function safeNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
}

export function registerFoodRoutes(app: Express, deps: FoodRouteDeps): void {
  // GET /api/food/barcode/:code — proxy to Open Food Facts (no invented values)
  app.get("/api/food/barcode/:code", async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code || "").replace(/\s+/g, "");
      if (!/^\d{8,14}$/.test(code)) {
        return res.status(400).json({ error: "Barcode must be 8 to 14 digits." });
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let apiRes: globalThis.Response;
      try {
        apiRes = await fetch(
          `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(code)}.json`,
          {
            signal: controller.signal,
            headers: { "User-Agent": "AlexFitnessHub/1.0" },
          }
        );
      } finally {
        clearTimeout(timeout);
      }

      if (!apiRes.ok) {
        return res.status(502).json({
          error: "Food database is temporarily unavailable. You can enter this meal manually.",
        });
      }

      const payload = (await apiRes.json()) as {
        status?: number;
        product?: {
          product_name?: string;
          brands?: string;
          serving_size?: string;
          quantity?: string;
          image_front_small_url?: string;
          nutriments?: Record<string, unknown>;
        };
      };

      if (!payload || payload.status !== 1 || !payload.product) {
        return res.status(404).json({
          error: "Product not found for this barcode. Please log it manually.",
        });
      }

      const p = payload.product;
      const n = p.nutriments || {};
      const calories100 =
        safeNum(n["energy-kcal_100g"]) ??
        safeNum(n["energy-kcal_serving"]) ??
        safeNum(n["energy-kcal"]);
      const protein100 =
        safeNum(n["proteins_100g"]) ?? safeNum(n["proteins_serving"]);
      const carbs100 =
        safeNum(n["carbohydrates_100g"]) ?? safeNum(n["carbohydrates_serving"]);
      const fat100 = safeNum(n["fat_100g"]) ?? safeNum(n["fat_serving"]);
      const fiber100 = safeNum(n["fiber_100g"]) ?? safeNum(n["fiber_serving"]);
      const sugar100 = safeNum(n["sugars_100g"]) ?? safeNum(n["sugars_serving"]);

      if (calories100 === null && protein100 === null && carbs100 === null && fat100 === null) {
        return res.status(404).json({
          error: "Product found, but nutrition label data is missing. Please enter manually.",
          productName: p.product_name || "Unknown Product",
        });
      }

      return res.json({
        barcode: code,
        productName: String(p.product_name || "Packaged Food").trim(),
        brand: String(p.brands || "").trim(),
        servingSize: String(p.serving_size || p.quantity || "100 g").trim(),
        imageUrl: typeof p.image_front_small_url === "string" ? p.image_front_small_url : "",
        basis: n["energy-kcal_100g"] !== undefined ? "per 100g" : "per serving",
        nutritionSource: "Open Food Facts Label",
        calories: calories100,
        proteinG: protein100,
        carbsG: carbs100,
        fatG: fat100,
        fiberG: fiber100,
        sugarG: sugar100,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("abort")) {
        return res.status(504).json({ error: "Barcode lookup timed out. Please try again." });
      }
      return res.status(500).json({ error: "Unable to look up barcode right now." });
    }
  });

  // POST /api/nutrition/parse-text — parses spoken/typed meal text into structured items (Estimated)
  app.post("/api/nutrition/parse-text", async (req: Request, res: Response) => {
    try {
      const token = getBearerToken(req);
      const decoded = token ? await deps.verifyFirebaseIdToken(token) : null;
      if (!decoded?.uid) {
        return res.status(401).json({ error: "Please sign in to use voice meal parsing." });
      }

      const rawText = String(req.body?.text || "").trim().slice(0, 600);
      if (rawText.length < 3) {
        return res.status(400).json({ error: "Please describe what you ate first." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "Meal parsing service is not configured yet. Please enter values manually.",
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });
      const prompt = [
        "Parse the following meal description into structured nutrition estimates.",
        "If an amount is unclear, make a reasonable everyday portion estimate.",
        "Every item is an ESTIMATE and must include nutritionSource: 'Estimated'.",
        `Description: "${rawText}"`,
      ].join("\n");

      const timeCtx = resolveServerTimeContext(req);
      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        system_instruction: `${buildAiTimeSystemInstruction(timeCtx)}\n\nParse spoken or typed food descriptions into realistic single-meal nutrition estimates.`,
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              mealName: { type: "string" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    portion: { type: "string" },
                    calories: { type: "number" },
                    proteinG: { type: "number" },
                    carbsG: { type: "number" },
                    fatG: { type: "number" },
                  },
                  required: ["name", "portion", "calories", "proteinG", "carbsG", "fatG"],
                },
              },
              totalCalories: { type: "number" },
              totalProteinG: { type: "number" },
              totalCarbsG: { type: "number" },
              totalFatG: { type: "number" },
              nutritionSource: { type: "string" },
            },
            required: ["mealName", "items", "totalCalories", "totalProteinG", "totalCarbsG", "totalFatG"],
          },
        },
      });

      const outText =
        typeof (interaction as { output_text?: string }).output_text === "string"
          ? (interaction as { output_text: string }).output_text.trim()
          : "";

      if (!outText) {
        return res.status(502).json({ error: "AI returned an empty meal parse. Please try again." });
      }

      const jsonMatch = outText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return res.status(502).json({ error: "Could not parse meal text. Try being more specific." });
      }

      const parsed = JSON.parse(jsonMatch[0]) as {
        mealName?: string;
        items?: Array<Record<string, unknown>>;
        totalCalories?: number;
        totalProteinG?: number;
        totalCarbsG?: number;
        totalFatG?: number;
      };

      const items = Array.isArray(parsed.items)
        ? parsed.items.slice(0, 12).map((it) => ({
            name: String(it.name || "Food item").slice(0, 80),
            portion: String(it.portion || "1 serving").slice(0, 40),
            calories: Math.max(0, Math.round(Number(it.calories) || 0)),
            proteinG: Math.max(0, Math.round((Number(it.proteinG) || 0) * 10) / 10),
            carbsG: Math.max(0, Math.round((Number(it.carbsG) || 0) * 10) / 10),
            fatG: Math.max(0, Math.round((Number(it.fatG) || 0) * 10) / 10),
          }))
        : [];

      const totalCalories = Math.max(
        0,
        Math.round(Number(parsed.totalCalories) || items.reduce((s, i) => s + i.calories, 0))
      );
      const totalProteinG = Math.max(
        0,
        Math.round((Number(parsed.totalProteinG) || items.reduce((s, i) => s + i.proteinG, 0)) * 10) / 10
      );
      const totalCarbsG = Math.max(
        0,
        Math.round((Number(parsed.totalCarbsG) || items.reduce((s, i) => s + i.carbsG, 0)) * 10) / 10
      );
      const totalFatG = Math.max(
        0,
        Math.round((Number(parsed.totalFatG) || items.reduce((s, i) => s + i.fatG, 0)) * 10) / 10
      );

      return res.json({
        mealName: String(parsed.mealName || rawText.slice(0, 50)).trim(),
        items,
        totalCalories,
        totalProteinG,
        totalCarbsG,
        totalFatG,
        nutritionSource: "Estimated",
      });
    } catch {
      return res.status(502).json({
        error: "Unable to parse your meal description right now. Please log manually.",
      });
    }
  });
}

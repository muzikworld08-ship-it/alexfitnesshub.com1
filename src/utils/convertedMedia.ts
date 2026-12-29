import rawManifest from "../data/convertedMediaManifest.json";

export interface ConvertedExerciseMedia {
  id: string;
  mp4Url: string;
  webmUrl: string;
  posterUrl: string;
  width: number;
  height: number;
  hasConvertedVideo: true;
}

type CompactManifestEntry = [string, number, number];
const manifestMap = rawManifest as unknown as Record<string, CompactManifestEntry>;

const PNG_TO_WEBP_MAP: Record<string, string> = {
  "/images/alex-fitness-coach.png": "/images/alex-fitness-coach.webp",
  "/images/belly-fat-shred-hero.png": "/images/belly-fat-shred-hero.webp",
  "/images/hero-athlete-shred.png": "/images/hero-athlete-shred.webp",
  "/images/hero-gym-facility.png": "/images/hero-gym-facility.webp",
  "/images/lifestyle-academy-stretch.png": "/images/lifestyle-academy-stretch.webp",
  "/images/nutrition-meal-calibrator.png": "/images/nutrition-meal-calibrator.webp",
};

function normalizeLookupCandidates(url?: string | null): string[] {
  if (!url || typeof url !== "string") return [];
  const trimmed = url.trim();
  if (!trimmed) return [];
  const candidates = [trimmed];
  if (trimmed.startsWith("http://")) {
    candidates.push("https://" + trimmed.slice(7));
  } else if (trimmed.startsWith("https://")) {
    candidates.push("http://" + trimmed.slice(8));
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname.includes("/api/cdn-image")) {
      const inner = parsed.searchParams.get("url");
      if (inner) candidates.push(inner);
    }
  } catch {
    if (trimmed.startsWith("/api/cdn-image")) {
      try {
        const parsed = new URL(trimmed, "https://alexfitnesshub.local");
        const inner = parsed.searchParams.get("url");
        if (inner) candidates.push(inner);
      } catch {}
    }
  }
  return candidates;
}

export function resolveConvertedExerciseMedia(url?: string | null): ConvertedExerciseMedia | null {
  for (const candidate of normalizeLookupCandidates(url)) {
    const entry = manifestMap[candidate];
    if (Array.isArray(entry) && entry[0]) {
      const [id, w, h] = entry;
      return {
        id,
        mp4Url: `/assets/media/ex/${id}.mp4`,
        webmUrl: `/assets/media/ex/${id}.webm`,
        posterUrl: `/assets/media/ex/${id}.webp`,
        width: w || 360,
        height: h || 360,
        hasConvertedVideo: true,
      };
    }
  }
  return null;
}

export function resolveOptimizedStaticImage(url?: string | null): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  return PNG_TO_WEBP_MAP[trimmed] || trimmed;
}

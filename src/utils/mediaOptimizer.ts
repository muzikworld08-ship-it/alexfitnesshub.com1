/**
 * Client-side media compression and thumbnail/poster generation for the community feed.
 * Reduces upload size dramatically (often 5-12x smaller photos) and creates fast-loading
 * preview thumbnails and video posters so scrolling stays smooth on mobile connections.
 */

export interface OptimizedImageResult {
  mainBlob: Blob;
  mainMime: string;
  mainExt: string;
  thumbBlob: Blob | null;
  thumbMime: string;
  thumbExt: string;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
}

export interface VideoPosterResult {
  posterBlob: Blob;
  posterMime: "image/jpeg";
  posterExt: "jpg";
  width: number;
  height: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

function loadHtmlImageFromFile(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err instanceof Error ? err : new Error("Could not decode image."));
    };
    img.src = objectUrl;
  });
}

function supportsWebpEncode(): boolean {
  try {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 4;
    return c.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

function inferFallbackExt(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "jpg";
}

/**
 * Compresses an uploaded photo to max 1440px (WebP when supported, else JPEG)
 * and creates a compact 480px thumbnail for instant feed paint.
 * Animated GIFs and non-decodable files (e.g., HEIC on unsupported browsers) pass through safely.
 */
export async function optimizeFeedImage(
  file: File | Blob,
  options?: { maxDim?: number; thumbMaxDim?: number; quality?: number; thumbQuality?: number }
): Promise<OptimizedImageResult> {
  const maxDim = options?.maxDim ?? 1440;
  const thumbMaxDim = options?.thumbMaxDim ?? 480;
  const quality = options?.quality ?? 0.82;
  const thumbQuality = options?.thumbQuality ?? 0.7;
  const rawMime = String(file.type || "image/jpeg").split(";")[0].trim().toLowerCase();
  const originalBytes = file.size || 0;

  // Preserve animated GIFs untouched
  if (rawMime === "image/gif" || typeof document === "undefined") {
    return {
      mainBlob: file,
      mainMime: rawMime || "image/jpeg",
      mainExt: inferFallbackExt(rawMime),
      thumbBlob: null,
      thumbMime: "image/jpeg",
      thumbExt: "jpg",
      originalBytes,
      optimizedBytes: originalBytes,
      width: 0,
      height: 0,
    };
  }

  let img: HTMLImageElement;
  try {
    img = await loadHtmlImageFromFile(file);
  } catch {
    // Fallback untouched for HEIC/unsupported browser codecs
    return {
      mainBlob: file,
      mainMime: rawMime || "image/jpeg",
      mainExt: inferFallbackExt(rawMime),
      thumbBlob: null,
      thumbMime: "image/jpeg",
      thumbExt: "jpg",
      originalBytes,
      optimizedBytes: originalBytes,
      width: 0,
      height: 0,
    };
  }

  const natW = img.naturalWidth || img.width || 0;
  const natH = img.naturalHeight || img.height || 0;
  if (natW <= 0 || natH <= 0) {
    return {
      mainBlob: file,
      mainMime: rawMime || "image/jpeg",
      mainExt: inferFallbackExt(rawMime),
      thumbBlob: null,
      thumbMime: "image/jpeg",
      thumbExt: "jpg",
      originalBytes,
      optimizedBytes: originalBytes,
      width: natW,
      height: natH,
    };
  }

  const preferWebp = supportsWebpEncode();
  const encodeMime = preferWebp ? "image/webp" : "image/jpeg";
  const encodeExt = preferWebp ? "webp" : "jpg";

  // 1. Main feed image (max 1440px longest side)
  const mainScale = Math.min(1, maxDim / Math.max(natW, natH));
  const mainW = Math.max(1, Math.round(natW * mainScale));
  const mainH = Math.max(1, Math.round(natH * mainScale));
  const mainCanvas = document.createElement("canvas");
  mainCanvas.width = mainW;
  mainCanvas.height = mainH;
  const mainCtx = mainCanvas.getContext("2d");
  let mainBlob: Blob = file;
  let mainMime = rawMime || "image/jpeg";
  let mainExt = inferFallbackExt(mainMime);

  if (mainCtx) {
    mainCtx.imageSmoothingEnabled = true;
    mainCtx.imageSmoothingQuality = "high";
    mainCtx.drawImage(img, 0, 0, mainW, mainH);
    const compressed = await canvasToBlob(mainCanvas, encodeMime, quality);
    // Use compressed blob whenever it's actually smaller OR when resizing was needed
    if (compressed && compressed.size > 0 && (compressed.size < originalBytes || mainScale < 1)) {
      mainBlob = compressed;
      mainMime = encodeMime;
      mainExt = encodeExt;
    }
  }

  // 2. Lightweight thumbnail (max 480px longest side) for instant feed scrolling & stories
  let thumbBlob: Blob | null = null;
  if (Math.max(natW, natH) > thumbMaxDim && mainBlob.size > 60 * 1024) {
    const thumbScale = Math.min(1, thumbMaxDim / Math.max(natW, natH));
    const thumbW = Math.max(1, Math.round(natW * thumbScale));
    const thumbH = Math.max(1, Math.round(natH * thumbScale));
    const thumbCanvas = document.createElement("canvas");
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext("2d");
    if (thumbCtx) {
      thumbCtx.imageSmoothingEnabled = true;
      thumbCtx.imageSmoothingQuality = "medium";
      thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
      const tBlob = await canvasToBlob(thumbCanvas, encodeMime, thumbQuality);
      if (tBlob && tBlob.size > 0 && tBlob.size < mainBlob.size * 0.85) {
        thumbBlob = tBlob;
      }
    }
  }

  return {
    mainBlob,
    mainMime,
    mainExt,
    thumbBlob,
    thumbMime: encodeMime,
    thumbExt: encodeExt,
    originalBytes,
    optimizedBytes: mainBlob.size || originalBytes,
    width: mainW,
    height: mainH,
  };
}

/**
 * Extracts a lightweight JPEG poster frame from an uploaded video so feed cards
 * render an instant preview image without preloading full video bytes.
 */
export async function generateVideoPoster(
  file: File | Blob,
  maxDim = 720
): Promise<VideoPosterResult | null> {
  if (typeof document === "undefined") return null;

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {}
      URL.revokeObjectURL(objectUrl);
    };

    const finish = (result: VideoPosterResult | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 5000);

    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    const captureFrame = async () => {
      const vw = video.videoWidth || 0;
      const vh = video.videoHeight || 0;
      if (vw <= 0 || vh <= 0) {
        finish(null);
        return;
      }
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const w = Math.max(1, Math.round(vw * scale));
      const h = Math.max(1, Math.round(vh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        finish(null);
        return;
      }
      ctx.drawImage(video, 0, 0, w, h);
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.72);
      if (blob && blob.size > 0) {
        finish({ posterBlob: blob, posterMime: "image/jpeg", posterExt: "jpg", width: w, height: h });
      } else {
        finish(null);
      }
    };

    video.onloadedmetadata = () => {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0.25 ? 0.15 : 0;
      try {
        video.currentTime = targetTime;
      } catch {
        void captureFrame();
      }
    };

    video.onseeked = () => {
      void captureFrame();
    };

    video.onerror = () => finish(null);
    video.src = objectUrl;
  });
}

/**
 * Ensures any uploaded File/Blob preserves a normalized filename matching its optimized extension.
 */
export function blobToNamedFile(blob: Blob, baseName: string, ext: string, mimeType: string): File {
  const safeBase = String(baseName || "media")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .slice(0, 40) || "media";
  return new File([blob], `${safeBase}.${ext}`, { type: mimeType });
}

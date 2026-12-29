#!/usr/bin/env node
/**
 * Batch convert catalog GIFs -> muted looping MP4 + WebM + lightweight WebP poster.
 * - Preserves ALL original files/URLs untouched.
 * - Removes corner/background watermarks (FitnessProgramer top-left, Docteur-Fitness bottom-right, BurnFit faint background).
 * - Writes content-hashed assets to public/assets/media/ex/ and manifest to src/data/convertedMediaManifest.json.
 *
 * Usage:
 *   node scripts/convert-exercise-media.mjs --sample
 *   node scripts/convert-exercise-media.mjs --full
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const OVERRIDES_PATH = path.join(ROOT, "src", "data", "custom_exercise_overrides.json");
const OUT_DIR = path.join(ROOT, "public", "assets", "media", "ex");
const MANIFEST_PATH = path.join(ROOT, "src", "data", "convertedMediaManifest.json");
const TMP_DIR = "/tmp/afh_gif_convert";

const isSample = process.argv.includes("--sample");
const concurrencyArg = process.argv.find((a) => a.startsWith("--concurrency="));
const CONCURRENCY = Math.max(1, Math.min(8, Number(concurrencyArg?.split("=")[1] || 4)));

function hashUrl(url) {
  return crypto.createHash("sha256").update(url).digest("hex").slice(0, 12);
}

function collectCatalogUrls() {
  const overrides = JSON.parse(fs.readFileSync(OVERRIDES_PATH, "utf8"));
  const urls = new Set();
  for (const v of Object.values(overrides)) {
    if (!v || typeof v !== "object") continue;
    for (const key of ["gifUrl", "maleGifUrl", "femaleGifUrl", "imageUrl", "thumbnailUrl", "customMediaUrl"]) {
      const val = typeof v[key] === "string" ? v[key].trim() : "";
      if (!val) continue;
      if (val.toLowerCase().includes(".gif") || val.includes("/api/media/file/") || val.includes("aspira-fitness.com/api/media/")) {
        urls.add(val);
      }
    }
  }
  return [...urls];
}

function pickSampleUrls(allUrls) {
  const pick = [];
  const want = [
    (u) => u.includes("fitnessprogramer.com") && u.toLowerCase().includes("cable"),
    (u) => u.includes("fitnessprogramer.com") && u.toLowerCase().includes("squat"),
    (u) => u.includes("www.docteur-fitness.com"),
    (u) => u.includes("burnfit.io"),
    (u) => u.includes("www.kovofitness.com"),
    (u) => u.includes("i.pinimg.com"),
  ];
  for (const fn of want) {
    const found = allUrls.find((u) => fn(u) && !pick.includes(u));
    if (found) pick.push(found);
  }
  return pick;
}

async function fetchGifBuffer(url) {
  // Handle local /assets or localhost:3000/api/media/file/... cleanly from disk if present
  const localMatch = url.match(/\/api\/media\/file\/([^/?#]+)/);
  if (localMatch) {
    const localPath = path.join(ROOT, "public", "assets", localMatch[1]);
    if (fs.existsSync(localPath)) {
      return fs.readFileSync(localPath);
    }
  }
  if (url.startsWith("/")) {
    const localPath = path.join(ROOT, "public", url.replace(/^\/+/, ""));
    if (fs.existsSync(localPath)) {
      return fs.readFileSync(localPath);
    }
  }

  let target = url;
  if (target.startsWith("http://")) target = "https://" + target.slice(7);

  const res = await fetch(target, {
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; AlexFitnessHubOptimizer/1.0)",
      "Accept": "image/gif,image/webp,image/*,*/*;q=0.8"
    }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

/**
 * Cleanly erase watermarks frame-by-frame without deleting valid moving figure pixels:
 * 1. Top-left FitnessProgramer logo: compute pixel-wise temporal stability + white-surrounded mask
 *    in top-left corner, only erasing static logo pixels (so moving arms/cables crossing near the corner survive).
 * 2. Bottom-right docteur-fitness.com text: clean static corner text over white.
 * 3. BurnFit faint grey watermark over white background: lift near-white neutral pixels (>= 236) to #FFFFFF.
 */
async function cleanGifFramesAndWriteRgba(gifBuf, url, rawPath) {
  const meta = await sharp(gifBuf, { animated: true }).metadata();
  const width = meta.width || 360;
  const pageHeight = meta.pageHeight || meta.height || 360;
  const pages = Math.max(1, meta.pages || 1);
  const delays = Array.isArray(meta.delay) && meta.delay.length === pages
    ? meta.delay
    : new Array(pages).fill(100);

  // Extract all frames stacked vertically, then split into per-frame buffers
  const rawStacked = await sharp(gifBuf, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const frameBytes = width * pageHeight * 4;
  const totalFrames = Math.min(pages, Math.floor(rawStacked.length / frameBytes));
  if (totalFrames < 1) {
    throw new Error("Could not decode animated frames");
  }

  const lowerUrl = url.toLowerCase();
  const isDocteur = lowerUrl.includes("docteur-fitness.com");
  const isBurnfit = lowerUrl.includes("burnfit.io");
  const isKovoOrClean = lowerUrl.includes("kovofitness.com") || lowerUrl.includes("fitliferegime.com") || lowerUrl.includes("alexfitnesshub.com");

  // Detect whether top-left corner has dark static pixels (FitnessProgramer logo on fitnessprogramer, pinimg, encrypted-tbn0)
  const tlMaxX = Math.min(width, Math.round(width * 0.33));
  const tlMaxY = Math.min(pageHeight, Math.round(pageHeight * 0.14));

  let staticMask = null;
  let hasTopLeftStaticLogo = false;
  if (!isKovoOrClean && !isBurnfit) {
    // 1. Mark any non-white pixel in top-left box in frame 0 (after flattening alpha) that stays mostly static across frames
    const candidate = new Uint8Array(tlMaxX * tlMaxY);
    const sampleFrames = [];
    for (let f = 0; f < totalFrames; f += Math.max(1, Math.floor(totalFrames / 6))) sampleFrames.push(f);
    let candidateCount = 0;

    for (let y = 0; y < tlMaxY; y++) {
      for (let x = 0; x < tlMaxX; x++) {
        const idx = (y * width + x) * 4;
        const a0 = rawStacked[idx + 3];
        if (a0 < 20) continue;
        const r0 = rawStacked[idx], g0 = rawStacked[idx + 1], b0 = rawStacked[idx + 2];
        if (r0 >= 238 && g0 >= 238 && b0 >= 238) continue;

        let maxDiff = 0;
        for (const f of sampleFrames) {
          const ik = f * frameBytes + idx;
          if (rawStacked[ik + 3] < 20) { maxDiff = 255; break; }
          const d = Math.abs(rawStacked[ik] - r0) + Math.abs(rawStacked[ik + 1] - g0) + Math.abs(rawStacked[ik + 2] - b0);
          if (d > maxDiff) maxDiff = d;
        }
        // GIF dithering between frames can shift dark logo pixels up to ~110 RGB sum
        if (maxDiff < 120) {
          candidate[y * tlMaxX + x] = 1;
          candidateCount++;
        }
      }
    }

    // 2. Keep only connected components that do NOT touch the bottom or right border of the corner box
    //    (so cables/arms entering the corner remain untouched while floating corner text/icons are 100% removed)
    if (candidateCount >= 20) {
      const visited = new Uint8Array(tlMaxX * tlMaxY);
      const finalMask = new Uint8Array(tlMaxX * tlMaxY);
      let removedPixels = 0;

      for (let y = 0; y < tlMaxY; y++) {
        for (let x = 0; x < tlMaxX; x++) {
          const pos = y * tlMaxX + x;
          if (!candidate[pos] || visited[pos]) continue;
          const queue = [pos];
          const comp = [];
          visited[pos] = 1;
          let touchesBorder = false;

          while (queue.length > 0) {
            const cur = queue.pop();
            comp.push(cur);
            const cy = Math.floor(cur / tlMaxX);
            const cx = cur % tlMaxX;
            if (cx >= tlMaxX - 2 || cy >= tlMaxY - 2) {
              touchesBorder = true;
            }
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const ny = cy + dy, nx = cx + dx;
                if (ny >= 0 && ny < tlMaxY && nx >= 0 && nx < tlMaxX) {
                  const npos = ny * tlMaxX + nx;
                  if (candidate[npos] && !visited[npos]) {
                    visited[npos] = 1;
                    queue.push(npos);
                  }
                }
              }
            }
          }

          if (!touchesBorder) {
            for (const p of comp) {
              finalMask[p] = 1;
              removedPixels++;
            }
          }
        }
      }
      if (removedPixels >= 20) {
        hasTopLeftStaticLogo = true;
        staticMask = finalMask;
      }
    }
  }

  // Build clean per-frame RGB/RGBA buffer for ffmpeg
  const outBuf = Buffer.from(rawStacked.subarray(0, totalFrames * frameBytes));

  for (let f = 0; f < totalFrames; f++) {
    const base = f * frameBytes;
    // Flatten transparent pixels onto pure white
    for (let p = 0; p < frameBytes; p += 4) {
      const i = base + p;
      const a = outBuf[i + 3];
      if (a < 255) {
        const alpha = a / 255;
        outBuf[i] = Math.round(outBuf[i] * alpha + 255 * (1 - alpha));
        outBuf[i + 1] = Math.round(outBuf[i + 1] * alpha + 255 * (1 - alpha));
        outBuf[i + 2] = Math.round(outBuf[i + 2] * alpha + 255 * (1 - alpha));
        outBuf[i + 3] = 255;
      }

      if (isBurnfit) {
        const r = outBuf[i], g = outBuf[i + 1], b = outBuf[i + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        // BurnFit watermark is faint pale blue-grey (~205..252,255) over pure white
        if (minC >= 202 && maxC >= 242 && (maxC - minC) <= 50) {
          outBuf[i] = 255;
          outBuf[i + 1] = 255;
          outBuf[i + 2] = 255;
        }
      }
    }

    // Erase static top-left watermark pixels cleanly (with 2px dilation)
    if (hasTopLeftStaticLogo && staticMask) {
      for (let y = 0; y < tlMaxY; y++) {
        for (let x = 0; x < tlMaxX; x++) {
          let hit = false;
          for (let dy = -2; dy <= 2 && !hit; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const ny = y + dy, nx = x + dx;
              if (ny >= 0 && ny < tlMaxY && nx >= 0 && nx < tlMaxX && staticMask[ny * tlMaxX + nx]) {
                hit = true;
                break;
              }
            }
          }
          if (hit) {
            const p = base + (y * width + x) * 4;
            outBuf[p] = 255;
            outBuf[p + 1] = 255;
            outBuf[p + 2] = 255;
          }
        }
      }
    }

    // Erase bottom-right docteur-fitness.com text watermark
    if (isDocteur) {
      const brStartX = Math.round(width * 0.45);
      const brStartY = Math.round(pageHeight * 0.88);
      for (let y = brStartY; y < pageHeight; y++) {
        for (let x = brStartX; x < width; x++) {
          const p = base + (y * width + x) * 4;
          outBuf[p] = 255;
          outBuf[p + 1] = 255;
          outBuf[p + 2] = 255;
        }
      }
    }
  }

  fs.writeFileSync(rawPath, outBuf);

  // Compute average FPS from GIF frame delays (clamped 6..24 fps)
  const avgDelayMs = delays.reduce((a, b) => a + (Number(b) > 0 ? Number(b) : 100), 0) / delays.length;
  const fps = Math.max(6, Math.min(24, Math.round(1000 / Math.max(40, avgDelayMs))));

  // Save crisp lightweight WebP still poster from clean frame 0 (even dimensions for video too)
  const frame0 = outBuf.subarray(0, frameBytes);
  const posterBuf = await sharp(frame0, { raw: { width, height: pageHeight, channels: 4 } })
    .resize({ width: Math.min(480, width), withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();

  return {
    width,
    height: pageHeight,
    fps,
    totalFrames,
    posterBuf,
    watermarkCleaned: hasTopLeftStaticLogo || isDocteur || isBurnfit
  };
}

async function convertOne(url) {
  const id = hashUrl(url);
  const mp4Name = `${id}.mp4`;
  const webmName = `${id}.webm`;
  const posterName = `${id}.webp`;
  const mp4Path = path.join(OUT_DIR, mp4Name);
  const webmPath = path.join(OUT_DIR, webmName);
  const posterPath = path.join(OUT_DIR, posterName);

  // Resume support if already converted
  if (!isSample && fs.existsSync(mp4Path) && fs.existsSync(webmPath) && fs.existsSync(posterPath)) {
    const meta = await sharp(posterPath).metadata();
    return {
      url,
      entry: {
        mp4: `/assets/media/ex/${mp4Name}`,
        webm: `/assets/media/ex/${webmName}`,
        poster: `/assets/media/ex/${posterName}`,
        w: meta.width || 360,
        h: meta.height || 360
      },
      gifBytes: 0,
      mp4Bytes: fs.statSync(mp4Path).size,
      webmBytes: fs.statSync(webmPath).size,
      posterBytes: fs.statSync(posterPath).size,
      cached: true
    };
  }

  const gifBuf = await fetchGifBuffer(url);
  const rawPath = path.join(TMP_DIR, `${id}.rgba`);

  try {
    const info = await cleanGifFramesAndWriteRgba(gifBuf, url, rawPath);
    fs.writeFileSync(posterPath, info.posterBuf);

    // Ensure even dimensions for H.264/VP9 yuv420p and cap max width to 480px
    const vfScale = "scale=min(480\\,iw):-2:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white";

    // 1) H.264 MP4 (universal iOS Safari + Android + Chrome + Capacitor WebView)
    await execFileAsync("ffmpeg", [
      "-y", "-v", "error",
      "-f", "rawvideo",
      "-pix_fmt", "rgba",
      "-s", `${info.width}x${info.height}`,
      "-r", String(info.fps),
      "-i", rawPath,
      "-vf", vfScale,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-profile:v", "main",
      "-level", "3.1",
      "-crf", "26",
      "-preset", "medium",
      "-movflags", "+faststart",
      "-an",
      mp4Path
    ]);

    // 2) VP9 WebM (even smaller on Chrome/Android/Web)
    await execFileAsync("ffmpeg", [
      "-y", "-v", "error",
      "-f", "rawvideo",
      "-pix_fmt", "rgba",
      "-s", `${info.width}x${info.height}`,
      "-r", String(info.fps),
      "-i", rawPath,
      "-vf", vfScale,
      "-c:v", "libvpx-vp9",
      "-pix_fmt", "yuv420p",
      "-b:v", "0",
      "-crf", "36",
      "-deadline", "good",
      "-cpu-used", "3",
      "-row-mt", "1",
      "-an",
      webmPath
    ]);

    return {
      url,
      entry: {
        mp4: `/assets/media/ex/${mp4Name}`,
        webm: `/assets/media/ex/${webmName}`,
        poster: `/assets/media/ex/${posterName}`,
        w: info.width,
        h: info.height,
        wm: info.watermarkCleaned ? 1 : undefined
      },
      gifBytes: gifBuf.length,
      mp4Bytes: fs.statSync(mp4Path).size,
      webmBytes: fs.statSync(webmPath).size,
      posterBytes: info.posterBuf.length,
      watermarkCleaned: info.watermarkCleaned,
      cached: false
    };
  } finally {
    if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
  }
}

async function runPool(items, limit, worker) {
  const results = [];
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      try {
        const res = await worker(items[i], i);
        results[i] = { ok: true, res };
      } catch (err) {
        results[i] = { ok: false, url: items[i], error: err?.message || String(err) };
      }
    }
  }
  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const allUrls = collectCatalogUrls();
  const targets = isSample ? pickSampleUrls(allUrls) : allUrls;
  console.log(`Mode: ${isSample ? "SAMPLE" : "FULL"} | Catalog GIF URLs: ${allUrls.length} | Processing: ${targets.length} | Concurrency: ${CONCURRENCY}`);

  let existing = {};
  if (fs.existsSync(MANIFEST_PATH)) {
    try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")); } catch {}
  }

  let doneCount = 0;
  const results = await runPool(targets, CONCURRENCY, async (url) => {
    const r = await convertOne(url);
    doneCount++;
    if (isSample || doneCount % 25 === 0 || doneCount === targets.length) {
      console.log(`[${doneCount}/${targets.length}] ${url.slice(0, 75)} -> GIF ${(r.gifBytes/1024).toFixed(1)}KB | MP4 ${(r.mp4Bytes/1024).toFixed(1)}KB | WebM ${(r.webmBytes/1024).toFixed(1)}KB | Poster ${(r.posterBytes/1024).toFixed(1)}KB | WM=${Boolean(r.watermarkCleaned)}`);
    }
    return r;
  });

  let okCount = 0, failCount = 0;
  let totalGif = 0, totalMp4 = 0, totalWebm = 0, totalPoster = 0;
  const failures = [];

  for (const r of results) {
    if (r?.ok) {
      okCount++;
      existing[r.res.url] = r.res.entry;
      totalGif += r.res.gifBytes;
      totalMp4 += r.res.mp4Bytes;
      totalWebm += r.res.webmBytes;
      totalPoster += r.res.posterBytes;
    } else {
      failCount++;
      failures.push({ url: r?.url, error: r?.error });
    }
  }

  if (!isSample) {
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(existing));
    console.log(`Wrote manifest to ${MANIFEST_PATH} (${Object.keys(existing).length} entries).`);
  }

  console.log({
    okCount,
    failCount,
    totalGifMB: (totalGif / 1048576).toFixed(2),
    totalMp4MB: (totalMp4 / 1048576).toFixed(2),
    totalWebmMB: (totalWebm / 1048576).toFixed(2),
    totalPosterMB: (totalPoster / 1048576).toFixed(2)
  });
  if (failures.length) {
    console.log("Sample failures:", failures.slice(0, 10));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

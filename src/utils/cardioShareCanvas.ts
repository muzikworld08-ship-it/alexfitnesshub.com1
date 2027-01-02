import { Share } from "@capacitor/share";
import { isCapacitorNative } from "../platform/apiClient";
import {
  CardioActivityRecord,
  GpsRoutePoint,
  ShareAspectRatio,
  ShareTemplateId
} from "../types/cardio";
import { formatDurationClock, formatPace, getActivityConfig } from "./cardioAnalytics";

interface CanvasDimensions {
  width: number;
  height: number;
}

const ASPECT_DIMENSIONS: Record<ShareAspectRatio, CanvasDimensions> = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 }
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawRouteVector(
  ctx: CanvasRenderingContext2D,
  points: Array<{ lat: number; lng: number }>,
  box: { x: number; y: number; w: number; h: number },
  strokeColor: string,
  glowColor: string,
  dotFill: string
) {
  if (!points || points.length < 2) {
    // Draw clean topographic emblem ring for indoor / manual activities
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const radius = Math.min(box.w, box.h) * 0.28;
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 6;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "bold 24px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "center";
    ctx.fillText("INDOOR / CALIBRATED SESSION", cx, cy + 8);
    ctx.restore();
    return;
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const latSpan = Math.max(0.0005, maxLat - minLat);
  const lngSpan = Math.max(0.0005, maxLng - minLng);
  const pad = 34;
  const availW = box.w - pad * 2;
  const availH = box.h - pad * 2;
  const scale = Math.min(availW / lngSpan, availH / latSpan);

  const mappedWidth = lngSpan * scale;
  const mappedHeight = latSpan * scale;
  const offsetX = box.x + (box.w - mappedWidth) / 2;
  const offsetY = box.y + (box.h - mappedHeight) / 2;

  const toCanvas = (pt: { lat: number; lng: number }) => ({
    x: offsetX + (pt.lng - minLng) * scale,
    y: offsetY + mappedHeight - (pt.lat - minLat) * scale
  });

  // Subtle coordinate grid behind route
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let gx = box.x + 40; gx < box.x + box.w; gx += 55) {
    ctx.beginPath();
    ctx.moveTo(gx, box.y + 12);
    ctx.lineTo(gx, box.y + box.h - 12);
    ctx.stroke();
  }
  for (let gy = box.y + 40; gy < box.y + box.h; gy += 55) {
    ctx.beginPath();
    ctx.moveTo(box.x + 12, gy);
    ctx.lineTo(box.x + box.w - 12, gy);
    ctx.stroke();
  }

  // Outer glow stroke
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 10;

  ctx.beginPath();
  points.forEach((pt, idx) => {
    const c = toCanvas(pt);
    if (idx === 0) ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  });
  ctx.stroke();

  // Crisp inner core
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#FFFFFF";
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Start & Finish beacons
  const start = toCanvas(points[0]);
  const end = toCanvas(points[points.length - 1]);

  ctx.fillStyle = "#10B981";
  ctx.beginPath();
  ctx.arc(start.x, start.y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = dotFill;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.restore();
}

export async function renderBrandedCardioShareImage(options: {
  activity: CardioActivityRecord;
  routePoints?: GpsRoutePoint[];
  aspectRatio: ShareAspectRatio;
  template: ShareTemplateId;
  athleteName?: string;
  motivationalLine?: string;
}): Promise<{ dataUrl: string; blob: Blob }> {
  const { activity, routePoints, aspectRatio, template } = options;
  const dims = ASPECT_DIMENSIONS[aspectRatio];
  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }

  const isMinimal = template === "editorial_minimal";
  const isCrimson = template === "crimson_telemetry";

  // Background fill
  const grad = ctx.createLinearGradient(0, 0, dims.width, dims.height);
  if (isMinimal) {
    grad.addColorStop(0, "#FFFFFF");
    grad.addColorStop(1, "#F3F4F6");
  } else if (isCrimson) {
    grad.addColorStop(0, "#140404");
    grad.addColorStop(0.55, "#0A0A0A");
    grad.addColorStop(1, "#210505");
  } else {
    grad.addColorStop(0, "#0A0A0A");
    grad.addColorStop(1, "#161618");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, dims.width, dims.height);

  // Subtle corner accent bar
  ctx.fillStyle = "#E10600";
  ctx.fillRect(0, 0, dims.width, 14);

  const primaryText = isMinimal ? "#0A0A0A" : "#FFFFFF";
  const mutedText = isMinimal ? "#52525B" : "#A1A1AA";
  const cardBg = isMinimal ? "#FFFFFF" : "rgba(255,255,255,0.045)";
  const cardBorder = isMinimal ? "#E4E4E7" : "rgba(255,255,255,0.12)";

  const cfg = getActivityConfig(activity.activityType);
  const athlete = options.athleteName || activity.userDisplayName || "ALEXFITNESSHUB Athlete";
  const dateLabel = new Date(activity.date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  const padX = aspectRatio === "16:9" ? 72 : 64;
  const padY = aspectRatio === "16:9" ? 64 : 74;

  // Brand Header
  ctx.save();
  // Emblem badge
  ctx.fillStyle = "#E10600";
  drawRoundedRect(ctx, padX, padY, 64, 64, 16);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 32px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AF", padX + 32, padY + 43);

  ctx.textAlign = "left";
  ctx.fillStyle = primaryText;
  ctx.font = "900 32px Inter, system-ui, sans-serif";
  ctx.fillText("ALEXFITNESSHUB", padX + 84, padY + 30);

  ctx.fillStyle = "#E10600";
  ctx.font = "700 20px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(`${cfg.label.toUpperCase()}  ·  ${dateLabel.toUpperCase()}`, padX + 84, padY + 58);

  // Athlete pill top-right
  ctx.textAlign = "right";
  ctx.fillStyle = mutedText;
  ctx.font = "700 22px Inter, system-ui, sans-serif";
  ctx.fillText(athlete.slice(0, 26), dims.width - padX, padY + 38);
  ctx.restore();

  const recordedDurationSec = Math.max(
    0,
    Number(activity.elapsedTimeSec) || 0,
    Number(activity.movingTimeSec) || 0
  );
  const formattedTimeSpent = formatDurationClock(recordedDurationSec);

  const points =
    routePoints && routePoints.length >= 2
      ? routePoints.map((p) => ({ lat: p.lat, lng: p.lng }))
      : activity.routePreview || [];

  if (aspectRatio === "16:9") {
    // Wide split: left stats, right map box
    const mapBox = {
      x: dims.width * 0.52,
      y: 190,
      w: dims.width * 0.42,
      h: dims.height - 320
    };
    ctx.save();
    ctx.fillStyle = isMinimal ? "#111113" : "#070709";
    ctx.strokeStyle = cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, 28);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawRouteVector(ctx, points, mapBox, "#E10600", "rgba(225,6,0,0.7)", "#E10600");

    // Title
    ctx.fillStyle = primaryText;
    ctx.font = "900 44px Inter, system-ui, sans-serif";
    ctx.fillText(activity.title.slice(0, 26), padX, 240);

    // Big Distance
    ctx.fillStyle = "#E10600";
    ctx.font = "900 132px Inter, system-ui, sans-serif";
    ctx.fillText(activity.distanceKm.toFixed(2), padX, 400);
    ctx.fillStyle = mutedText;
    ctx.font = "800 30px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(`KILOMETERS  ·  TIME SPENT ${formattedTimeSpent}`, padX, 446);

    // 4-metric grid bottom left
    const metrics = [
      { label: "TIME SPENT", value: formattedTimeSpent },
      { label: "AVG PACE", value: `${formatPace(activity.avgPaceSecPerKm)} /km` },
      { label: "AVG SPEED", value: `${activity.avgSpeedKmh.toFixed(1)} km/h` },
      { label: "CALORIES", value: `${activity.caloriesBurned} kcal` }
    ];
    metrics.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = padX + col * 390;
      const by = 520 + row * 170;
      ctx.save();
      ctx.fillStyle = cardBg;
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, bx, by, 360, 140, 22);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = mutedText;
      ctx.font = "700 20px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(m.label, bx + 26, by + 44);
      ctx.fillStyle = primaryText;
      ctx.font = "900 40px Inter, system-ui, sans-serif";
      ctx.fillText(m.value, bx + 26, by + 104);
      ctx.restore();
    });
  } else {
    // 9:16 or 1:1 stacked layout
    const isTall = aspectRatio === "9:16";
    const titleY = padY + 135;
    ctx.fillStyle = primaryText;
    ctx.font = isTall ? "900 52px Inter, system-ui, sans-serif" : "900 40px Inter, system-ui, sans-serif";
    ctx.fillText(activity.title.slice(0, 28), padX, titleY);

    // Route Map Box
    const mapBox = {
      x: padX,
      y: titleY + 34,
      w: dims.width - padX * 2,
      h: isTall ? 730 : 350
    };
    ctx.save();
    ctx.fillStyle = isMinimal ? "#111113" : "#070709";
    ctx.strokeStyle = cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, 30);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawRouteVector(ctx, points, mapBox, "#E10600", "rgba(225,6,0,0.75)", "#E10600");

    // Hero Distance Banner
    const heroY = mapBox.y + mapBox.h + (isTall ? 130 : 95);
    ctx.fillStyle = "#E10600";
    ctx.font = isTall ? "900 148px Inter, system-ui, sans-serif" : "900 104px Inter, system-ui, sans-serif";
    ctx.fillText(`${activity.distanceKm.toFixed(2)}`, padX, heroY);
    const distWidth = ctx.measureText(`${activity.distanceKm.toFixed(2)}`).width;
    ctx.fillStyle = mutedText;
    ctx.font = isTall ? "800 38px ui-monospace, SFMono-Regular, monospace" : "800 28px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("KM", padX + distWidth + 20, heroY - 12);

    // Prominent Time Spent callout on the right side of the hero banner
    ctx.save();
    ctx.textAlign = "right";
    ctx.fillStyle = mutedText;
    ctx.font = isTall ? "700 22px ui-monospace, SFMono-Regular, monospace" : "700 16px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("TIME SPENT", dims.width - padX, heroY - (isTall ? 72 : 52));
    ctx.fillStyle = primaryText;
    ctx.font = isTall ? "900 72px Inter, system-ui, sans-serif" : "900 52px Inter, system-ui, sans-serif";
    ctx.fillText(formattedTimeSpent, dims.width - padX, heroY - 4);
    ctx.restore();

    // 4 Stat Tiles
    const gridY = heroY + (isTall ? 56 : 36);
    const tileW = (dims.width - padX * 2 - 24) / 2;
    const tileH = isTall ? 156 : 114;
    const metrics = [
      { label: "TIME SPENT", value: formattedTimeSpent },
      { label: "AVG PACE", value: `${formatPace(activity.avgPaceSecPerKm)} /km` },
      { label: "AVG SPEED", value: `${activity.avgSpeedKmh.toFixed(1)} km/h` },
      {
        label: activity.elevationGainM > 0 ? "ELEVATION & KCAL" : "CALORIES BURNED",
        value:
          activity.elevationGainM > 0
            ? `+${activity.elevationGainM}m · ${activity.caloriesBurned}`
            : `${activity.caloriesBurned} kcal`
      }
    ];

    metrics.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = padX + col * (tileW + 24);
      const by = gridY + row * (tileH + 22);
      ctx.save();
      ctx.fillStyle = cardBg;
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, bx, by, tileW, tileH, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = mutedText;
      ctx.font = isTall ? "700 22px ui-monospace, SFMono-Regular, monospace" : "700 17px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(m.label, bx + 28, by + (isTall ? 48 : 38));
      ctx.fillStyle = primaryText;
      ctx.font = isTall ? "900 44px Inter, system-ui, sans-serif" : "900 34px Inter, system-ui, sans-serif";
      ctx.fillText(m.value, bx + 28, by + (isTall ? 112 : 84));
      ctx.restore();
    });
  }

  // Motivational Footer Strip
  const footerText =
    options.motivationalLine ||
    "DISCIPLINE TRACKED · BUILT AT ALEXFITNESSHUB";
  ctx.save();
  ctx.fillStyle = mutedText;
  ctx.font = "700 20px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.fillText(footerText.slice(0, 62), dims.width / 2, dims.height - 46);
  ctx.restore();

  const dataUrl = canvas.toDataURL("image/png", 0.95);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed exporting share image."))),
      "image/png",
      0.95
    );
  });

  return { dataUrl, blob };
}

export function buildCardioShareLink(activity: CardioActivityRecord): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://alexfitnesshub.com";
  if (activity.visibility !== "public") {
    return `${origin}/cardio`;
  }
  return `${origin}/cardio?activity=${encodeURIComponent(activity.id)}`;
}

export async function shareCardioActivityNativeOrWeb(options: {
  activity: CardioActivityRecord;
  imageBlob: Blob;
  dataUrl: string;
}): Promise<{ shared: boolean; method: "native" | "web" | "download" }> {
  const { activity, imageBlob } = options;
  const cfg = getActivityConfig(activity.activityType);
  const shareUrl = buildCardioShareLink(activity);
  const text = `${activity.title} · ${activity.distanceKm.toFixed(2)} km in ${formatDurationClock(
    activity.movingTimeSec
  )} (${formatPace(activity.avgPaceSecPerKm)}/km) on ALEXFITNESSHUB`;

  if (isCapacitorNative()) {
    try {
      await Share.share({
        title: `${cfg.label} on ALEXFITNESSHUB`,
        text,
        url: shareUrl,
        dialogTitle: "Share Your Cardio Achievement"
      });
      return { shared: true, method: "native" };
    } catch {
      // fall through
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([imageBlob], `alexfitnesshub_${activity.id}.png`, {
        type: "image/png"
      });
      const canShareFiles =
        typeof (navigator as any).canShare === "function" &&
        (navigator as any).canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          title: `${cfg.label} — ALEXFITNESSHUB`,
          text,
          files: [file]
        });
      } else {
        await navigator.share({
          title: `${cfg.label} — ALEXFITNESSHUB`,
          text,
          url: shareUrl
        });
      }
      return { shared: true, method: "web" };
    } catch {
      // cancelled or unsupported — trigger clean download
    }
  }

  // Fallback: direct PNG download
  const a = document.createElement("a");
  a.href = options.dataUrl;
  a.download = `alexfitnesshub_${activity.activityType}_${activity.distanceKm.toFixed(2)}km.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return { shared: true, method: "download" };
}

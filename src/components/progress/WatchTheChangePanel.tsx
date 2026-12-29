import React, { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Columns2, Share2, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  deleteProgressPhoto,
  listProgressPhotos,
  uploadProgressPhoto,
  type ProgressPhotoItem,
} from "../../services/progressMediaService";
import { EmptyStateCard, InlineToast, InlineValidationText, triggerRecordHaptic } from "../ui/InteractivePrimitives";
import { subscribeAuthUid } from "../../lib/firebase";
import { getLocalDateKey } from "../../utils/timezone";

interface WatchTheChangePanelProps {
  userId?: string;
}

export default function WatchTheChangePanel({ userId }: WatchTheChangePanelProps) {
  const [photos, setPhotos] = useState<ProgressPhotoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [beforeId, setBeforeId] = useState<string>("");
  const [afterId, setAfterId] = useState<string>("");
  const [mode, setMode] = useState<"side" | "slider">("side");
  const [sliderPct, setSliderPct] = useState(50);
  const [hideWeight, setHideWeight] = useState(false);
  const [weightInput, setWeightInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const unsubscribe = subscribeAuthUid((authUid) => {
      if (!active) return;
      if (!authUid || authUid !== userId) {
        setPhotos([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      listProgressPhotos(authUid)
        .then((list) => {
          if (!active) return;
          setPhotos(list);
          if (list.length > 0) {
            setBeforeId(list[0].id);
            setAfterId(list[list.length - 1].id);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const beforePhoto = useMemo(
    () => photos.find((p) => p.id === beforeId) || photos[0] || null,
    [photos, beforeId]
  );
  const afterPhoto = useMemo(
    () => photos.find((p) => p.id === afterId) || photos[photos.length - 1] || null,
    [photos, afterId]
  );

  const handleUpload = async (file: File) => {
    if (!userId) {
      setError("Sign in to save private transformation photos.");
      return;
    }
    setError(null);
    try {
      const today = getLocalDateKey(Date.now());
      const item = await uploadProgressPhoto(userId, file, today, weightInput, photos.length);
      const next = [...photos, item];
      setPhotos(next);
      if (!beforeId) setBeforeId(item.id);
      setAfterId(item.id);
      setWeightInput("");
      triggerRecordHaptic([16, 24, 16]);
      setToast("Transformation photo saved privately");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save photo.");
    }
  };

  const handleDelete = async (id: string) => {
    const prev = photos;
    const next = photos.filter((p) => p.id !== id);
    setPhotos(next);
    if (beforeId === id) setBeforeId(next[0]?.id || "");
    if (afterId === id) setAfterId(next[next.length - 1]?.id || "");
    try {
      await deleteProgressPhoto(id);
      setToast("Photo removed");
    } catch {
      setPhotos(prev);
      setError("Could not delete photo.");
    }
  };

  const handleShareCard = async () => {
    if (!beforePhoto || !afterPhoto) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#0A0A0A";
      ctx.fillRect(0, 0, 1080, 1080);

      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      const [imgA, imgB] = await Promise.all([
        loadImg(beforePhoto.dataUrl),
        loadImg(afterPhoto.dataUrl),
      ]);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 42px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("WATCH THE CHANGE", 540, 82);

      ctx.drawImage(imgA, 48, 120, 476, 760);
      ctx.drawImage(imgB, 556, 120, 476, 760);

      ctx.fillStyle = "rgba(0,0,0,0.65)";
      ctx.fillRect(48, 792, 476, 88);
      ctx.fillRect(556, 792, 476, 88);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(
        !hideWeight && beforePhoto.weightLabel ? beforePhoto.weightLabel : "BEFORE",
        286,
        832
      );
      ctx.fillText(
        !hideWeight && afterPhoto.weightLabel ? afterPhoto.weightLabel : "AFTER",
        794,
        832
      );

      ctx.font = "22px sans-serif";
      ctx.fillStyle = "#CCCCCC";
      ctx.fillText(beforePhoto.capturedDate, 286, 864);
      ctx.fillText(afterPhoto.capturedDate, 794, 864);

      ctx.fillStyle = "#168447";
      ctx.font = "bold 26px sans-serif";
      ctx.fillText("ALEXFITNESSHUB", 540, 995);

      const url = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = url;
      link.download = "alexfitnesshub-progress.png";
      link.click();
      triggerRecordHaptic(20);
      setToast("Share card downloaded");
    } catch {
      setError("Could not generate share card.");
    }
  };

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Watch the Change
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Private before &amp; after comparison. Up to 40 compressed photos.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode(mode === "side" ? "slider" : "side")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
          >
            {mode === "side" ? <SlidersHorizontal className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
            <span>{mode === "side" ? "Slider" : "Side-by-side"}</span>
          </button>
        </div>
      </div>

      {/* Add photo bar */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={weightInput}
          onChange={(e) => setWeightInput(e.target.value)}
          placeholder="Optional weight (e.g., 78 kg)"
          className="flex-1 min-w-[160px] h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUpload(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="h-10 px-3.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" /> Add Photo
        </button>
      </div>

      <InlineValidationText error={error} />

      {loading ? (
        <div className="h-56 rounded-2xl bg-[var(--surface-2)] animate-pulse" />
      ) : photos.length === 0 ? (
        <EmptyStateCard
          icon={Camera}
          title="No progress photos yet"
          description="Upload your first private check-in photo to track visual change over time."
          actionLabel="Upload First Photo"
          onAction={() => fileRef.current?.click()}
        />
      ) : (
        <div className="space-y-3">
          {beforePhoto && afterPhoto && mode === "side" && (
            <div className="grid grid-cols-2 gap-2">
              {[beforePhoto, afterPhoto].map((p, idx) => (
                <div key={`${p.id}_${idx}`} className="relative rounded-2xl overflow-hidden bg-black aspect-[3/4] border border-[var(--line)]">
                  <img src={p.dataUrl} alt={idx === 0 ? "Before" : "After"} className="w-full h-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2.5 text-center text-white">
                    {!hideWeight && p.weightLabel && (
                      <p className="text-sm font-black leading-tight">{p.weightLabel}</p>
                    )}
                    <p className="text-[11px] opacity-85">{p.capturedDate}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {beforePhoto && afterPhoto && mode === "slider" && (
            <div className="space-y-2">
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-[3/4] max-h-[380px] mx-auto border border-[var(--line)]">
                <img src={afterPhoto.dataUrl} alt="After" className="absolute inset-0 w-full h-full object-cover" />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${sliderPct}%` }}
                >
                  <img
                    src={beforePhoto.dataUrl}
                    alt="Before"
                    className="w-full h-full object-cover max-w-none"
                    style={{ width: `${sliderPct > 0 ? (100 / sliderPct) * 100 : 100}%` }}
                  />
                </div>
                <div
                  className="absolute inset-y-0 w-0.5 bg-white shadow"
                  style={{ left: `${sliderPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={sliderPct}
                onChange={(e) => setSliderPct(Number(e.target.value))}
                aria-label="Compare before and after slider"
                className="w-full accent-[var(--primary)]"
              />
            </div>
          )}

          {/* Hide Weight Toggle */}
          <div className="flex items-center justify-between py-1">
            <span className="text-xs font-semibold text-[var(--fg)]">Hide weight</span>
            <button
              type="button"
              role="switch"
              aria-checked={hideWeight}
              onClick={() => setHideWeight((v) => !v)}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                hideWeight ? "bg-[var(--primary)]" : "bg-[var(--line)]"
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  hideWeight ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Thumbnail Strip */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photos.map((p) => {
              const isBefore = p.id === beforePhoto?.id;
              const isAfter = p.id === afterPhoto?.id;
              return (
                <div key={p.id} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isBefore && !isAfter) setAfterId(p.id);
                      else if (isAfter && photos.length > 1) setBeforeId(p.id);
                    }}
                    className={`w-14 h-16 rounded-xl overflow-hidden border-2 cursor-pointer ${
                      isAfter
                        ? "border-[var(--primary)]"
                        : isBefore
                          ? "border-[#D4AF37]"
                          : "border-[var(--line)]"
                    }`}
                  >
                    <img src={p.dataUrl} alt={p.capturedDate} className="w-full h-full object-cover" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete photo"
                    onClick={() => void handleDelete(p.id)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--danger)] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleShareCard()}
            className="w-full h-11 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Share2 className="w-4 h-4" /> Share Comparison Card
          </button>
        </div>
      )}

      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </section>
  );
}

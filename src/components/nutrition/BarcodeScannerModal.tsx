import React, { useEffect, useRef, useState } from "react";
import { Barcode, Camera, Loader2, Plus } from "lucide-react";
import { DraggableBottomSheet, InlineValidationText, triggerRecordHaptic } from "../ui/InteractivePrimitives";
import { apiFetch } from "../../platform/apiClient";

interface ScannedFood {
  barcode: string;
  productName: string;
  brand: string;
  servingSize: string;
  imageUrl: string;
  basis: string;
  nutritionSource: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onLogFood?: (meal: {
    name: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => void;
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onLogFood,
}: BarcodeScannerModalProps) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScannedFood | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setError(null);
      setResult(null);
    }
    return () => stopCamera();
  }, [open]);

  const lookup = async (rawCode: string) => {
    const digits = rawCode.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 14) {
      setError("Enter a valid 8 to 14 digit barcode number.");
      return;
    }
    setError(null);
    setLoading(true);
    setResult(null);
    try {
      const res = await apiFetch(`/api/food/barcode/${encodeURIComponent(digits)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Product not found. Enter manually.");
        return;
      }
      setResult(data as ScannedFood);
      triggerRecordHaptic(18);
    } catch {
      setError("Unable to reach the barcode lookup service.");
    } finally {
      setLoading(false);
    }
  };

  const startCameraScan = async () => {
    setError(null);
    const BarcodeDetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => {
        detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
    }).BarcodeDetector;

    if (!BarcodeDetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setError("Live barcode camera is not supported on this browser. Type the barcode digits below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new BarcodeDetectorCtor({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"],
      });
      const interval = window.setInterval(async () => {
        if (!videoRef.current || !streamRef.current) {
          window.clearInterval(interval);
          return;
        }
        try {
          const hits = await detector.detect(videoRef.current);
          const raw = hits[0]?.rawValue;
          if (raw) {
            window.clearInterval(interval);
            stopCamera();
            setCode(raw);
            void lookup(raw);
          }
        } catch {
          // continue scanning
        }
      }, 450);
    } catch {
      setError("Camera access was blocked. You can still type the barcode digits below.");
    }
  };

  return (
    <DraggableBottomSheet open={open} onClose={onClose} title="Barcode Food Lookup">
      <div className="space-y-4">
        <p className="text-xs text-[var(--fg-muted)]">
          Scan a packaged food barcode or type the digits beneath it. Data comes from Open Food Facts labels when available.
        </p>

        {cameraActive ? (
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={stopCamera}
              className="absolute bottom-2 right-2 px-3 py-1.5 rounded-lg bg-black/80 text-white text-xs font-bold cursor-pointer"
            >
              Stop Camera
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void startCameraScan()}
            className="w-full h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" /> Scan with Camera
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(code);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Barcode className="w-4 h-4 text-[var(--fg-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="tel"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g., 5449000000996"
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 h-11 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lookup"}
          </button>
        </form>

        <InlineValidationText error={error} />

        {result && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4 space-y-3">
            <div className="flex items-start gap-3">
              {result.imageUrl && (
                <img
                  src={result.imageUrl}
                  alt={result.productName}
                  className="w-14 h-14 rounded-xl object-cover bg-white shrink-0"
                />
              )}
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-[var(--fg)]">{result.productName}</h4>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  {result.brand ? `${result.brand} · ` : ""}
                  {result.basis} · {result.nutritionSource}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
              <div className="rounded-lg bg-[var(--surface)] p-2">
                <p className="font-black text-[var(--fg)]">{result.calories ?? "—"}</p>
                <p className="text-[10px] text-[var(--fg-muted)]">kcal</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-2">
                <p className="font-black text-[var(--fg)]">{result.proteinG ?? "—"}g</p>
                <p className="text-[10px] text-[var(--fg-muted)]">Protein</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-2">
                <p className="font-black text-[var(--fg)]">{result.carbsG ?? "—"}g</p>
                <p className="text-[10px] text-[var(--fg-muted)]">Carbs</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-2">
                <p className="font-black text-[var(--fg)]">{result.fatG ?? "—"}g</p>
                <p className="text-[10px] text-[var(--fg-muted)]">Fat</p>
              </div>
            </div>
            {onLogFood && result.calories !== null && (
              <button
                type="button"
                onClick={() => {
                  onLogFood({
                    name: `${result.productName} (${result.basis})`,
                    calories: Math.round(result.calories || 0),
                    proteinG: result.proteinG || 0,
                    carbsG: result.carbsG || 0,
                    fatG: result.fatG || 0,
                  });
                  onClose();
                }}
                className="w-full h-10 rounded-xl bg-[var(--primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Log Food
              </button>
            )}
          </div>
        )}
      </div>
    </DraggableBottomSheet>
  );
}

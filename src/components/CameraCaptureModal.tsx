import React, { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, Upload, X, Check } from "lucide-react";

export interface CapturedPhotoResult {
  file: File;
  dataUrl: string;
  base64: string;
  mimeType: string;
}

export async function compressImageFile(
  file: File,
  maxDimension: number = 1440,
  quality: number = 0.86
): Promise<CapturedPhotoResult> {
  const mimeType = file.type && file.type.startsWith("image/") ? file.type : "image/jpeg";
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.readAsDataURL(file);
  });

  // Load into Image and compress when dimensions exceed maxDimension or size > 1.5MB
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Image decode failed."));
      i.src = rawDataUrl;
    });

    const needsResize = img.width > maxDimension || img.height > maxDimension || file.size > 1_500_000;
    if (!needsResize) {
      return {
        file,
        dataUrl: rawDataUrl,
        base64: rawDataUrl.split(",")[1] || "",
        mimeType
      };
    }

    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        file,
        dataUrl: rawDataUrl,
        base64: rawDataUrl.split(",")[1] || "",
        mimeType
      };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outMime = "image/jpeg";
    const compressedUrl = canvas.toDataURL(outMime, quality);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, outMime, quality));
    const outFile = blob
      ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: outMime })
      : file;

    return {
      file: outFile,
      dataUrl: compressedUrl,
      base64: compressedUrl.split(",")[1] || "",
      mimeType: outMime
    };
  } catch {
    return {
      file,
      dataUrl: rawDataUrl,
      base64: rawDataUrl.split(",")[1] || "",
      mimeType
    };
  }
}

interface CameraCaptureModalProps {
  isOpen: boolean;
  title?: string;
  defaultFacingMode?: "user" | "environment";
  onClose: () => void;
  onCapture: (result: CapturedPhotoResult) => void | Promise<void>;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  title = "Camera & Photo Upload",
  defaultFacingMode = "environment",
  onClose,
  onCapture
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"user" | "environment">(defaultFacingMode);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [previewResult, setPreviewResult] = useState<CapturedPhotoResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setPreviewResult(null);
      setCameraError(null);
      return;
    }

    if (previewResult) return;

    let cancelled = false;
    const startCamera = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Live browser camera preview is unavailable on this device. Use Snap with Device Camera or Upload from Gallery below.");
        return;
      }
      setIsStartingCamera(true);
      setCameraError(null);
      stopCameraStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 }
          },
          audio: false
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.name === "NotAllowedError"
              ? "Camera permission denied. Allow camera access or use Gallery Upload / Native Camera below."
              : "Could not start live camera feed. Use Gallery Upload or Device Camera below."
          );
        }
      } finally {
        if (!cancelled) setIsStartingCamera(false);
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [isOpen, facingMode, previewResult]);

  if (!isOpen) return null;

  const handleSnapFrame = async () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;

    const maxDim = 1440;
    const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
    const width = Math.max(1, Math.round(vid.videoWidth * scale));
    const height = Math.max(1, Math.round(vid.videoHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(vid, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) return;

    const file = new File([blob], `camera_${Date.now()}.jpg`, { type: "image/jpeg" });
    stopCameraStream();
    setPreviewResult({
      file,
      dataUrl,
      base64: dataUrl.split(",")[1] || "",
      mimeType: "image/jpeg"
    });
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 35_000_000) {
      setCameraError("Selected photo exceeds 35MB maximum limit.");
      return;
    }
    try {
      const processed = await compressImageFile(file);
      stopCameraStream();
      setCameraError(null);
      setPreviewResult(processed);
    } catch (err: any) {
      setCameraError(err?.message || "Failed preparing image.");
    }
  };

  const handleUsePhoto = async () => {
    if (!previewResult) return;
    setIsSubmitting(true);
    try {
      await onCapture(previewResult);
      stopCameraStream();
      onClose();
    } catch (err: any) {
      setCameraError(err?.message || "Failed saving photo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[140] bg-black/75 dark:bg-black/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-2xl text-[#171717] dark:text-white">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F]">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#E53935] shrink-0" />
            <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onClose();
            }}
            aria-label="Close camera modal"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 hover:border-[#E53935] text-[#555555] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture={facingMode === "user" ? "user" : "environment"}
            onChange={handleFileInput}
            className="hidden"
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInput}
            className="hidden"
          />

          <div className="relative w-full aspect-[4/3] rounded-2xl bg-black border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden flex items-center justify-center">
            {previewResult ? (
              <img src={previewResult.dataUrl} alt="Captured preview" className="w-full h-full object-contain" />
            ) : cameraError ? (
              <div className="p-5 text-center space-y-2">
                <Camera className="w-8 h-8 text-[#D4AF37] mx-auto" />
                <p className="text-xs text-neutral-300 leading-relaxed">{cameraError}</p>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {isStartingCamera && (
                  <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2">
                    <RefreshCw className="w-5 h-5 text-[#D4AF37] animate-spin" />
                    <span className="text-[11px] font-mono text-neutral-300 uppercase">Starting Camera...</span>
                  </div>
                )}
              </>
            )}
          </div>

          {previewResult ? (
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setPreviewResult(null)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#ECECEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 text-xs font-bold uppercase cursor-pointer"
              >
                Retake
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleUsePhoto}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{isSubmitting ? "Uploading..." : "Use Photo"}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {!cameraError && (
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFacingMode((prev) => (prev === "user" ? "environment" : "user"))}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 hover:border-[#D4AF37]/50 text-[#171717] dark:text-neutral-200 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" />
                    <span>Flip</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSnapFrame}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-[#E53935]/20"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Photo</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 hover:border-[#E53935]/50 text-[#171717] dark:text-neutral-200 text-[11px] font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#E53935]" />
                  <span>Device Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 hover:border-[#D4AF37]/50 text-[#171717] dark:text-neutral-200 text-[11px] font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" />
                  <span>Upload From Device</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CameraCaptureModal;

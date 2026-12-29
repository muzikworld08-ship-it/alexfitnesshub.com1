import {
  Camera,
  CameraErrorCode,
  EncodingType,
  MediaTypeSelection,
  type MediaResult
} from "@capacitor/camera";
import { isCapacitorNative } from "./apiClient";

export interface NativeCapturedImage {
  base64: string;
  dataUrl: string;
  mimeType: string;
  fileName: string;
  file: File;
}

function isCameraCancelError(err: any): boolean {
  const code = String(err?.code || "");
  const msg = String(err?.message || "").toLowerCase();
  return (
    code === CameraErrorCode.TakePhotoCancelled ||
    code === CameraErrorCode.ChooseMediaCancelled ||
    msg.includes("cancel") ||
    msg.includes("user cancelled")
  );
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read captured photo."));
    reader.readAsDataURL(blob);
  });
}

async function convertMediaResultToCapturedImage(
  media: MediaResult,
  prefix: string
): Promise<NativeCapturedImage | null> {
  const format = (media.metadata?.format || "jpeg").toLowerCase();
  const mimeType = format === "png" ? "image/png" : "image/jpeg";
  const ext = format === "png" ? "png" : "jpg";
  const fileName = `${prefix}_${Date.now()}.${ext}`;

  if (media.webPath) {
    const response = await fetch(media.webPath);
    const blob = await response.blob();
    const actualMime = blob.type || mimeType;
    const dataUrl = await blobToDataUrl(blob);
    const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
    const file = new File([blob], fileName, { type: actualMime });
    return { base64, dataUrl, mimeType: actualMime, fileName, file };
  }

  if (media.thumbnail) {
    const cleanBase64 = media.thumbnail.includes(",")
      ? media.thumbnail.split(",")[1]
      : media.thumbnail;
    const dataUrl = `data:${mimeType};base64,${cleanBase64}`;
    const byteString = atob(cleanBase64);
    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) {
      bytes[i] = byteString.charCodeAt(i);
    }
    const file = new File([bytes], fileName, { type: mimeType });
    return { base64: cleanBase64, dataUrl, mimeType, fileName, file };
  }

  return null;
}

/**
 * Captures a photo using the native iOS/Android camera or photo gallery via @capacitor/camera.
 * Returns null on Web (preserving standard HTML file input flows) or if user cancels.
 */
export async function captureNativePhoto(
  mode: "camera" | "gallery" = "camera",
  filePrefix: string = "afh_photo"
): Promise<NativeCapturedImage | null> {
  if (!isCapacitorNative()) return null;

  try {
    const permissionType = mode === "camera" ? "camera" : "photos";
    const status = await Camera.checkPermissions();
    const currentState = status[permissionType];
    if (currentState !== "granted" && currentState !== "limited") {
      const requested = await Camera.requestPermissions({ permissions: [permissionType] });
      const nextState = requested[permissionType];
      if (nextState !== "granted" && nextState !== "limited") {
        throw new Error(
          mode === "camera"
            ? "Camera permission is required. Please enable Camera access in device Settings."
            : "Photo Library permission is required. Please enable Photos access in device Settings."
        );
      }
    }

    if (mode === "camera") {
      const result = await Camera.takePhoto({
        quality: 88,
        targetWidth: 1400,
        targetHeight: 1400,
        correctOrientation: true,
        encodingType: EncodingType.JPEG,
        saveToGallery: false
      });
      return await convertMediaResultToCapturedImage(result, filePrefix);
    }

    const gallery = await Camera.chooseFromGallery({
      mediaType: MediaTypeSelection.Photo,
      allowMultipleSelection: false,
      quality: 88,
      targetWidth: 1400,
      targetHeight: 1400,
      correctOrientation: true
    });
    const first = gallery.results?.[0];
    if (!first) return null;
    return await convertMediaResultToCapturedImage(first, filePrefix);
  } catch (err: any) {
    if (isCameraCancelError(err)) {
      return null;
    }
    throw err;
  }
}

export interface NativeCapturedMedia {
  kind: "image" | "video";
  mimeType: string;
  fileName: string;
  file: File;
  previewUrl: string;
  durationSec?: number;
}

/**
 * Records a video using the native iOS/Android camera via @capacitor/camera.
 * Returns a persistent File object ready for upload (never raw device file:// paths).
 * Returns null on Web or if the user cancels.
 */
export async function captureNativeVideo(
  filePrefix: string = "afh_video"
): Promise<NativeCapturedMedia | null> {
  if (!isCapacitorNative()) return null;

  try {
    const status = await Camera.checkPermissions();
    if (status.camera !== "granted" && status.camera !== "limited") {
      const requested = await Camera.requestPermissions({ permissions: ["camera"] });
      if (requested.camera !== "granted" && requested.camera !== "limited") {
        throw new Error(
          "Camera permission is required to record workout videos. Enable Camera access in device Settings."
        );
      }
    }

    const result = await Camera.recordVideo({
      saveToGallery: false
    });
    if (!result?.webPath) return null;

    const response = await fetch(result.webPath);
    const blob = await response.blob();
    const mimeType = blob.type || "video/mp4";
    const ext = mimeType.includes("quicktime") ? "mov" : mimeType.includes("webm") ? "webm" : "mp4";
    const fileName = `${filePrefix}_${Date.now()}.${ext}`;
    const file = new File([blob], fileName, { type: mimeType });
    return {
      kind: "video",
      mimeType,
      fileName,
      file,
      previewUrl: URL.createObjectURL(blob),
      durationSec: typeof result.metadata?.duration === "number" ? Math.round(result.metadata.duration) : undefined
    };
  } catch (err: any) {
    if (isCameraCancelError(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * Opens native gallery picker supporting photos, videos, or both (and optional multi-selection).
 * Converts returned items into uploadable File objects so no temporary local paths reach Firestore.
 */
export async function chooseNativeMediaFromGallery(options?: {
  mediaType?: "photo" | "video" | "all";
  allowMultiple?: boolean;
  filePrefix?: string;
}): Promise<NativeCapturedMedia[]> {
  if (!isCapacitorNative()) return [];

  const mode = options?.mediaType || "all";
  const prefix = options?.filePrefix || "afh_media";
  const selection =
    mode === "photo"
      ? MediaTypeSelection.Photo
      : mode === "video"
        ? MediaTypeSelection.Video
        : MediaTypeSelection.All;

  try {
    const status = await Camera.checkPermissions();
    if (status.photos !== "granted" && status.photos !== "limited") {
      const requested = await Camera.requestPermissions({ permissions: ["photos"] });
      if (requested.photos !== "granted" && requested.photos !== "limited") {
        throw new Error(
          "Photo & Media Library permission is required. Enable Photos access in device Settings."
        );
      }
    }

    const gallery = await Camera.chooseFromGallery({
      mediaType: selection,
      allowMultipleSelection: Boolean(options?.allowMultiple),
      quality: 88,
      targetWidth: 1400,
      targetHeight: 1400,
      correctOrientation: true
    });

    const items = gallery.results || [];
    const output: NativeCapturedMedia[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item?.webPath) continue;
      const response = await fetch(item.webPath);
      const blob = await response.blob();
      const mimeType = blob.type || "image/jpeg";
      const isVideo = mimeType.startsWith("video/");
      const ext = isVideo
        ? mimeType.includes("quicktime")
          ? "mov"
          : mimeType.includes("webm")
            ? "webm"
            : "mp4"
        : mimeType.includes("png")
          ? "png"
          : "jpg";
      const fileName = `${prefix}_${Date.now()}_${i}.${ext}`;
      const file = new File([blob], fileName, { type: mimeType });
      output.push({
        kind: isVideo ? "video" : "image",
        mimeType,
        fileName,
        file,
        previewUrl: URL.createObjectURL(blob),
        durationSec: typeof item.metadata?.duration === "number" ? Math.round(item.metadata.duration) : undefined
      });
    }
    return output;
  } catch (err: any) {
    if (isCameraCancelError(err)) {
      return [];
    }
    throw err;
  }
}


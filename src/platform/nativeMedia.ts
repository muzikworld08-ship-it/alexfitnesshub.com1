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

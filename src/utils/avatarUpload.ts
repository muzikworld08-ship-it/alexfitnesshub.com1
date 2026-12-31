import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { ensureFirebaseStorage, isMockFirebase, logFirebaseError } from "../lib/firebase";
import { uploadMediaToCloud } from "./mediaStorageService";

export interface CompressedAvatarResult {
  file: File;
  dataUrl: string;
  byteLength: number;
  width: number;
  height: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the selected image."));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unable to read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Unable to read image file."));
    reader.readAsDataURL(file);
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas image encoding failed."));
      },
      "image/jpeg",
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to encode image."));
    };
    reader.onerror = () => reject(new Error("Failed to encode image."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Downscales a picked image on a canvas to <= maxDim px on its longest side
 * and encodes as JPEG <= maxBytes (40 KB default).
 */
export async function compressAvatarToJpeg(
  file: File,
  maxDim: number = 256,
  maxBytes: number = 40 * 1024
): Promise<CompressedAvatarResult> {
  const srcDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(srcDataUrl);

  const srcW = Math.max(1, img.naturalWidth || img.width || maxDim);
  const srcH = Math.max(1, img.naturalHeight || img.height || maxDim);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  let targetW = Math.max(1, Math.round(srcW * scale));
  let targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }
  ctx.fillStyle = "#111116";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let chosenBlob = await canvasToJpegBlob(canvas, 0.85);
  const qualities = [0.76, 0.66, 0.56, 0.46, 0.36];
  for (const q of qualities) {
    if (chosenBlob.size <= maxBytes) break;
    chosenBlob = await canvasToJpegBlob(canvas, q);
  }

  // Last-resort dimension step if still over maxBytes
  if (chosenBlob.size > maxBytes) {
    targetW = Math.max(96, Math.round(targetW * 0.75));
    targetH = Math.max(96, Math.round(targetH * 0.75));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    chosenBlob = await canvasToJpegBlob(canvas, 0.45);
  }

  const dataUrl = await blobToDataUrl(chosenBlob);
  const outFile = new File([chosenBlob], "avatar.jpg", { type: "image/jpeg" });

  return {
    file: outFile,
    dataUrl,
    byteLength: chosenBlob.size,
    width: targetW,
    height: targetH,
  };
}

/**
 * Compresses an avatar file to <= 256px JPEG <= 40 KB and uploads it to
 * `users/{uid}/profile/avatar_{ts}.jpg` in Firebase Storage, cleanly falling back
 * to the compact inline JPEG data URL if offline/blocked.
 */
export async function compressAndUploadAvatar(
  file: File,
  uid: string
): Promise<{ url: string; path?: string; compressed: CompressedAvatarResult }> {
  const compressed = await compressAvatarToJpeg(file, 256, 40 * 1024);
  const safeUid = String(uid || "athlete").replace(/[^a-zA-Z0-9_-]+/g, "_");

  const activeStorage = !isMockFirebase && safeUid ? await ensureFirebaseStorage() : null;
  if (activeStorage && safeUid) {
    const storagePathForLog = `users/${safeUid}/profile/avatar.jpg`;
    try {
      const { auth, waitForVerifiedFirebaseUid } = await import("../lib/firebase");
      const verifiedUid = await waitForVerifiedFirebaseUid(uid, 3000);
      if (!verifiedUid || !auth?.currentUser) {
        throw Object.assign(new Error("Sign in required before uploading profile photo."), { code: "storage/unauthenticated" });
      }
      await auth.currentUser.getIdToken(false).catch(() => {});
      const storagePath = `users/${verifiedUid}/profile/avatar_${Date.now()}.jpg`;
      const profileRef = ref(activeStorage, storagePath);
      const attemptUpload = () =>
        Promise.race([
          uploadBytes(profileRef, compressed.file, {
            contentType: "image/jpeg",
            cacheControl: "public,max-age=604800",
          }).then((snap) => getDownloadURL(snap.ref)),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error("Profile upload timeout")), 8000)
          ),
        ]);
      let url = "";
      try {
        url = await attemptUpload();
      } catch (firstErr: any) {
        const firstCode = String(firstErr?.code || "");
        if ((firstCode.includes("unauthorized") || firstCode.includes("unauthenticated")) && auth?.currentUser) {
          await auth.currentUser.getIdToken(true).catch(() => {});
          url = await attemptUpload();
        } else {
          throw firstErr;
        }
      }
      if (url && url.startsWith("http")) {
        return { url, path: storagePath, compressed };
      }
    } catch (err: any) {
      logFirebaseError("storage", "avatarUpload", storagePathForLog, err);
      // Fall through to secondary cloud helper or compact inline JPEG data URL
    }
  }

  try {
    const cloudUrl = await Promise.race([
      uploadMediaToCloud(compressed.file, `avatar_${safeUid || "athlete"}`, "image"),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("Avatar upload timeout")), 6000)
      ),
    ]);
    if (cloudUrl && cloudUrl.startsWith("http")) {
      return { url: cloudUrl, compressed };
    }
  } catch {
    // Non-blocking fallback to <=40KB JPEG dataUrl
  }
  return { url: compressed.dataUrl, compressed };
}

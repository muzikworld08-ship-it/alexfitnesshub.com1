import { collection, doc, getDocs, setDoc, deleteDoc } from "firebase/firestore";
import { db, storage, getFirebaseIdToken, logFirebaseError, safeFirestoreSetDocWithResult, safeFirestoreDeleteDoc } from "../lib/firebase";

export const MAX_PRODUCT_IMAGES = 6;
export const MAX_RAW_PRODUCT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const STORAGE_MAX_IMAGE_BYTES = 600 * 1024; // ~600 KB target
export const FALLBACK_MAX_IMAGE_BYTES = 150 * 1024; // <= 150 KB for Firestore subcollection
export const MAX_IMAGE_DIMENSION = 1600;

export type ProductImageUploadMode = "storage" | "firestore-fallback";
export type ProductCollectionName = "products" | "printable_pdf_products";

export interface UploadedProductImageResult {
  /** Display/saved URL (HTTPS Firebase Storage URL or firestore-img:// reference) */
  url: string;
  /** Preview URL usable directly in <img src> (HTTPS URL or data:image/... base64) */
  previewUrl: string;
  /** Storage path (products/{id}/{file} or pdf-products/{id}/{file}) or firestore-img:// ref */
  storagePath: string;
  mode: ProductImageUploadMode;
  sizeBytes: number;
}

// Global in-memory cache mapping firestore-img://... -> data:image/...
const fallbackDataUrlCache = new Map<string, string>();
const reverseDataUrlToRefCache = new Map<string, string>();

export function isFirestoreImageRef(val?: string | null): boolean {
  return typeof val === "string" && val.startsWith("firestore-img://");
}

export function getCachedFallbackImage(refOrUrl?: string | null): string {
  if (!refOrUrl) return "";
  if (fallbackDataUrlCache.has(refOrUrl)) {
    return fallbackDataUrlCache.get(refOrUrl)!;
  }
  return refOrUrl;
}

export function toPersistedImageRef(displayUrlOrRef: string): string {
  if (!displayUrlOrRef) return "";
  if (isFirestoreImageRef(displayUrlOrRef)) return displayUrlOrRef;
  return reverseDataUrlToRefCache.get(displayUrlOrRef) || displayUrlOrRef;
}

export function cacheFallbackMapping(refToken: string, dataUrl: string): void {
  if (!refToken || !dataUrl) return;
  fallbackDataUrlCache.set(refToken, dataUrl);
  reverseDataUrlToRefCache.set(dataUrl, refToken);
}

export function validateProductImageFile(file: File): string | null {
  if (!file) return "No file selected.";
  if (!file.type || !file.type.startsWith("image/")) {
    return `"${file.name}" is not a valid image file.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_RAW_PRODUCT_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `"${file.name}" is ${mb} MB. Maximum allowed image size is 10 MB.`;
  }
  return null;
}

function loadImageElementFromFile(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Unable to decode image "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read compressed image."));
    reader.readAsDataURL(blob);
  });
}

export async function compressImageForProduct(
  file: File,
  options: {
    maxSide?: number;
    maxBytes?: number;
    preferWebp?: boolean;
    initialQuality?: number;
  } = {}
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  const maxSide = options.maxSide ?? MAX_IMAGE_DIMENSION;
  const maxBytes = options.maxBytes ?? STORAGE_MAX_IMAGE_BYTES;
  const preferWebp = options.preferWebp ?? true;
  const initialQuality = options.initialQuality ?? 0.82;

  const { img, objectUrl } = await loadImageElementFromFile(file);
  try {
    const origW = img.naturalWidth || img.width || 1200;
    const origH = img.naturalHeight || img.height || 1200;
    const longest = Math.max(origW, origH);
    const scale = longest > maxSide ? maxSide / longest : 1;

    let width = Math.max(1, Math.round(origW * scale));
    let height = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        blob: file,
        mimeType: file.type || "image/jpeg",
        ext: "jpg",
      };
    }

    const renderAt = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };

    renderAt(width, height);

    let targetMime = preferWebp ? "image/webp" : "image/jpeg";
    let blob = await canvasToBlob(canvas, targetMime, initialQuality);

    // If browser doesn't support webp encoding, it returns png; switch to jpeg
    if (!blob || (preferWebp && blob.type !== "image/webp")) {
      targetMime = "image/jpeg";
      blob = await canvasToBlob(canvas, targetMime, initialQuality);
    }

    if (!blob) {
      throw new Error("Browser failed to compress image.");
    }

    // Iteratively reduce quality if still above maxBytes
    let q = initialQuality - 0.1;
    while (blob.size > maxBytes && q >= 0.42) {
      const nextBlob = await canvasToBlob(canvas, targetMime, q);
      if (nextBlob) blob = nextBlob;
      q -= 0.1;
    }

    // If still above maxBytes (e.g. 150KB fallback budget), step down resolution
    let scaleDown = 0.8;
    while (blob.size > maxBytes && Math.max(width, height) > 480) {
      width = Math.max(320, Math.round(width * scaleDown));
      height = Math.max(320, Math.round(height * scaleDown));
      renderAt(width, height);
      const nextBlob = await canvasToBlob(canvas, targetMime, 0.72);
      if (nextBlob) blob = nextBlob;
      if (blob.size > maxBytes) {
        const lowerQ = await canvasToBlob(canvas, targetMime, 0.52);
        if (lowerQ) blob = lowerQ;
      }
      scaleDown = 0.78;
    }

    const ext = targetMime === "image/webp" ? "webp" : "jpg";
    return { blob, mimeType: targetMime, ext };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function uploadBlobWithProgress(
  storagePath: string,
  blob: Blob,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  if (!storage) {
    throw new Error("Firebase Storage is not initialized.");
  }
  const { ref, uploadBytesResumable, getDownloadURL } = await import("firebase/storage");

  return new Promise((resolve, reject) => {
    let settled = false;
    let lastProgressAt = Date.now();
    const storageRef = ref(storage, storagePath);

    const task = uploadBytesResumable(storageRef, blob, {
      contentType: mimeType,
      cacheControl: "public,max-age=31536000",
    });

    // Fail fast if Storage bucket is unprovisioned / CORS hangs at 0%
    const stallTimer = setInterval(() => {
      if (settled) return;
      if (Date.now() - lastProgressAt > 10000) {
        settled = true;
        clearInterval(stallTimer);
        try {
          task.cancel();
        } catch {}
        reject(new Error("Firebase Storage upload timed out or bucket is unavailable."));
      }
    }, 2000);

    task.on(
      "state_changed",
      (snapshot) => {
        lastProgressAt = Date.now();
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(95, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 95));
          onProgress?.(pct);
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearInterval(stallTimer);
        logFirebaseError("storage", "uploadBytesResumable", storagePath, err);
        reject(err);
      },
      async () => {
        if (settled) return;
        settled = true;
        clearInterval(stallTimer);
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve(downloadUrl);
        } catch (err) {
          logFirebaseError("storage", "getDownloadURL", storagePath, err);
          reject(err);
        }
      }
    );
  });
}

export async function uploadProductImageFile(params: {
  file: File;
  folder: "products" | "pdf-products";
  firestoreCollection: ProductCollectionName;
  productId: string;
  slotIndex?: number;
  onProgress?: (pct: number) => void;
}): Promise<UploadedProductImageResult> {
  const { file, folder, firestoreCollection, productId, slotIndex = 0, onProgress } = params;

  const validationError = validateProductImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(8);

  // Compress for Storage (1600px, WebP/JPEG 0.82, <= 600KB)
  const compressed = await compressImageForProduct(file, {
    maxSide: MAX_IMAGE_DIMENSION,
    maxBytes: STORAGE_MAX_IMAGE_BYTES,
    preferWebp: true,
    initialQuality: 0.82,
  });

  onProgress?.(20);

  const uniqueRand = Math.random().toString(36).slice(2, 8);
  const safeBase = (file.name || "image")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .slice(0, 32) || "image";
  const storagePath = `${folder}/${productId}/${Date.now()}_${uniqueRand}_${safeBase}.${compressed.ext}`;

  // 1. Primary path: Firebase Storage
  try {
    await getFirebaseIdToken().catch(() => null);
    const downloadUrl = await uploadBlobWithProgress(
      storagePath,
      compressed.blob,
      compressed.mimeType,
      (p) => onProgress?.(20 + Math.round(p * 0.8))
    );
    return {
      url: downloadUrl,
      previewUrl: downloadUrl,
      storagePath,
      mode: "storage",
      sizeBytes: compressed.blob.size,
    };
  } catch (storageErr) {
    console.warn("[ProductImageUpload] Firebase Storage unavailable, falling back to <=150KB Firestore subcollection:", storageErr);
  }

  // 2. Fallback: Compress strictly <= 150 KB and store in Firestore images subcollection
  onProgress?.(55);
  const fallbackCompressed = await compressImageForProduct(file, {
    maxSide: 1080,
    maxBytes: FALLBACK_MAX_IMAGE_BYTES,
    preferWebp: false, // JPEG is universally small & fast for data URLs
    initialQuality: 0.76,
  });

  const dataUrl = await blobToDataUrl(fallbackCompressed.blob);
  const imageId = `img_${Date.now()}_${uniqueRand}`;
  const refToken = `firestore-img://${firestoreCollection}/${productId}/${imageId}`;

  if (db) {
    const docRef = doc(db, firestoreCollection, productId, "images", imageId);
    const writeRes = await safeFirestoreSetDocWithResult(
      docRef,
      {
        id: imageId,
        productId,
        index: slotIndex,
        dataUrl,
        mimeType: fallbackCompressed.mimeType,
        sizeBytes: fallbackCompressed.blob.size,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    if (!writeRes.ok) {
      throw new Error(writeRes.error || "Unable to upload product image to Storage or Firestore.");
    }
  } else {
    throw new Error("Firebase Storage and Firestore are unavailable.");
  }

  cacheFallbackMapping(refToken, dataUrl);
  onProgress?.(100);

  return {
    url: refToken,
    previewUrl: dataUrl,
    storagePath: refToken,
    mode: "firestore-fallback",
    sizeBytes: fallbackCompressed.blob.size,
  };
}

export async function deleteSingleProductMediaAsset(params: {
  storagePathOrRef?: string;
  firestoreCollection: ProductCollectionName;
  productId: string;
}): Promise<void> {
  const { storagePathOrRef, firestoreCollection, productId } = params;
  if (!storagePathOrRef) return;

  if (storagePathOrRef.startsWith("firestore-img://")) {
    const parts = storagePathOrRef.replace("firestore-img://", "").split("/");
    const imgId = parts[parts.length - 1];
    if (db && imgId) {
      await safeFirestoreDeleteDoc(doc(db, firestoreCollection, productId, "images", imgId)).catch(() => {});
    }
    fallbackDataUrlCache.delete(storagePathOrRef);
    return;
  }

  if (storage && !storagePathOrRef.startsWith("http") && !storagePathOrRef.startsWith("data:")) {
    try {
      const { deleteObject, ref } = await import("firebase/storage");
      await deleteObject(ref(storage, storagePathOrRef));
    } catch {}
  }
}

export async function deleteAllProductMediaAssets(params: {
  firestoreCollection: ProductCollectionName;
  productId: string;
  imagePaths?: string[];
}): Promise<void> {
  const { firestoreCollection, productId, imagePaths = [] } = params;

  // 1. Delete all Storage files listed in imagePaths
  if (storage && Array.isArray(imagePaths)) {
    const validPaths = imagePaths.filter(
      (p) => p && !p.startsWith("firestore-img://") && !p.startsWith("http") && !p.startsWith("data:")
    );
    if (validPaths.length > 0) {
      try {
        const { deleteObject, ref } = await import("firebase/storage");
        for (const p of validPaths) {
          try {
            await deleteObject(ref(storage, p));
          } catch {}
        }
      } catch {}
    }
  }

  // 2. Delete all docs in the product's `images` subcollection
  if (db && productId) {
    try {
      const subSnap = await getDocs(collection(db, firestoreCollection, productId, "images"));
      if (!subSnap.empty) {
        await Promise.all(
          subSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {}))
        );
      }
    } catch {}
  }
}

function normalizeImageCollection(rawImages?: string[], fallbackPrimary?: string): string[] {
  const list: string[] = [];
  if (Array.isArray(rawImages)) {
    for (const img of rawImages) {
      if (typeof img === "string" && img.trim() && !list.includes(img.trim())) {
        list.push(img.trim());
      }
    }
  }
  if (fallbackPrimary && fallbackPrimary.trim() && !list.includes(fallbackPrimary.trim())) {
    list.unshift(fallbackPrimary.trim());
  }
  return list.slice(0, MAX_PRODUCT_IMAGES);
}

/**
 * Resolves any `firestore-img://` fallback references stored in `images[]` / `coverImage` / `frontImage`
 * into displayable data URLs while keeping in-memory cache warm.
 */
export async function hydrateProductRecordImages<
  T extends { id: string; images?: string[]; frontImage?: string; backImage?: string; coverImage?: string }
>(collectionName: ProductCollectionName, item: T): Promise<T> {
  if (!item || !item.id || !db) return item;

  const primary = item.frontImage || item.coverImage || "";
  const allRefs = normalizeImageCollection(item.images, primary);
  if (item.backImage && !allRefs.includes(item.backImage)) {
    allRefs.push(item.backImage);
  }

  const needsSubcollectionFetch = allRefs.some(
    (u) => isFirestoreImageRef(u) && !fallbackDataUrlCache.has(u)
  );

  if (needsSubcollectionFetch) {
    try {
      const snap = await getDocs(collection(db, collectionName, item.id, "images"));
      snap.docs.forEach((d) => {
        const data = d.data() as { id?: string; dataUrl?: string };
        if (data?.dataUrl) {
          const refKey = `firestore-img://${collectionName}/${item.id}/${d.id}`;
          cacheFallbackMapping(refKey, data.dataUrl);
        }
      });
    } catch {}
  }

  const resolveUrl = (u?: string) => {
    if (!u) return "";
    return getCachedFallbackImage(u);
  };

  const hydratedImages = (item.images || [])
    .slice(0, MAX_PRODUCT_IMAGES)
    .map(resolveUrl)
    .filter(Boolean);

  return {
    ...item,
    ...(item.frontImage !== undefined ? { frontImage: resolveUrl(item.frontImage) } : {}),
    ...(item.backImage !== undefined ? { backImage: resolveUrl(item.backImage) } : {}),
    ...(item.coverImage !== undefined ? { coverImage: resolveUrl(item.coverImage) } : {}),
    ...(Array.isArray(item.images) ? { images: hydratedImages } : {}),
  };
}

export async function hydrateProductListImages<
  T extends { id: string; images?: string[]; frontImage?: string; backImage?: string; coverImage?: string }
>(collectionName: ProductCollectionName, items: T[]): Promise<T[]> {
  return Promise.all(items.map((item) => hydrateProductRecordImages(collectionName, item)));
}

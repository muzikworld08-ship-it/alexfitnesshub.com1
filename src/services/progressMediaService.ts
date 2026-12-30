import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  db,
  ensureFirebaseStorage,
  fetchWithFirebaseAuth,
  handleFirestoreError,
  OperationType,
  waitForVerifiedFirebaseUid,
} from "../lib/firebase";
import { removeOfflineMediaUrl } from "./offlineMediaCache";

export interface ProgressPhotoItem {
  id: string;
  userId: string;
  dataUrl: string;
  downloadUrl?: string;
  storagePath?: string;
  capturedDate: string;
  weightLabel?: string;
  note?: string;
}

const COLLECTION = "progress_photos";
const MAX_PHOTOS_PER_USER = 40;
const MAX_BYTES = 180 * 1024;

export async function compressProgressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        while (dataUrl.length * 0.75 > MAX_BYTES && quality > 0.32) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL("image/jpeg", quality);
        }
        if (dataUrl.length * 0.75 > MAX_BYTES) {
          canvas.width = Math.round(width * 0.7);
          canvas.height = Math.round(height * 0.7);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL("image/jpeg", 0.62);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function listProgressPhotos(userId: string): Promise<ProgressPhotoItem[]> {
  if (!userId) return [];
  const verifiedUid = await waitForVerifiedFirebaseUid(userId);
  if (!verifiedUid) return [];
  try {
    const q = query(
      collection(db, COLLECTION),
      where("userId", "==", verifiedUid),
      orderBy("capturedDate", "asc"),
      limit(MAX_PHOTOS_PER_USER)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<ProgressPhotoItem, "id">),
      id: d.id,
      userId: verifiedUid,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COLLECTION}?userId=${verifiedUid}`);
    return [];
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(",");
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const bstr = atob(parts[1] || "");
  const u8arr = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
  return new Blob([u8arr], { type: mime });
}

export async function uploadProgressPhoto(
  userId: string,
  file: File,
  capturedDate: string,
  weightLabel?: string,
  existingCount = 0
): Promise<ProgressPhotoItem> {
  const verifiedUid = await waitForVerifiedFirebaseUid(userId);
  if (!verifiedUid) {
    throw new Error("Please sign in to upload private transformation photos.");
  }
  if (existingCount >= MAX_PHOTOS_PER_USER) {
    throw new Error(`Maximum of ${MAX_PHOTOS_PER_USER} transformation photos reached. Remove an old photo first.`);
  }
  const compressedDataUrl = await compressProgressPhoto(file);
  const blob = dataUrlToBlob(compressedDataUrl);
  const fileName = `progress_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const primaryPath = `progress_photos/${verifiedUid}/${fileName}`;

  let downloadUrl = "";
  let storagePath = primaryPath;

  const activeStorage = await ensureFirebaseStorage();
  if (activeStorage) {
    try {
      const storageRef = ref(activeStorage, primaryPath);
      await uploadBytes(storageRef, blob, {
        contentType: "image/jpeg",
        cacheControl: "public,max-age=31536000",
      });
      downloadUrl = await getDownloadURL(storageRef);
    } catch (clientErr: any) {
      console.warn("[ProgressMedia] Direct Storage upload failed, retrying via server:", clientErr?.message || clientErr);
    }
  }

  if (!downloadUrl) {
    const res = await fetchWithFirebaseAuth("/api/media/upload", {
      method: "POST",
      body: JSON.stringify({
        fileData: compressedDataUrl,
        filename: fileName,
        mimeType: "image/jpeg",
        folder: "progress_photos",
        requirePersistent: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (
      !res.ok ||
      !data?.success ||
      data?.storage !== "firebase" ||
      typeof data?.url !== "string" ||
      !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(data.url)
    ) {
      throw new Error(data?.error || "Failed to upload transformation photo to Firebase Storage.");
    }
    downloadUrl = data.url;
    storagePath = String(data.storagePath || data.path || primaryPath);
  }

  const payload = {
    userId: verifiedUid,
    downloadUrl,
    dataUrl: downloadUrl,
    storagePath,
    capturedDate,
    ...(weightLabel ? { weightLabel: weightLabel.trim().slice(0, 32) } : {}),
    createdAt: serverTimestamp(),
  };

  let docRef;
  try {
    docRef = await addDoc(collection(db, COLLECTION), payload);
  } catch (dbErr) {
    // DB write failed — clean up orphan uploaded file
    try {
      if (activeStorage && storagePath) {
        await deleteObject(ref(activeStorage, storagePath));
      }
    } catch {}
    throw dbErr;
  }

  return {
    id: docRef.id,
    userId: verifiedUid,
    dataUrl: downloadUrl,
    downloadUrl,
    storagePath,
    capturedDate,
    weightLabel: weightLabel?.trim().slice(0, 32),
  };
}

export async function deleteProgressPhoto(photoId: string): Promise<void> {
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) {
    throw new Error("Please sign in to manage your transformation photos.");
  }
  const docRef = doc(db, COLLECTION, photoId);
  let storagePath = "";
  let mediaUrl = "";
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      storagePath = String(data?.storagePath || "");
      mediaUrl = String(data?.downloadUrl || data?.dataUrl || "");
    }
  } catch {}

  // Delete Firestore record first
  await deleteDoc(docRef);

  // Then delete Firebase Storage file and clear offline cache
  if (mediaUrl && /^https?:\/\//i.test(mediaUrl)) {
    await removeOfflineMediaUrl(mediaUrl).catch(() => {});
  }
  if (storagePath) {
    try {
      const activeStorage = await ensureFirebaseStorage();
      if (activeStorage) {
        await deleteObject(ref(activeStorage, storagePath));
      }
    } catch (err: any) {
      const code = String(err?.code || "").toLowerCase();
      if (!code.includes("object-not-found")) {
        await fetchWithFirebaseAuth("/api/media/object", {
          method: "DELETE",
          body: JSON.stringify({ storagePath }),
        }).catch(() => {});
      }
    }
  }
}

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import {
  db,
  handleFirestoreError,
  OperationType,
  waitForVerifiedFirebaseUid,
} from "../lib/firebase";

export interface ProgressPhotoItem {
  id: string;
  userId: string;
  dataUrl: string;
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
  const dataUrl = await compressProgressPhoto(file);
  const payload = {
    userId: verifiedUid,
    dataUrl,
    capturedDate,
    ...(weightLabel ? { weightLabel: weightLabel.trim().slice(0, 32) } : {}),
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, COLLECTION), payload);
  return {
    id: ref.id,
    userId: verifiedUid,
    dataUrl,
    capturedDate,
    weightLabel: weightLabel?.trim().slice(0, 32),
  };
}

export async function deleteProgressPhoto(photoId: string): Promise<void> {
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) {
    throw new Error("Please sign in to manage your transformation photos.");
  }
  await deleteDoc(doc(db, COLLECTION, photoId));
}

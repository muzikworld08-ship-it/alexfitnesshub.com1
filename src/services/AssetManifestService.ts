import { db, isMockFirebase, isFirestoreQuotaExhausted, safeFirestoreSetDoc } from "../lib/firebase";
import { collection, getDocs, doc, getDoc } from "firebase/firestore";
import { isCustomExerciseId } from "../utils/exerciseHydration";

interface AssetSignature {
  id: string;
  signature: string; // Hash or timestamp string representing asset state
  mediaUrl: string;
  mediaType: "image" | "video";
  sha256?: string;
  updatedAt: number;
}

const MANIFEST_CACHE_KEY = "fit_asset_manifest_signatures";
const HASH_CACHE_KEY = "fit_asset_sha256_index";

export class AssetManifestService {
  private static localManifest: Record<string, AssetSignature> = {};
  private static hashIndex: Record<string, string> = {};

  static {
    try {
      const stored = localStorage.getItem(MANIFEST_CACHE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) || {};
        // Strip non-custom_ex_ entries so imported exercise signatures never linger locally
        const pruned: Record<string, AssetSignature> = {};
        for (const [k, v] of Object.entries<any>(parsed)) {
          const assetId = String(v?.id || k || "").trim();
          if (isCustomExerciseId(assetId)) {
            pruned[k] = v;
            if (v?.sha256 && v?.mediaUrl) {
              this.hashIndex[String(v.sha256)] = v.mediaUrl;
            }
          }
        }
        this.localManifest = pruned;
        if (Object.keys(pruned).length !== Object.keys(parsed).length) {
          localStorage.setItem(MANIFEST_CACHE_KEY, JSON.stringify(pruned));
        }
      }
      const storedHashes = localStorage.getItem(HASH_CACHE_KEY);
      if (storedHashes) {
        const parsedHashes = JSON.parse(storedHashes) || {};
        this.hashIndex = { ...parsedHashes, ...this.hashIndex };
      }
    } catch {
      this.localManifest = {};
      this.hashIndex = {};
    }
  }

  /**
   * Computes SHA-256 hex digest of a Blob/File/ArrayBuffer so duplicate GIF files are never uploaded twice.
   */
  public static async computeBlobSha256(blob: Blob): Promise<string> {
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof blob.arrayBuffer === "function") {
        const buf = await blob.arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      }
    } catch (err) {
      console.warn("[AssetManifestService] SHA-256 computation unavailable:", err);
    }
    return "";
  }

  public static findExistingUrlByHash(sha256?: string): string {
    if (!sha256) return "";
    return this.hashIndex[sha256] || "";
  }

  public static recordHashMapping(sha256: string, mediaUrl: string): void {
    if (!sha256 || !mediaUrl) return;
    this.hashIndex[sha256] = mediaUrl;
    try {
      localStorage.setItem(HASH_CACHE_KEY, JSON.stringify(this.hashIndex));
    } catch {}
  }

  /**
   * Generates a deterministic signature string for an asset URL & type
   */
  public static generateSignature(url: string, type: string = "image"): string {
    if (!url) return "empty";
    let hash = 0;
    const str = `${url}_${type}`;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash |= 0;
    }
    return `sig_${Math.abs(hash).toString(36)}_${str.length}`;
  }

  /**
   * Saves local manifest back to localStorage
   */
  private static saveManifest(): void {
    try {
      localStorage.setItem(MANIFEST_CACHE_KEY, JSON.stringify(this.localManifest));
    } catch (e) {
      console.warn("[AssetManifestService] Failed to cache asset manifest locally:", e);
    }
  }

  /**
   * Verifies an asset's signature against Firestore (custom_ex_* only).
   */
  public static async verifyAssetSignature(
    assetId: string,
    currentUrl?: string
  ): Promise<{ isUpToDate: boolean; freshUrl?: string; freshType?: "image" | "video" }> {
    if (!isCustomExerciseId(assetId)) {
      return { isUpToDate: true, freshUrl: currentUrl };
    }

    const cached = this.localManifest[assetId];
    const currentSignature = currentUrl ? this.generateSignature(currentUrl) : cached?.signature;

    if (isMockFirebase) {
      return { isUpToDate: true, freshUrl: currentUrl };
    }

    try {
      const docRef = doc(db, "exercises", assetId);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.customMediaUrl) {
          const remoteSignature = this.generateSignature(data.customMediaUrl, data.customMediaType || "image");

          if (!cached || cached.signature !== remoteSignature || currentSignature !== remoteSignature) {
            const newSig: AssetSignature = {
              id: assetId,
              signature: remoteSignature,
              mediaUrl: data.customMediaUrl,
              mediaType: data.customMediaType || "image",
              sha256: data.sha256 || cached?.sha256,
              updatedAt: Date.now(),
            };
            this.localManifest[assetId] = newSig;
            if (newSig.sha256) this.recordHashMapping(newSig.sha256, data.customMediaUrl);
            this.saveManifest();

            return {
              isUpToDate: false,
              freshUrl: data.customMediaUrl,
              freshType: data.customMediaType || "image",
            };
          }
        }
      }
    } catch (e) {
      console.warn(`[AssetManifestService] Could not verify signature for asset '${assetId}':`, e);
    }

    return { isUpToDate: true, freshUrl: currentUrl };
  }

  /**
   * Syncs custom_ex_* asset signatures from Firestore collections to keep local manifest pristine.
   */
  public static async syncAllManifestsWithFirestore(): Promise<Record<string, AssetSignature>> {
    if (isMockFirebase) return this.localManifest;

    try {
      let updatedCount = 0;

      // 1. Fetch from 'assets_manifest' collection (custom_ex_* only)
      try {
        const manifestColRef = collection(db, "assets_manifest");
        const manifestSnap = await getDocs(manifestColRef);
        manifestSnap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const assetId = String(data.assetId || docSnap.id || "").trim();
          if (!isCustomExerciseId(assetId)) return;
          const mediaUrl = data.mediaUrl || data.url;
          if (mediaUrl) {
            if (data.sha256) this.recordHashMapping(String(data.sha256), mediaUrl);
            const sig = data.signature || this.generateSignature(mediaUrl, data.mediaType || "image");
            if (!this.localManifest[assetId] || this.localManifest[assetId].signature !== sig) {
              this.localManifest[assetId] = {
                id: assetId,
                signature: sig,
                mediaUrl,
                mediaType: data.mediaType || "image",
                sha256: data.sha256,
                updatedAt: Date.now(),
              };
              updatedCount++;
            }
          }
        });
      } catch (manifestErr) {
        console.warn("[AssetManifestService] assets_manifest fetch notice:", manifestErr);
      }

      // 2. Fetch from 'exercises' collection (custom_ex_* only)
      try {
        const colRef = collection(db, "exercises");
        const snap = await getDocs(colRef);
        snap.docs.forEach((docSnap) => {
          if (!isCustomExerciseId(docSnap.id)) return;
          const data = docSnap.data();
          if (data.customMediaUrl) {
            const sig = this.generateSignature(data.customMediaUrl, data.customMediaType || "image");
            if (!this.localManifest[docSnap.id] || this.localManifest[docSnap.id].signature !== sig) {
              this.localManifest[docSnap.id] = {
                id: docSnap.id,
                signature: sig,
                mediaUrl: data.customMediaUrl,
                mediaType: data.customMediaType || "image",
                updatedAt: Date.now(),
              };
              updatedCount++;
            }
          }
        });
      } catch (exErr) {
        console.warn("[AssetManifestService] exercises fetch notice:", exErr);
      }

      // 3. Fetch from 'exercise_media' collection (custom_ex_* only)
      try {
        const mediaColRef = collection(db, "exercise_media");
        const mediaSnap = await getDocs(mediaColRef);
        mediaSnap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const assetId = String(data.exerciseId || docSnap.id || "").trim();
          if (!isCustomExerciseId(assetId)) return;
          const mediaUrl = data.customMediaUrl || data.originalUrlOrBase64;
          if (mediaUrl) {
            const sig = this.generateSignature(mediaUrl, data.customMediaType || "image");
            if (!this.localManifest[assetId] || this.localManifest[assetId].signature !== sig) {
              this.localManifest[assetId] = {
                id: assetId,
                signature: sig,
                mediaUrl,
                mediaType: data.customMediaType || "image",
                updatedAt: Date.now(),
              };
              updatedCount++;
            }
          }
        });
      } catch (mediaErr) {
        console.warn("[AssetManifestService] exercise_media fetch notice:", mediaErr);
      }

      if (updatedCount > 0) {
        this.saveManifest();
      }
    } catch (e) {
      console.warn("[AssetManifestService] Batch manifest sync notice:", e);
    }

    return this.localManifest;
  }

  /**
   * Registers a newly uploaded asset signature locally and in Firestore 'assets_manifest' collection
   */
  public static recordUploadedAssetSignature(
    assetId: string,
    mediaUrl: string,
    mediaType: "image" | "video" = "image",
    sha256?: string
  ): string {
    const signature = this.generateSignature(mediaUrl, mediaType);
    this.localManifest[assetId] = {
      id: assetId,
      signature,
      mediaUrl,
      mediaType,
      sha256,
      updatedAt: Date.now(),
    };
    if (sha256) this.recordHashMapping(sha256, mediaUrl);
    this.saveManifest();

    if (!isMockFirebase && db && !isFirestoreQuotaExhausted() && isCustomExerciseId(assetId)) {
      try {
        const manifestRef = doc(db, "assets_manifest", assetId);
        safeFirestoreSetDoc(
          manifestRef,
          {
            id: assetId,
            assetId,
            mediaUrl,
            mediaType,
            signature,
            ...(sha256 ? { sha256 } : {}),
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        ).catch((err) => {
          console.warn("[AssetManifestService] Async write to assets_manifest failed:", err);
        });
      } catch (e) {
        console.warn("[AssetManifestService] Could not trigger Firestore assets_manifest sync:", e);
      }
    }

    return signature;
  }

  /**
   * Clears the signature cache for a specific asset or all non-custom / all assets
   */
  public static clearManifestCache(assetId?: string): void {
    if (assetId) {
      delete this.localManifest[assetId];
    } else {
      this.localManifest = {};
    }
    this.saveManifest();
  }

  public static pruneNonCustomEntries(): number {
    let removed = 0;
    for (const k of Object.keys(this.localManifest)) {
      const id = String(this.localManifest[k]?.id || k || "").trim();
      if (!isCustomExerciseId(id)) {
        delete this.localManifest[k];
        removed++;
      }
    }
    if (removed > 0) this.saveManifest();
    return removed;
  }
}

export default AssetManifestService;

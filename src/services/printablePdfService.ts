import { PrintablePdfProduct, PrintablePdfOrder } from "../types/printablePdf";
import { db, safeFirestoreSetDoc, safeFirestoreDeleteDoc, getFirebaseIdToken, cleanFirestoreData } from "../lib/firebase";
import { doc, collection, getDocs, getDoc, arrayUnion } from "firebase/firestore";
import {
  MAX_PRODUCT_IMAGES,
  deleteAllProductMediaAssets,
  hydrateProductListImages,
  hydrateProductRecordImages,
  toPersistedImageRef,
} from "../utils/productImageUpload";

export interface InitializeOrderParams {
  productId: string;
  customerEmail: string;
  customerName?: string;
  photoBase64?: string;
  photoFilename?: string;
}

export interface InitializeOrderResponse {
  success: boolean;
  orderId: string;
  reference: string;
  authorization_url?: string;
  downloadToken?: string;
  simulated?: boolean;
  error?: string;
}

export interface VerifyOrderResponse {
  success: boolean;
  order?: PrintablePdfOrder;
  downloadToken?: string;
  message?: string;
  error?: string;
}

const DELETED_PDF_STORAGE_KEY = "afh_deleted_pdf_product_ids";
const STORE_DELETED_KEY = "afh_permanently_deleted_product_ids";

export const DEFAULT_CLIENT_DELETED_PDF_IDS = [
  "afh-guide-stamina-nutrition",
  "afh-journal-fitness-progress",
  "afh-journal-weight-loss",
  "afh-planner-gym-energy",
  "afh-tracker-workout-pro"
];

export function getClientDeletedPdfIds(): Set<string> {
  const merged = new Set<string>(DEFAULT_CLIENT_DELETED_PDF_IDS);
  try {
    const raw = localStorage.getItem(DELETED_PDF_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach((id: string) => merged.add(id));
    }
  } catch {}
  try {
    const rawStore = localStorage.getItem(STORE_DELETED_KEY);
    if (rawStore) {
      const arr = JSON.parse(rawStore);
      if (Array.isArray(arr)) arr.forEach((id: string) => merged.add(id));
    }
  } catch {}
  return merged;
}

export function recordClientDeletedPdfId(id: string) {
  try {
    const set = getClientDeletedPdfIds();
    set.add(id);
    const arr = Array.from(set);
    localStorage.setItem(DELETED_PDF_STORAGE_KEY, JSON.stringify(arr));
    localStorage.setItem(STORE_DELETED_KEY, JSON.stringify(arr));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("fit-pdf-catalog-changed"));
      window.dispatchEvent(new CustomEvent("fit-store-products-changed"));
    }
  } catch {}
}

class PrintablePdfService {
  private async getAuthHeaders(): Promise<HeadersInit> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    try {
      const token = await getFirebaseIdToken();
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
    } catch (e) {}
    return headers;
  }

  private async getFirestoreDeletedPdfIds(): Promise<Set<string>> {
    const deleted = getClientDeletedPdfIds();
    if (!db) return deleted;
    try {
      const [delSettingSnap, delCollectionSnap] = await Promise.all([
        getDoc(doc(db, "app_settings", "deleted_pdf_products")).catch(() => null),
        getDocs(collection(db, "deleted_products")).catch(() => null),
      ]);
      if (delSettingSnap && delSettingSnap.exists()) {
        const ids = delSettingSnap.data()?.ids;
        if (Array.isArray(ids)) ids.forEach((id: string) => id && deleted.add(id));
      }
      if (delCollectionSnap && !delCollectionSnap.empty) {
        delCollectionSnap.docs.forEach((d) => deleted.add(d.id));
      }
    } catch {}
    return deleted;
  }

  async getProducts(): Promise<PrintablePdfProduct[]> {
    // Primary Single Source of Truth: Cloud Firestore
    if (db) {
      try {
        const [snap, deletedIds] = await Promise.all([
          getDocs(collection(db, "printable_pdf_products")),
          this.getFirestoreDeletedPdfIds(),
        ]);
        const list: PrintablePdfProduct[] = [];
        snap.docs.forEach((docSnap) => {
          const p = docSnap.data() as PrintablePdfProduct & { isDeleted?: boolean };
          const id = p?.id || docSnap.id;
          if (id && !deletedIds.has(id) && !p?.isDeleted && p?.isActive !== false) {
            list.push({ ...p, id });
          }
        });
        if (list.length > 0) {
          return await hydrateProductListImages("printable_pdf_products", list);
        }
      } catch (fbErr) {
        console.warn("[PrintablePdfService] Firestore getProducts error, falling back to API:", fbErr);
      }
    }

    try {
      const res = await fetch("/api/printable-pdfs");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.deletedIds)) {
          data.deletedIds.forEach((id: string) => {
            if (id) recordClientDeletedPdfId(id);
          });
        }
        const deletedIds = getClientDeletedPdfIds();
        const active = (data.products || []).filter((p: PrintablePdfProduct) => !deletedIds.has(p.id) && !(p as any).isDeleted);
        return await hydrateProductListImages("printable_pdf_products", active);
      }
    } catch (err) {
      console.warn("[PrintablePdfService] getProducts API fallback error:", err);
    }

    return [];
  }

  async getProductById(id: string): Promise<PrintablePdfProduct | null> {
    if (db && id) {
      try {
        const docSnap = await getDoc(doc(db, "printable_pdf_products", id));
        if (docSnap.exists()) {
          const prod = { ...docSnap.data(), id: docSnap.id } as PrintablePdfProduct;
          return await hydrateProductRecordImages("printable_pdf_products", prod);
        }
      } catch (fbErr) {
        console.warn("[PrintablePdfService] Firestore getProductById error:", fbErr);
      }
    }

    try {
      const res = await fetch(`/api/printable-pdfs/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.product) {
          return await hydrateProductRecordImages("printable_pdf_products", data.product);
        }
      }
    } catch (err) {
      console.warn("[PrintablePdfService] getProductById network error:", err);
    }

    return null;
  }

  async initializeOrder(params: InitializeOrderParams): Promise<InitializeOrderResponse> {
    const res = await fetch("/api/printable-pdfs/order/initialize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Failed to initialize order.");
    }
    return data;
  }

  async verifyOrder(reference: string, orderId?: string): Promise<VerifyOrderResponse> {
    const res = await fetch("/api/printable-pdfs/order/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference, orderId })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Payment verification failed.");
    }
    return data;
  }

  async getOrderStatus(orderId: string): Promise<PrintablePdfOrder | null> {
    try {
      const res = await fetch(`/api/printable-pdfs/order/status/${encodeURIComponent(orderId)}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data.order || null;
    } catch (err) {
      console.warn("[PrintablePdfService] getOrderStatus error:", err);
      return null;
    }
  }

  async getMyOrders(email: string): Promise<PrintablePdfOrder[]> {
    try {
      if (!email) return [];
      const res = await fetch(`/api/printable-pdfs/my-orders?email=${encodeURIComponent(email)}`, {
        headers: await this.getAuthHeaders()
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.orders || [];
    } catch (err) {
      console.warn("[PrintablePdfService] getMyOrders error:", err);
      return [];
    }
  }

  getDownloadUrl(token: string): string {
    return `/api/printable-pdfs/download/${encodeURIComponent(token)}`;
  }

  // --- Admin API Methods ---

  async getAdminProducts(): Promise<PrintablePdfProduct[]> {
    if (db) {
      try {
        const [snap, deletedIds] = await Promise.all([
          getDocs(collection(db, "printable_pdf_products")),
          this.getFirestoreDeletedPdfIds(),
        ]);
        const list: PrintablePdfProduct[] = [];
        snap.docs.forEach((docSnap) => {
          const p = docSnap.data() as PrintablePdfProduct & { isDeleted?: boolean };
          const id = p?.id || docSnap.id;
          if (id && !deletedIds.has(id) && !p?.isDeleted) {
            list.push({ ...p, id });
          }
        });
        return await hydrateProductListImages("printable_pdf_products", list);
      } catch (fbErr) {
        console.warn("[PrintablePdfService] getAdminProducts Firestore notice:", fbErr);
      }
    }

    try {
      const res = await fetch("/api/admin/printable-pdfs", {
        headers: await this.getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        const deletedIds = getClientDeletedPdfIds();
        const prods = (data.products || []).filter((p: PrintablePdfProduct) => !deletedIds.has(p.id));
        return await hydrateProductListImages("printable_pdf_products", prods);
      }
    } catch (apiErr) {
      console.warn("[PrintablePdfService] getAdminProducts API notice:", apiErr);
    }

    return [];
  }

  async saveProduct(product: Partial<PrintablePdfProduct> & { isEdit?: boolean }): Promise<PrintablePdfProduct> {
    const isEdit = product.isEdit !== undefined ? product.isEdit : Boolean(product.id);
    const productId = product.id || `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const rawImages = (Array.isArray(product.images) ? product.images : (product.coverImage ? [product.coverImage] : []))
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);
    const persistedImages = rawImages.map(toPersistedImageRef);
    const persistedPaths = (Array.isArray(product.imagePaths) ? product.imagePaths : persistedImages)
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);

    const now = new Date().toISOString();
    const persistedDoc: PrintablePdfProduct = cleanFirestoreData({
      title: (product.title || "").trim(),
      shortDescription: product.shortDescription || "",
      fullDescription: product.fullDescription || "",
      benefits: Array.isArray(product.benefits) ? product.benefits : [],
      priceNGN: Number(product.priceNGN || 0),
      originalPriceNGN: product.originalPriceNGN ? Number(product.originalPriceNGN) : undefined,
      coverImage: persistedImages[0] || toPersistedImageRef(product.coverImage || "") || "",
      images: persistedImages,
      imagePaths: persistedPaths,
      previewPages: persistedImages,
      pageCount: Number(product.pageCount) || 50,
      category: (product.category as any) || "Journal",
      requiresPersonalization: Boolean(product.requiresPersonalization),
      personalizationConfig: product.requiresPersonalization ? product.personalizationConfig : undefined,
      masterPdfFilename: product.masterPdfFilename || undefined,
      isActive: product.isActive !== false,
      salesCount: product.salesCount || 0,
      id: productId,
      createdAt: product.createdAt || now,
      updatedAt: now,
    });

    // Primary Single Source of Truth: Write directly to Cloud Firestore
    if (db) {
      const ok = await safeFirestoreSetDoc(doc(db, "printable_pdf_products", productId), persistedDoc, { merge: true });
      if (!ok) {
        throw new Error("Failed to save PDF product to Firestore.");
      }
    }

    // Best-effort sync to server memory/Firestore routes
    try {
      const url = isEdit ? `/api/admin/printable-pdfs/${encodeURIComponent(productId)}` : "/api/admin/printable-pdfs";
      const method = isEdit ? "PUT" : "POST";
      await fetch(url, {
        method,
        headers: await this.getAuthHeaders(),
        body: JSON.stringify(persistedDoc)
      });
    } catch {}

    return await hydrateProductRecordImages("printable_pdf_products", persistedDoc);
  }

  async deleteProduct(id: string, imagePaths?: string[]): Promise<boolean> {
    recordClientDeletedPdfId(id);

    // 1. Delete all Storage files in imagePaths[] & images subcollection docs
    let pathsToDelete = Array.isArray(imagePaths) ? [...imagePaths] : [];
    if (db && pathsToDelete.length === 0) {
      try {
        const snap = await getDoc(doc(db, "printable_pdf_products", id));
        if (snap.exists()) {
          const data = snap.data() as PrintablePdfProduct;
          pathsToDelete = data.imagePaths || data.images || [];
        }
      } catch {}
    }

    await deleteAllProductMediaAssets({
      firestoreCollection: "printable_pdf_products",
      productId: id,
      imagePaths: pathsToDelete,
    }).catch(() => {});

    // 2. Delete Firestore doc + record tombstone so seeds never return
    if (db) {
      try {
        await safeFirestoreDeleteDoc(doc(db, "printable_pdf_products", id));
        await safeFirestoreSetDoc(doc(db, "deleted_products", id), {
          id,
          collection: "printable_pdf_products",
          deletedAt: new Date().toISOString(),
        }, { merge: true });
        await safeFirestoreSetDoc(doc(db, "app_settings", "deleted_pdf_products"), {
          ids: arrayUnion(id),
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (fbErr) {
        console.warn("[PDF Service] Firestore delete notice:", fbErr);
      }
    }

    // 3. Notify backend endpoint (non-blocking if Firestore succeeded)
    try {
      await fetch(`/api/admin/printable-pdfs/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: await this.getAuthHeaders()
      });
    } catch {}
    return true;
  }

  async uploadAsset(fileData: string, filename: string, mimeType: string, assetType: "cover" | "master_pdf"): Promise<{ url: string; filename: string }> {
    const res = await fetch("/api/admin/printable-pdfs/upload-asset", {
      method: "POST",
      headers: await this.getAuthHeaders(),
      body: JSON.stringify({ fileData, filename, mimeType, assetType })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Failed to upload asset.");
    }

    // Direct browser Firestore backup for dual-layer redundancy across Render container restarts
    if (db && data.filename) {
      try {
        const safeDocId = data.filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
        const match = fileData.match(/^data:([^;]+);base64,(.+)$/);
        const rawBase64 = match ? match[2] : fileData;
        const CHUNK_SIZE = 450000;
        const totalChunks = Math.ceil(rawBase64.length / CHUNK_SIZE) || 1;

        const metaDoc: any = {
          filename: data.filename,
          safeDocId,
          mimeType,
          totalChunks,
          chunkSize: CHUNK_SIZE,
          isChunked: true,
          uploadedAt: new Date().toISOString()
        };
        if (rawBase64.length < 300000) {
          metaDoc.base64 = rawBase64;
        }

        await safeFirestoreSetDoc(doc(db, "printable_pdf_files", safeDocId), metaDoc, { merge: true });

        for (let i = 0; i < totalChunks; i++) {
          const chunkStr = rawBase64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          await safeFirestoreSetDoc(doc(db, "printable_pdf_files", safeDocId, "chunks", String(i)), {
            fileDocId: safeDocId,
            chunkIndex: i,
            totalChunks,
            data: chunkStr,
            updatedAt: new Date().toISOString()
          }, { merge: true });

          await safeFirestoreSetDoc(doc(db, "printable_pdf_chunks", `${safeDocId}_chunk_${i}`), {
            fileDocId: safeDocId,
            chunkIndex: i,
            totalChunks,
            data: chunkStr,
            updatedAt: new Date().toISOString()
          }, { merge: true });
        }
      } catch (clientErr) {
        console.warn("[PDF Service] Client-side Firestore mirror notice:", clientErr);
      }
    }

    return { url: data.url, filename: data.filename };
  }

  async getAdminOrders(): Promise<PrintablePdfOrder[]> {
    const res = await fetch("/api/admin/printable-pdfs/orders", {
      headers: await this.getAuthHeaders()
    });
    if (!res.ok) throw new Error("Failed to fetch orders");
    const data = await res.json();
    return data.orders || [];
  }

  async regenerateOrderPdf(orderId: string): Promise<boolean> {
    const res = await fetch(`/api/admin/printable-pdfs/orders/${encodeURIComponent(orderId)}/regenerate`, {
      method: "POST",
      headers: await this.getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Failed to regenerate PDF.");
    }
    return true;
  }
}

export const printablePdfService = new PrintablePdfService();

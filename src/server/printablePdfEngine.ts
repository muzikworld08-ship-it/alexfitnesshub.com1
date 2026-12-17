import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { PrintablePdfProduct, PrintablePdfOrder } from "../types/printablePdf";

const DATA_DIR = path.join(process.cwd(), "data");
const MASTERS_DIR = path.join(DATA_DIR, "pdf_masters");
const PHOTOS_DIR = path.join(DATA_DIR, "pdf_photos");
const GENERATED_DIR = path.join(DATA_DIR, "pdf_generated");
const CATALOG_FILE = path.join(DATA_DIR, "pdf_catalog.json");
const ORDERS_FILE = path.join(DATA_DIR, "pdf_orders.json");
const DELETED_PDF_FILE = path.join(DATA_DIR, "pdf_deleted_ids.json");

let engineDb: any = null;
export function setEngineDb(dbInstance: any) {
  if (dbInstance) {
    engineDb = dbInstance;
  }
}

try {
  const apiKey = (firebaseConfig as any).apiKey || (process.env.FIREBASE_API_KEY || "").trim();
  if (!apiKey) {
    console.error("[PDF Engine] Missing FIREBASE_API_KEY env var and firebase-applet-config.json apiKey.");
  }
  const activeConfig = {
    ...firebaseConfig,
    apiKey
  };
  const fbApp = getApps().length > 0 ? getApp() : initializeApp(activeConfig);
  engineDb = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
} catch (e) {
  console.warn("[PDF Engine] Firebase Firestore init notice:", e);
}

let cachedPdfCatalog: PrintablePdfProduct[] | null = null;
const cachedDeletedPdfIds = new Set<string>();

export function getDeletedPdfIds(): Set<string> {
  ensurePdfDirectories();
  const set = new Set<string>(DEFAULT_DELETED_PDF_IDS);
  cachedDeletedPdfIds.forEach((id) => set.add(id));
  if (fs.existsSync(DELETED_PDF_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(DELETED_PDF_FILE, "utf-8"));
      if (Array.isArray(data)) {
        data.forEach((id: string) => set.add(id));
      }
    } catch (e) {
      console.warn("[PDF Deleted IDs] Error reading deleted IDs:", e);
    }
  }
  return set;
}

export async function fetchDeletedPdfIdsFromFirestore(): Promise<Set<string>> {
  const set = getDeletedPdfIds();
  if (!engineDb) return set;
  try {
    const delSnap = await getDoc(doc(engineDb, "app_settings", "deleted_pdf_products"));
    if (delSnap.exists()) {
      const dData = delSnap.data();
      if (Array.isArray(dData?.ids)) {
        dData.ids.forEach((id: string) => {
          if (id) {
            cachedDeletedPdfIds.add(id);
            set.add(id);
          }
        });
      }
    }
    const tombSnap = await getDocs(collection(engineDb, "deleted_products")).catch(() => null);
    if (tombSnap && !tombSnap.empty) {
      tombSnap.docs.forEach((d) => {
        if (d.id) {
          cachedDeletedPdfIds.add(d.id);
          set.add(d.id);
        }
      });
    }
  } catch (e) {
    console.warn("[PDF Deleted IDs] Firestore sync notice:", e);
  }
  return set;
}

export function recordDeletedPdfId(id: string) {
  ensurePdfDirectories();
  cachedDeletedPdfIds.add(id);
  const set = getDeletedPdfIds();
  set.add(id);
  if (cachedPdfCatalog) {
    cachedPdfCatalog = cachedPdfCatalog.filter((p) => p.id !== id);
  }

  // Permanently sync deleted PDF ID to Cloud Firestore (single source of truth)
  if (engineDb) {
    try {
      setDoc(doc(engineDb, "app_settings", "deleted_pdf_products"), {
        ids: Array.from(set),
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(() => {});
      setDoc(doc(engineDb, "deleted_products", id), {
        id,
        type: "printable_pdf",
        deletedAt: new Date().toISOString()
      }, { merge: true }).catch(() => {});
    } catch {}
  }
}

export function ensurePdfDirectories() {
  [DATA_DIR, MASTERS_DIR, PHOTOS_DIR, GENERATED_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

export const DEFAULT_DELETED_PDF_IDS = [
  "afh-guide-stamina-nutrition",
  "afh-journal-fitness-progress",
  "afh-journal-weight-loss",
  "afh-planner-gym-energy",
  "afh-tracker-workout-pro"
];

// No default seed products - only admin uploaded products are shown on the platform
export const INITIAL_PDF_PRODUCTS: PrintablePdfProduct[] = [];

// Read in-memory/Firestore-synced catalog (read-only seed fallback from disk if present)
export function getPdfProducts(): PrintablePdfProduct[] {
  ensurePdfDirectories();
  const deletedIds = getDeletedPdfIds();
  if (cachedPdfCatalog !== null) {
    return cachedPdfCatalog.filter((p) => !deletedIds.has(p.id));
  }
  if (fs.existsSync(CATALOG_FILE)) {
    try {
      const raw = fs.readFileSync(CATALOG_FILE, "utf-8").trim();
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data) && data.length > 0) {
          cachedPdfCatalog = data.filter((p) => p?.id && !deletedIds.has(p.id));
          return cachedPdfCatalog;
        }
      }
    } catch (e) {
      console.warn("[PDF Catalog] Error reading JSON catalog:", e);
    }
  }
  return INITIAL_PDF_PRODUCTS.filter((p) => !deletedIds.has(p.id));
}

// 450,000 characters of base64 = ~337 KB binary data, guaranteed safe under Firestore 1MB doc limit
export const PDF_CHUNK_SIZE = 450000;

/**
 * Permanently stores a PDF file (regardless of size: 500KB, 5MB, 20MB+)
 * into Cloud Firestore using 450KB chunks so it survives Render spin-downs.
 */
export async function persistPdfFileToFirestore(
  filename: string,
  buffer: Buffer,
  mimeType = "application/pdf"
): Promise<{ success: boolean; totalChunks: number; safeDocId: string }> {
  ensurePdfDirectories();
  const cleanFilename = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const safeDocId = cleanFilename.replace(/[^a-zA-Z0-9_.-]/g, "_");

  if (!engineDb || !buffer || buffer.length === 0) {
    return { success: false, totalChunks: 0, safeDocId };
  }

  try {
    const rawBase64 = buffer.toString("base64");
    const totalChunks = Math.ceil(rawBase64.length / PDF_CHUNK_SIZE) || 1;

    const fileMetaDoc: any = {
      filename: cleanFilename,
      safeDocId,
      mimeType,
      size: buffer.length,
      totalChunks,
      chunkSize: PDF_CHUNK_SIZE,
      isChunked: true,
      uploadedAt: new Date().toISOString()
    };

    // If small enough (< 300KB base64), also include directly in root doc for instantaneous 1-read recovery
    if (rawBase64.length < 300000) {
      fileMetaDoc.base64 = rawBase64;
    }

    await setDoc(doc(engineDb, "printable_pdf_files", safeDocId), fileMetaDoc, { merge: true });

    // Store each chunk in subcollection and top-level collection for maximum resilience
    for (let i = 0; i < totalChunks; i++) {
      const chunkStr = rawBase64.slice(i * PDF_CHUNK_SIZE, (i + 1) * PDF_CHUNK_SIZE);
      const chunkPayload = {
        fileDocId: safeDocId,
        chunkIndex: i,
        totalChunks,
        data: chunkStr,
        size: chunkStr.length,
        updatedAt: new Date().toISOString()
      };

      // 1. Subcollection: printable_pdf_files/{safeDocId}/chunks/{i}
      await setDoc(doc(engineDb, "printable_pdf_files", safeDocId, "chunks", String(i)), chunkPayload, { merge: true });

      // 2. Top-level collection: printable_pdf_chunks/{safeDocId}_chunk_{i}
      await setDoc(doc(engineDb, "printable_pdf_chunks", `${safeDocId}_chunk_${i}`), chunkPayload, { merge: true });
    }

    console.log(`[PDF Engine OK] Master template permanently chunked & persisted to Firestore: ${cleanFilename} (${buffer.length} bytes in ${totalChunks} chunks)`);
    return { success: true, totalChunks, safeDocId };
  } catch (err: any) {
    console.warn(`[PDF Engine Warning] Error persisting chunked PDF ${filename} to Firestore:`, err?.message || err);
    return { success: false, totalChunks: 0, safeDocId };
  }
}

/**
 * Loads products from Firestore to ensure that even after Render goes inactive,
 * newly posted PDF products and files survive 100% permanently.
 */
export async function syncPdfProductsFromFirestore(allowCloudWrites: boolean = false): Promise<PrintablePdfProduct[]> {
  if (!engineDb) return getPdfProducts();

  try {
    const deletedIds = await fetchDeletedPdfIdsFromFirestore();

    // Purge default deleted products from Firestore only when authorized write context is enabled
    if (allowCloudWrites) {
      DEFAULT_DELETED_PDF_IDS.forEach(delId => {
        try {
          deleteDoc(doc(engineDb, "printable_pdf_products", delId)).catch(() => {});
        } catch {}
      });
    }

    const snap = await getDocs(collection(engineDb, "printable_pdf_products"));
    const firestoreList: PrintablePdfProduct[] = [];
    snap.docs.forEach((d) => {
      const p = d.data() as PrintablePdfProduct;
      const docId = p?.id || d.id;
      if (docId && !deletedIds.has(docId) && !(p as any).isDeleted) {
        firestoreList.push({ ...p, id: docId });
      } else if (allowCloudWrites && docId && deletedIds.has(docId)) {
        deleteDoc(doc(engineDb, "printable_pdf_products", docId)).catch(() => {});
      }
    });

    cachedPdfCatalog = firestoreList;

    // Proactively ensure master templates exist for all active products
    for (const prod of firestoreList) {
      if (prod.masterPdfFilename) {
        recoverMasterPdfIfNeeded(prod.masterPdfFilename).catch(() => {});
      }
    }

    return firestoreList;
  } catch (err) {
    console.warn("[PDF Engine] Firestore products sync notice:", err);
  }
  return getPdfProducts();
}

export function savePdfProducts(products: PrintablePdfProduct[], persistToCloud: boolean = true) {
  ensurePdfDirectories();
  const deletedIds = getDeletedPdfIds();
  cachedPdfCatalog = Array.isArray(products)
    ? products.filter((p) => p?.id && !deletedIds.has(p.id))
    : [];

  // Persist all products to Cloud Firestore (no ephemeral disk JSON writes)
  if (persistToCloud && engineDb && Array.isArray(products)) {
    try {
      products.forEach(p => {
        if (p && p.id && !deletedIds.has(p.id)) {
          setDoc(doc(engineDb, "printable_pdf_products", p.id), p, { merge: true }).catch(() => {});
        }
      });
    } catch {}
  }
}

/**
 * Recovers a master PDF file from Cloud Firestore chunked storage
 * if Render spun down and local ephemeral disk was cleared.
 */
export async function recoverMasterPdfIfNeeded(filename: string): Promise<boolean> {
  ensurePdfDirectories();
  if (!filename) return false;
  const filePath = path.join(MASTERS_DIR, filename);
  if (fs.existsSync(filePath)) return true;

  if (!engineDb) return false;
  try {
    const safeDocId = filename.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const fileSnap = await getDoc(doc(engineDb, "printable_pdf_files", safeDocId));
    if (fileSnap.exists()) {
      const data = fileSnap.data();

      // Priority 1: Direct base64 (small files < 300KB)
      if (data?.base64) {
        fs.writeFileSync(filePath, Buffer.from(data.base64, "base64"));
        console.log(`[PDF Engine OK] Recovered master PDF from Cloud Firestore base64: ${filename}`);
        return true;
      }

      // Priority 2: Chunked storage (any size file)
      if (data?.totalChunks && data.totalChunks > 0) {
        const total = Number(data.totalChunks);
        const chunkParts: string[] = [];
        let allChunksFound = true;

        for (let i = 0; i < total; i++) {
          // Check subcollection first: printable_pdf_files/{safeDocId}/chunks/{i}
          let chunkSnap = await getDoc(doc(engineDb, "printable_pdf_files", safeDocId, "chunks", String(i)));
          if (!chunkSnap.exists() || !chunkSnap.data()?.data) {
            // Fallback to top-level collection: printable_pdf_chunks/{safeDocId}_chunk_{i}
            chunkSnap = await getDoc(doc(engineDb, "printable_pdf_chunks", `${safeDocId}_chunk_${i}`));
          }

          if (chunkSnap.exists() && chunkSnap.data()?.data) {
            chunkParts.push(chunkSnap.data().data);
          } else {
            console.warn(`[PDF Engine Notice] Missing chunk ${i}/${total} for PDF ${filename}`);
            allChunksFound = false;
            break;
          }
        }

        if (allChunksFound && chunkParts.length === total) {
          const fullBase64 = chunkParts.join("");
          const recoveredBuffer = Buffer.from(fullBase64, "base64");
          fs.writeFileSync(filePath, recoveredBuffer);
          console.log(`[PDF Engine OK] Reassembled chunked PDF from Cloud Firestore: ${filename} (${recoveredBuffer.length} bytes, ${total} chunks)`);
          return true;
        }
      }

      // Priority 3: Cloud Storage URL fallback (Firebase Storage)
      const cloudUrl = data?.cloudUrl || data?.firebaseUrl || data?.downloadUrl;
      if (cloudUrl && (cloudUrl.startsWith("http://") || cloudUrl.startsWith("https://"))) {
        const res = await fetch(cloudUrl);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          fs.writeFileSync(filePath, Buffer.from(buf));
          console.log(`[PDF Engine OK] Recovered master PDF from Cloud Storage URL: ${filename}`);
          return true;
        }
      }
    }

    // Secondary Search: Look inside printable_pdf_products for matching masterPdfFilename or product ID
    const prodSnap = await getDocs(collection(engineDb, "printable_pdf_products")).catch(() => null);
    if (prodSnap && !prodSnap.empty) {
      for (const d of prodSnap.docs) {
        const prodData = d.data();
        if (
          prodData.masterPdfFilename === filename ||
          prodData.id === filename.replace(/\.pdf$/i, "") ||
          filename.includes(prodData.id)
        ) {
          // If product has a direct cloud URL
          const url = prodData.masterPdfCloudUrl || prodData.cloudUrl || prodData.firebaseUrl;
          if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
            const fRes = await fetch(url).catch(() => null);
            if (fRes && fRes.ok) {
              const buf = await fRes.arrayBuffer();
              fs.writeFileSync(filePath, Buffer.from(buf));
              console.log(`[PDF Engine OK] Recovered master PDF via product registry URL: ${filename}`);
              return true;
            }
          }

          // If product has embedded base64
          if (prodData.masterPdfBase64) {
            fs.writeFileSync(filePath, Buffer.from(prodData.masterPdfBase64, "base64"));
            console.log(`[PDF Engine OK] Recovered master PDF via product embedded base64: ${filename}`);
            return true;
          }
        }
      }
    }
  } catch (err) {
    console.warn(`[PDF Engine Notice] Could not recover master PDF ${filename}:`, err);
  }
  return false;
}

/**
 * Seeds any local master PDFs and catalog products to Firestore so they are never lost.
 */
export async function seedExistingPdfAssetsToFirestore() {
  if (!engineDb) return;
  try {
    ensurePdfDirectories();
    // 1. Seed existing local master PDF files to Firestore chunks
    if (fs.existsSync(MASTERS_DIR)) {
      const files = fs.readdirSync(MASTERS_DIR);
      for (const f of files) {
        if (f.endsWith(".pdf")) {
          const p = path.join(MASTERS_DIR, f);
          const stat = fs.statSync(p);
          if (stat.isFile() && stat.size > 0) {
            const safeDocId = f.replace(/[^a-zA-Z0-9_.-]/g, "_");
            const snap = await getDoc(doc(engineDb, "printable_pdf_files", safeDocId)).catch(() => null);
            if (!snap || !snap.exists()) {
              const buf = fs.readFileSync(p);
              await persistPdfFileToFirestore(f, buf, "application/pdf");
              console.log(`[PDF Engine Seed OK] Backed up local PDF ${f} to Firestore chunks.`);
            }
          }
        }
      }
    }

    // 2. Seed catalog products
    const catalogSnap = await getDocs(collection(engineDb, "printable_pdf_products")).catch(() => null);
    if (!catalogSnap || catalogSnap.empty) {
      console.log("[PDF Engine Seed] Seeding catalog products into Cloud Firestore...");
      const local = getPdfProducts();
      for (const prod of local) {
        if (prod && prod.id) {
          await setDoc(doc(engineDb, "printable_pdf_products", prod.id), prod, { merge: true }).catch(() => {});
        }
      }
    }
  } catch (e) {
    console.warn("[PDF Engine Seed Notice]:", e);
  }
}

export function getPdfOrders(): PrintablePdfOrder[] {
  ensurePdfDirectories();
  if (fs.existsSync(ORDERS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(ORDERS_FILE, "utf-8"));
      if (Array.isArray(data)) return data;
    } catch (e) {
      console.warn("[PDF Orders] Error reading JSON orders:", e);
    }
  }
  return [];
}

export function savePdfOrders(orders: PrintablePdfOrder[]) {
  ensurePdfDirectories();
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), "utf-8");

  if (engineDb && Array.isArray(orders)) {
    try {
      orders.slice(0, 50).forEach(o => {
        if (o && o.id) {
          setDoc(doc(engineDb, "printable_pdf_orders", o.id), o, { merge: true }).catch(() => {});
        }
      });
    } catch {}
  }
}

export function saveOrUpdateOrder(order: PrintablePdfOrder) {
  const list = getPdfOrders();
  const idx = list.findIndex((o) => o.id === order.id || o.paymentReference === order.paymentReference);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...order };
  } else {
    list.unshift(order);
  }
  savePdfOrders(list);

  if (engineDb && order && order.id) {
    try {
      setDoc(doc(engineDb, "printable_pdf_orders", order.id), order, { merge: true }).catch(() => {});
    } catch {}
  }
}

/**
 * Generates a clean, professional, high-resolution master template PDF using pdf-lib
 * if a custom master PDF was not manually uploaded by admin.
 */
export async function generateMasterPdfFallback(product: PrintablePdfProduct): Promise<Buffer> {
  ensurePdfDirectories();
  const masterPath = path.join(MASTERS_DIR, `${product.id}.pdf`);
  if (fs.existsSync(masterPath)) {
    return fs.readFileSync(masterPath);
  }

  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Page 1: Official Cover Page (612 x 792 pt, Standard US Letter / A4 proportion)
  const page1 = pdfDoc.addPage([612, 792]);
  const { width, height } = page1.getSize();

  // Top Brand Header Banner
  page1.drawRectangle({
    x: 0,
    y: height - 120,
    width,
    height: 120,
    color: rgb(0.06, 0.09, 0.15) // Deep Slate Black #0f172a
  });

  page1.drawText("ALEXFITNESSHUB", {
    x: 50,
    y: height - 60,
    size: 26,
    font: fontBold,
    color: rgb(0.9, 0.15, 0.15) // Crimson Red #e53935
  });

  page1.drawText("OFFICIAL ATHLETE PRINTABLE WORKBOOK & PROTOCOL", {
    x: 50,
    y: height - 85,
    size: 10,
    font: fontRegular,
    color: rgb(0.9, 0.9, 0.95)
  });

  // Product Title
  page1.drawText(product.title.toUpperCase(), {
    x: 50,
    y: height - 170,
    size: 20,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1)
  });

  page1.drawText(product.category.toUpperCase() + " EDITION • " + product.pageCount + " PAGES", {
    x: 50,
    y: height - 195,
    size: 11,
    font: fontBold,
    color: rgb(0.9, 0.15, 0.15)
  });

  // Photo Area Placeholder Frame (if personalization supported)
  if (product.requiresPersonalization && product.personalizationConfig) {
    const pX = product.personalizationConfig.x;
    const pY = product.personalizationConfig.y;
    const pW = product.personalizationConfig.width;
    const pH = product.personalizationConfig.height;

    page1.drawRectangle({
      x: pX,
      y: pY,
      width: pW,
      height: pH,
      borderColor: rgb(0.85, 0.2, 0.2),
      borderWidth: 2,
      color: rgb(0.97, 0.97, 0.99)
    });

    page1.drawText("ATHLETE PERSONALIZATION DEDICATION AREA", {
      x: pX + 20,
      y: pY + pH / 2,
      size: 9,
      font: fontBold,
      color: rgb(0.6, 0.6, 0.6)
    });
  }

  // Cover Benefits Summary
  let curY = 220;
  page1.drawText("INCLUDED IN THIS OFFICIAL EDITION:", {
    x: 50,
    y: curY,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1)
  });

  curY -= 20;
  (product.benefits || []).slice(0, 4).forEach((benefit) => {
    page1.drawText(`•  ${benefit}`, {
      x: 60,
      y: curY,
      size: 10,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.3)
    });
    curY -= 18;
  });

  // Cover Footer
  page1.drawRectangle({
    x: 0,
    y: 0,
    width,
    height: 40,
    color: rgb(0.06, 0.09, 0.15)
  });

  page1.drawText("ALEXFITNESSHUB • WWW.ALEXFITNESSHUB.COM • ALL RIGHTS RESERVED", {
    x: 110,
    y: 15,
    size: 9,
    font: fontBold,
    color: rgb(0.7, 0.7, 0.8)
  });

  // Page 2: Table of Contents & Methodology
  const page2 = pdfDoc.addPage([612, 792]);
  page2.drawText("PROGRAM PHILOSOPHY & WORKBOOK INSTRUCTIONS", {
    x: 50,
    y: height - 60,
    size: 16,
    font: fontBold,
    color: rgb(0.9, 0.15, 0.15)
  });

  page2.drawText("Consistency is the primary driver of physical transformation. Use this journal daily.", {
    x: 50,
    y: height - 90,
    size: 11,
    font: fontRegular,
    color: rgb(0.3, 0.3, 0.3)
  });

  // Table Grid Simulation on Page 2
  page2.drawRectangle({
    x: 50,
    y: 200,
    width: 512,
    height: 460,
    borderColor: rgb(0.8, 0.8, 0.85),
    borderWidth: 1,
    color: rgb(0.99, 0.99, 1.0)
  });

  page2.drawText("DAILY ATHLETIC METRIC CHECKLIST", {
    x: 70,
    y: 630,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1)
  });

  const sampleRows = [
    "Hydration Target (Minimum 3.5 Liters Water Daily)",
    "Caloric & Protein Intake Compliance Checkpoint",
    "Prescribed Resistance Training Sets & Progressive Overload Logs",
    "Resting Heart Rate & Morning Fasted Weigh-in",
    "Quality Sleep & Central Nervous System Recovery Target (7-8 Hours)",
    "Post-Workout Mobility & Muscle Fascia Care"
  ];

  let rY = 590;
  sampleRows.forEach((row, i) => {
    page2.drawText(`[  ]  Step ${i + 1}: ${row}`, {
      x: 70,
      y: rY,
      size: 10,
      font: fontRegular,
      color: rgb(0.2, 0.2, 0.25)
    });
    rY -= 35;
  });

  // Page 3: Printable Daily Workout & Nutrition Matrix Log
  const page3 = pdfDoc.addPage([612, 792]);
  page3.drawText("DAILY DRILL & MEAL LOGGING SHEET", {
    x: 50,
    y: height - 60,
    size: 16,
    font: fontBold,
    color: rgb(0.9, 0.15, 0.15)
  });

  page3.drawText("Date: ____________________   Day of Week: [  ] M [  ] T [  ] W [  ] T [  ] F [  ] S [  ] S", {
    x: 50,
    y: height - 90,
    size: 10,
    font: fontBold,
    color: rgb(0.2, 0.2, 0.2)
  });

  // Grid of log lines
  for (let i = 0; i < 18; i++) {
    const lineY = height - 130 - (i * 32);
    page3.drawLine({
      start: { x: 50, y: lineY },
      end: { x: 562, y: lineY },
      thickness: 0.75,
      color: rgb(0.85, 0.85, 0.9)
    });
  }

  const pdfBytes = await pdfDoc.save();
  const buffer = Buffer.from(pdfBytes);
  fs.writeFileSync(masterPath, buffer);
  return buffer;
}

/**
 * Generates a personalized copy of the PDF template:
 * - Preserves original PDF text, layout, fonts, and dimensions.
 * - Embeds customer photo into the exact photoPage and bounding box coordinates.
 * - Handles JPG, PNG, and WEBP proportionally without stretching or distortion.
 * - Saves separate file for the individual order.
 */
export async function generatePersonalizedPdf(
  product: PrintablePdfProduct,
  order: PrintablePdfOrder
): Promise<string> {
  ensurePdfDirectories();

  // 1. Get Master PDF bytes
  let masterBytes: Buffer;
  let masterPath = product.masterPdfFilename
    ? path.join(MASTERS_DIR, product.masterPdfFilename)
    : path.join(MASTERS_DIR, `${product.id}.pdf`);

  if (!fs.existsSync(masterPath)) {
    if (product.masterPdfFilename) {
      await recoverMasterPdfIfNeeded(product.masterPdfFilename);
    } else {
      await recoverMasterPdfIfNeeded(`${product.id}.pdf`);
    }
  }

  if (fs.existsSync(masterPath)) {
    masterBytes = fs.readFileSync(masterPath);
  } else {
    masterBytes = await generateMasterPdfFallback(product);
  }

  // Load the master PDF into pdf-lib
  const pdfDoc = await PDFDocument.load(masterBytes);

  // If personalization required and customer photo exists
  if (product.requiresPersonalization && order.uploadedPhotoFilename) {
    const photoPath = path.join(PHOTOS_DIR, order.uploadedPhotoFilename);

    if (fs.existsSync(photoPath)) {
      const rawPhotoBuffer = fs.readFileSync(photoPath);

      let embeddedImage: any = null;
      try {
        const pngBuffer = await sharp(rawPhotoBuffer)
          .rotate() // auto-orient based on EXIF
          .png({ quality: 90 })
          .toBuffer();
        embeddedImage = await pdfDoc.embedPng(pngBuffer);
      } catch (sharpErr: any) {
        console.warn("[PDF Personalization] Sharp conversion fallback:", sharpErr?.message);
        try {
          if (rawPhotoBuffer[0] === 0xff && rawPhotoBuffer[1] === 0xd8) {
            embeddedImage = await pdfDoc.embedJpg(rawPhotoBuffer);
          } else {
            embeddedImage = await pdfDoc.embedPng(rawPhotoBuffer);
          }
        } catch (directErr: any) {
          console.warn("[PDF Personalization] Direct embed fallback:", directErr?.message);
          const cleanBuffer = await sharp({
            create: {
              width: 300,
              height: 300,
              channels: 4,
              background: { r: 229, g: 57, b: 53, alpha: 1 }
            }
          }).png().toBuffer();
          embeddedImage = await pdfDoc.embedPng(cleanBuffer);
        }
      }

      const imgWidth = embeddedImage.width;
      const imgHeight = embeddedImage.height;

      // Coordinate Config (Defaults to page 1)
      const config = product.personalizationConfig || {
        page: 1,
        x: 180,
        y: 280,
        width: 250,
        height: 300
      };

      const targetPageNum = Math.max(0, Math.min(pdfDoc.getPageCount() - 1, (config.page || 1) - 1));
      const targetPage = pdfDoc.getPage(targetPageNum);

      // Calculate proportional aspect ratio (no stretching!)
      const boxW = config.width || 250;
      const boxH = config.height || 300;
      const boxX = config.x || 180;
      const boxY = config.y || 280;

      const scale = Math.min(boxW / imgWidth, boxH / imgHeight);
      const drawW = imgWidth * scale;
      const drawH = imgHeight * scale;

      // Center within the bounding box
      const drawX = boxX + (boxW - drawW) / 2;
      const drawY = boxY + (boxH - drawH) / 2;

      // Clean decorative border box behind/around photo
      targetPage.drawRectangle({
        x: boxX - 3,
        y: boxY - 3,
        width: boxW + 6,
        height: boxH + 6,
        color: rgb(1, 1, 1),
        borderColor: rgb(0.85, 0.2, 0.2),
        borderWidth: 2
      });

      // Draw the customer photo
      targetPage.drawImage(embeddedImage, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH
      });

      // Add personalized attribution text
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

      const customerLabel = order.customerName ? `${order.customerName} (${order.customerEmail})` : order.customerEmail;
      targetPage.drawText("ALEXFITNESSHUB ATHLETE DEDICATION EDITION", {
        x: boxX,
        y: boxY - 18,
        size: 9,
        font: fontBold,
        color: rgb(0.9, 0.15, 0.15)
      });

      targetPage.drawText(`Prepared for: ${customerLabel} • Order: ${order.orderNumber}`, {
        x: boxX,
        y: boxY - 30,
        size: 8,
        font: fontRegular,
        color: rgb(0.3, 0.3, 0.3)
      });
    }
  }

  // Save personalized copy
  const cleanTitle = product.title.replace(/[^a-zA-Z0-9_-]/g, "_");
  const outputFilename = `${cleanTitle}-Order-${order.orderNumber}.pdf`;
  const outputPath = path.join(GENERATED_DIR, outputFilename);

  const finalPdfBytes = await pdfDoc.save();
  fs.writeFileSync(outputPath, Buffer.from(finalPdfBytes));

  return outputFilename;
}

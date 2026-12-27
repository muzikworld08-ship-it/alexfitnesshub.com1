/**
 * One-time idempotent migration script to set `audience: "Everyone"` and
 * `audienceNeedsReview: true` on any existing Firestore catalog document
 * that does not yet have an explicit `audience` field.
 *
 * Requires:
 *   FIREBASE_SERVICE_ACCOUNT_JSON environment variable (same as notificationRoutes.ts)
 *
 * Usage:
 *   npx tsx scripts/migrateAudience.ts
 */
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";

const NAMED_DB_ID = "ai-studio-alexfitnesshub-fda7b410-4865-432e-8e96-51f159c2d9f9";
const COLLECTIONS = ["programs", "challenges", "program_schedules", "exercises"] as const;

async function main() {
  const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawCreds) {
    console.error("Missing FIREBASE_SERVICE_ACCOUNT_JSON environment variable.");
    process.exit(1);
  }

  const serviceAccount = JSON.parse(rawCreds);
  if (admin.apps.length === 0) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }

  const db = getFirestore(admin.app(), NAMED_DB_ID);
  const nowIso = new Date().toISOString();

  for (const colName of COLLECTIONS) {
    const snap = await db.collection(colName).get();
    let updated = 0;
    let skipped = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      if (data.audience === "Female" || data.audience === "Male" || data.audience === "Everyone") {
        skipped += 1;
        continue;
      }
      await docSnap.ref.set(
        {
          audience: "Everyone",
          audienceNeedsReview: true,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      updated += 1;
    }

    console.log(`[${colName}] updated=${updated}, skipped=${skipped}`);
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});

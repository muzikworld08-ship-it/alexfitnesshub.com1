/**
 * One-time bootstrap script to grant Firebase Custom Claim { admin: true, role: "admin" }
 * to the AlexFitnessHub owner account using Firebase Admin SDK.
 *
 * Usage:
 *   export FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
 *   npx tsx scripts/setAdminClaim.ts muzikworld08@gmail.com
 */
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

async function main() {
  const targetEmail = (process.argv[2] || "").trim().toLowerCase();
  if (!targetEmail || !targetEmail.includes("@")) {
    console.error("Usage: npx tsx scripts/setAdminClaim.ts <admin-email>");
    process.exit(1);
  }

  const rawSa = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!rawSa) {
    console.error("ERROR: FIREBASE_SERVICE_ACCOUNT_JSON env var is required.");
    process.exit(1);
  }

  const serviceAccount = JSON.parse(rawSa);
  const app =
    getApps().find((a) => a.name === "[DEFAULT]") ||
    initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    });

  const auth = getAuth(app);
  const user = await auth.getUserByEmail(targetEmail);
  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    admin: true,
    role: "admin",
  });

  console.log(`SUCCESS: Granted admin custom claim to ${user.email} (uid: ${user.uid}).`);
  console.log("Ask the user to sign out and sign back in (or refresh their ID token) to apply.");
}

main().catch((err) => {
  console.error("Failed to set admin custom claim:", err?.message || err);
  process.exit(1);
});

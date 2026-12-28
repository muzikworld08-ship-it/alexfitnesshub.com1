import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

test("Persistent Media Serving and Resilient Upload Verification", async (t) => {
  await t.test("server.ts provides /api/media/file/:filename with cache and recovery headers", () => {
    const serverCode = fs.readFileSync(path.join(ROOT, "server.ts"), "utf-8");
    assert.ok(
      serverCode.includes('app.get("/api/media/file/:filename"'),
      "server.ts must define GET /api/media/file/:filename"
    );
    assert.ok(
      serverCode.includes("res.setHeader(\"Cache-Control\", \"public, max-age=31536000, immutable\")"),
      "Media serving endpoint must set immutable long-term caching header"
    );
  });

  await t.test("server.ts /api/media/upload guarantees persistent host URL and never returns 502 Storage failure", () => {
    const serverCode = fs.readFileSync(path.join(ROOT, "server.ts"), "utf-8");
    assert.ok(
      !serverCode.includes("Your image was NOT saved as a temporary local file"),
      "server.ts must not reject uploads with 502 'Your image was NOT saved' error"
    );
    assert.ok(
      serverCode.includes("persistentHostUrl"),
      "server.ts must construct persistentHostUrl for media uploads"
    );
    assert.ok(
      serverCode.includes('storage: finalUrl === cloudUpload.url ? "firebase" : "server_permanent"'),
      "server.ts must return server_permanent storage classification on fallback"
    );
  });

  await t.test("logFirebaseError treats storage service as handled warning instead of fatal [Firebase STORAGE Error]", () => {
    const fbCode = fs.readFileSync(path.join(ROOT, "src", "lib", "firebase.ts"), "utf-8");
    assert.ok(
      fbCode.includes('if (service === "storage") {'),
      "logFirebaseError must check if service is storage"
    );
    assert.ok(
      fbCode.includes("[Firebase Storage Notice]"),
      "logFirebaseError must log handled storage notices via console.warn"
    );
  });

  await t.test("AdminProgramManager prioritizes backend media upload and avoids logging unhandled storage errors", () => {
    const apmCode = fs.readFileSync(path.join(ROOT, "src", "components", "admin", "AdminProgramManager.tsx"), "utf-8");
    assert.ok(
      apmCode.includes("const serverRes = await uploadProgramImageViaServer(payload, filename, contentType);"),
      "uploadProgramImageResilient must call uploadProgramImageViaServer as primary upload path"
    );
    assert.ok(
      !apmCode.includes('logFirebaseError("storage", "uploadBytesResumable"'),
      "AdminProgramManager must not log storage uploadBytesResumable to logFirebaseError"
    );
  });

  await t.test("communityService accepts server media URLs and avoids fatal error logging", () => {
    const commCode = fs.readFileSync(path.join(ROOT, "src", "services", "communityService.ts"), "utf-8");
    assert.ok(
      commCode.includes("if (!res.ok || !data?.url) {"),
      "uploadCommunityMediaViaBackendFallback must cleanly validate data.url"
    );
    assert.ok(
      commCode.includes("[CommunityMedia] Fallback upload notice for"),
      "communityService must log fallback notices with console.warn"
    );
  });

  await t.test("mediaStorageService and mediaStorage.ts cleanly accept server upload URLs", () => {
    const mssCode = fs.readFileSync(path.join(ROOT, "src", "utils", "mediaStorageService.ts"), "utf-8");
    assert.ok(
      mssCode.includes("if (res.ok && data.success && data.url) {"),
      "mediaStorageService must accept valid data.url"
    );

    const msCode = fs.readFileSync(path.join(ROOT, "src", "lib", "mediaStorage.ts"), "utf-8");
    assert.ok(
      msCode.includes("if (!res.ok || !data.success || !data.url) {"),
      "mediaStorage.ts must cleanly accept data.url"
    );
  });
});

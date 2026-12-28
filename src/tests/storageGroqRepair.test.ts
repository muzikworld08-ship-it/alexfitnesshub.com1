import test from "node:test";
import assert from "node:assert";
import { extractJsonFromAiReply } from "../server/groqService.ts";
import { blobToDataUrl, normalizeMediaMime } from "../services/communityService.ts";

test("extracts clean JSON from AI replies with markdown code fences", () => {
  const raw = "Here is your plan:\n```json\n{\"title\": \"Groq Strength Plan\", \"days\": []}\n```\nHope you like it!";
  const parsed = extractJsonFromAiReply(raw);
  assert.deepStrictEqual(parsed, { ok: true, data: { title: "Groq Strength Plan", days: [] } });
});

test("extracts clean JSON from raw text without fences", () => {
  const raw = "{\"title\": \"Direct JSON Plan\"}";
  const parsed = extractJsonFromAiReply(raw);
  assert.deepStrictEqual(parsed, { ok: true, data: { title: "Direct JSON Plan" } });
});

test("normalizes media MIME types correctly", () => {
  assert.strictEqual(normalizeMediaMime("image/jpg", "image", "photo.jpg"), "image/jpeg");
  assert.strictEqual(normalizeMediaMime("", "video", "recording.mp4"), "video/mp4");
  assert.strictEqual(normalizeMediaMime("", "image", "snapshot.png"), "image/png");
});

test("converts blob to data url with robust fallback", async () => {
  const blob = new Blob(["test image bytes"], { type: "image/png" });
  const dataUrl = await blobToDataUrl(blob, "image/png");
  assert.strictEqual(dataUrl.startsWith("data:image/png;base64,"), true);
});

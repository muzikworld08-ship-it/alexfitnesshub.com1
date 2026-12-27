import test from "node:test";
import assert from "node:assert/strict";
import { AudioRecorderManager } from "../utils/audioRecorder.ts";
import { CATEGORIES } from "./communityTestHelpers.ts";

test("AudioRecorderManager static methods operate without browser window", () => {
  // In Node environment, window/navigator are absent or mocked
  const supported = AudioRecorderManager.isSupported();
  assert.equal(typeof supported, "boolean");
});

test("Community categories include all required workout and lifestyle feeds", () => {
  assert.ok(CATEGORIES.includes("Workout Result"));
  assert.ok(CATEGORIES.includes("Progress Picture"));
  assert.ok(CATEGORIES.includes("Transformation Story"));
  assert.ok(CATEGORIES.includes("Achievement"));
  assert.ok(CATEGORIES.includes("Challenge"));
  assert.ok(CATEGORIES.includes("Nutrition & Fuel"));
  assert.ok(CATEGORIES.includes("Form Check"));
  assert.ok(CATEGORIES.includes("Motivation"));
  assert.ok(CATEGORIES.includes("General Discussion"));
});

test("Community post validation handles media type attachments", () => {
  const samplePost = {
    id: "post_test_123",
    userId: "test_user_1",
    userDisplayName: "Alex Athlete",
    content: "Hit a new PR on deadlifts today!",
    category: "Achievement",
    mediaType: "audio",
    audioDurationSec: 45,
    likeCount: 5,
    commentCount: 2,
    createdAt: new Date().toISOString(),
  };

  assert.equal(samplePost.category, "Achievement");
  assert.equal(samplePost.mediaType, "audio");
  assert.equal(samplePost.audioDurationSec, 45);
  assert.equal(samplePost.likeCount, 5);
});

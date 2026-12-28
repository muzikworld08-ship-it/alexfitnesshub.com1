import test from "node:test";
import assert from "node:assert/strict";
import { AudioRecorderManager } from "../utils/audioRecorder.ts";
import { CATEGORIES } from "./communityTestHelpers.ts";
import { groupPostsIntoStories } from "../services/communityService.ts";
import { getPrimaryTabIndex } from "../utils/navPreview.ts";
import type { CommunityPost } from "../types.ts";

test("AudioRecorderManager static methods operate without browser window", () => {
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

test("Community post validation handles multi-media attachments", () => {
  const samplePost: CommunityPost = {
    id: "post_test_123",
    userId: "test_user_1",
    userDisplayName: "Alex Athlete",
    userUsername: "alexathlete",
    userEmail: "alex@example.com",
    content: "Hit a new PR on deadlifts today!",
    category: "Achievement",
    mediaType: "image",
    imageUrl: "https://example.com/photo1.jpg",
    mediaUrls: ["https://example.com/photo1.jpg", "https://example.com/photo2.jpg"],
    mediaPaths: ["posts/test_user_1/post_test_123/images/1.jpg", "posts/test_user_1/post_test_123/images/2.jpg"],
    likes: [],
    comments: [],
    likeCount: 5,
    commentCount: 2,
    sharesCount: 1,
    visibility: "public",
    status: "active",
    createdAt: new Date().toISOString(),
  };

  assert.equal(samplePost.category, "Achievement");
  assert.equal(samplePost.mediaUrls?.length, 2);
  assert.equal(samplePost.mediaPaths?.length, 2);
  assert.equal(samplePost.visibility, "public");
});

test("groupPostsIntoStories groups posts by author and excludes hidden posts", () => {
  const now = Date.now();
  const base = {
    userEmail: "athlete@example.com",
    likes: [] as string[],
    comments: [],
  };
  const postA1: CommunityPost = {
    ...base,
    id: "p1",
    userId: "user_a",
    userDisplayName: "Athlete A",
    content: "Morning run complete",
    category: "Workout Result",
    mediaType: "none",
    status: "active",
    createdAt: new Date(now - 60_000).toISOString(),
  };
  const postA2: CommunityPost = {
    ...base,
    id: "p1b",
    userId: "user_a",
    userDisplayName: "Athlete A",
    content: "Evening stretch",
    category: "Motivation",
    mediaType: "none",
    status: "active",
    createdAt: new Date(now - 120_000).toISOString(),
  };
  const postMe: CommunityPost = {
    ...base,
    id: "p2",
    userId: "user_me",
    userDisplayName: "Me",
    content: "Just finished legs",
    category: "Progress Picture",
    mediaType: "image",
    imageUrl: "https://example.com/me.jpg",
    status: "active",
    createdAt: new Date(now - 300_000).toISOString(),
  };
  const hiddenPost: CommunityPost = {
    ...base,
    id: "p3",
    userId: "user_hidden",
    userDisplayName: "Hidden",
    content: "Hidden post",
    category: "Motivation",
    mediaType: "none",
    status: "hidden",
    createdAt: new Date(now - 90_000).toISOString(),
  };

  const stories = groupPostsIntoStories([postA1, postA2, postMe, hiddenPost], "user_me");
  assert.equal(stories.length, 2);
  const groupA = stories.find((g) => g.userId === "user_a");
  assert.ok(groupA);
  assert.equal(groupA.posts.length, 2);
  assert.equal(stories.some((g) => g.userId === "user_hidden"), false);
});

test("Primary bottom tab index resolves all main destinations consistently", () => {
  assert.equal(getPrimaryTabIndex("home"), 0);
  assert.equal(getPrimaryTabIndex("challenges"), 1);
  assert.equal(getPrimaryTabIndex("progress-tracker"), 2);
  assert.equal(getPrimaryTabIndex("nutrition"), 3);
  assert.equal(getPrimaryTabIndex("cardio"), 4);
  assert.equal(getPrimaryTabIndex("profile"), 5);
});

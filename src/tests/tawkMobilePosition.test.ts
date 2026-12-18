import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  openTawkSupportChat,
  setupTawkHiddenBubbleHooks,
  TAWK_UNREAD_EVENT,
} from "../utils/tawkMobilePosition";

test("index.html hides default Tawk bubble and minimizes launcher back into ChatEdgeTab hooks", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  assert.match(html, /Tawk_API\.onLoad[\s\S]*hideWidget/);
  assert.match(html, /Tawk_API\.onChatMinimized[\s\S]*hideWidget/);
  assert.match(html, /Tawk_API\.onChatHidden[\s\S]*hideWidget/);
  assert.match(html, /afh:tawk-unread/);
  assert.match(html, /\.tawk-bubble-container[\s\S]*display:\s*none/);
});

test("setupTawkHiddenBubbleHooks hides widget on load/minimize/hide and forwards unread counts", () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  let hideCalls = 0;
  let showCalls = 0;
  let maxCalls = 0;
  let dispatchedEvents: Array<{ type: string; count?: number }> = [];

  const api: Record<string, unknown> = {
    hideWidget() {
      hideCalls += 1;
    },
    showWidget() {
      showCalls += 1;
    },
    maximize() {
      maxCalls += 1;
    },
    isChatMaximized() {
      return false;
    },
  };

  (globalThis as Record<string, unknown>).window = {
    Tawk_API: api,
    dispatchEvent(evt: CustomEvent<{ count?: number }>) {
      dispatchedEvents.push({ type: evt.type, count: evt.detail?.count });
      return true;
    },
  };

  try {
    const cleanup = setupTawkHiddenBubbleHooks();
    assert.equal(hideCalls, 1);

    (api.onLoad as () => void)();
    (api.onStatusChange as (s: string) => void)("online");
    (api.onChatMinimized as () => void)();
    (api.onChatHidden as () => void)();
    assert.equal(hideCalls, 5);

    (api.onUnreadCountChanged as (n: number) => void)(3);
    assert.deepEqual(dispatchedEvents, [{ type: TAWK_UNREAD_EVENT, count: 3 }]);

    openTawkSupportChat();
    assert.equal(showCalls, 1);
    assert.equal(maxCalls, 1);

    cleanup();
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
  }
});

test("ChatEdgeTab uses thin half-circle edge handle sizing and hides on Get Started, auth, cardio live, camera, and workout focus", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src", "components", "ChatEdgeTab.tsx"), "utf8");
  assert.match(src, /w-\[26px\]\s+h-\[68px\]/);
  assert.match(src, /rounded-\[34px_0_0_34px\]/);
  assert.match(src, /isGetStarted/);
  assert.match(src, /isCardioLive/);
  assert.match(src, /isWorkoutActive/);
  assert.match(src, /isCameraOpen/);
});

test("No document.body MutationObserver or auto-loading Tawk timers exist (prevents live-site freeze)", () => {
  const tawkSrc = fs.readFileSync(path.join(process.cwd(), "src", "utils", "tawkMobilePosition.ts"), "utf8");
  const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  assert.equal(/MutationObserver/.test(tawkSrc), false);
  assert.equal(/setTimeout\s*\(\s*loadTawk/.test(html), false);
  assert.equal(/addEventListener\s*\(\s*['"](?:scroll|click|touchstart)['"]\s*,\s*loadTawk/.test(html), false);
});


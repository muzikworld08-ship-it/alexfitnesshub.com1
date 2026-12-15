import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isTawkLauncherElement,
  syncTawkMobileLauncherPosition,
  TAWK_MOBILE_BOTTOM_OFFSET_CSS,
  TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS,
  TAWK_MOBILE_RIGHT_OFFSET_CSS,
  TAWK_MOBILE_BUBBLE_TRANSFORM,
  TAWK_MOBILE_BADGE_TRANSFORM,
  TAWK_MOBILE_TRANSITION
} from "../utils/tawkMobilePosition";

function createMockElement(opts: {
  width: number;
  height: number;
  position?: string;
  bottom?: string;
  right?: string;
}) {
  const inlineStyles = new Map<string, { value: string; priority: string }>();
  if (opts.bottom) inlineStyles.set("bottom", { value: opts.bottom, priority: "important" });
  if (opts.right) inlineStyles.set("right", { value: opts.right, priority: "important" });

  const el: Record<string, unknown> = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty(prop: string, value: string, priority = "") {
        inlineStyles.set(prop, { value, priority });
      },
      getPropertyValue(prop: string) {
        return inlineStyles.get(prop)?.value ?? "";
      },
      getPropertyPriority(prop: string) {
        return inlineStyles.get(prop)?.priority ?? "";
      },
      removeProperty(prop: string) {
        inlineStyles.delete(prop);
      }
    },
    getBoundingClientRect() {
      return {
        width: opts.width,
        height: opts.height,
        top: 0,
        left: 0,
        bottom: opts.height,
        right: opts.width,
        x: 0,
        y: 0,
        toJSON() {
          return {};
        }
      };
    },
    _computedPosition: opts.position ?? "fixed"
  };

  return el as unknown as HTMLElement & { _computedPosition: string };
}

test("isTawkLauncherElement distinguishes compact launcher bubbles/badges from 0x0 wrappers and expanded chat modals", () => {
  const bubble = createMockElement({ width: 64, height: 64 });
  const badge = createMockElement({ width: 22, height: 22 });
  const zeroWrapper = createMockElement({ width: 0, height: 0 });
  const openChatModal = createMockElement({ width: 375, height: 640 });
  const staticIframe = createMockElement({ width: 64, height: 64, position: "static" });

  assert.equal(isTawkLauncherElement(bubble, { width: 64, height: 64 }, "fixed"), "bubble");
  assert.equal(isTawkLauncherElement(badge, { width: 22, height: 22 }, "fixed"), "badge");
  assert.equal(isTawkLauncherElement(zeroWrapper, { width: 0, height: 0 }, "fixed"), null);
  assert.equal(isTawkLauncherElement(openChatModal, { width: 375, height: 640 }, "fixed"), null);
  assert.equal(isTawkLauncherElement(staticIframe, { width: 64, height: 64 }, "static"), null);
});

test("syncTawkMobileLauncherPosition docks compact launcher at 12px/84px with scale(0.75), hides on hidden screens/popups, and restores on maximize/desktop", () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevHTMLElement = (globalThis as Record<string, unknown>).HTMLElement;

  const bubble = createMockElement({
    width: 64,
    height: 64,
    position: "fixed",
    bottom: "20px",
    right: "20px"
  });
  const badge = createMockElement({
    width: 24,
    height: 24,
    position: "fixed",
    bottom: "64px",
    right: "18px"
  });
  const greetingPopup = createMockElement({
    width: 240,
    height: 76,
    position: "fixed",
    bottom: "96px",
    right: "20px"
  });
  const openModal = createMockElement({
    width: 390,
    height: 680,
    position: "fixed",
    bottom: "0px",
    right: "0px"
  });

  // Match instanceof HTMLElement checks
  (globalThis as Record<string, unknown>).HTMLElement = Object;

  (globalThis as Record<string, unknown>).window = {
    innerWidth: 390,
    getComputedStyle(el: HTMLElement & { _computedPosition?: string }) {
      const bottomVal = el.style.getPropertyValue("bottom") || "20px";
      const rightVal = el.style.getPropertyValue("right") || "20px";
      return {
        position: el._computedPosition || "fixed",
        bottom: bottomVal,
        right: rightVal
      };
    }
  };

  const mockDoc = {
    body: {},
    querySelectorAll(selector: string) {
      if (selector === 'iframe[title="chat widget"]') return [bubble, openModal];
      if (selector === ".widget-visible iframe") return [badge];
      if (selector === 'iframe[title*="bubble" i]') return [greetingPopup];
      return [];
    }
  } as unknown as Document;

  try {
    // 1. Mobile with bottom nav active -> docks at right: 12px, bottom +84px, scales to 0.75, and suppresses greeting popup
    const moved = syncTawkMobileLauncherPosition(
      { isMobileNavVisible: true, isChatMaximized: false, isQuickSheetOpen: false },
      mockDoc
    );
    assert.equal(moved, 3);
    assert.equal(bubble.style.getPropertyValue("bottom"), TAWK_MOBILE_BOTTOM_OFFSET_CSS);
    assert.equal(bubble.style.getPropertyValue("right"), TAWK_MOBILE_RIGHT_OFFSET_CSS);
    assert.equal(bubble.style.getPropertyValue("transform"), TAWK_MOBILE_BUBBLE_TRANSFORM);
    assert.equal(bubble.style.getPropertyValue("transition"), TAWK_MOBILE_TRANSITION);
    assert.equal(badge.style.getPropertyValue("bottom"), TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS);
    assert.equal(badge.style.getPropertyValue("transform"), TAWK_MOBILE_BADGE_TRANSFORM);
    assert.equal(greetingPopup.style.getPropertyValue("opacity"), "0");
    assert.equal(greetingPopup.style.getPropertyValue("visibility"), "hidden");
    assert.equal(openModal.style.getPropertyValue("bottom"), "0px");

    // 2. Chat maximized on mobile -> restores bubble inline styles so chat modal renders unobstructed
    syncTawkMobileLauncherPosition(
      { isMobileNavVisible: true, isChatMaximized: true, isQuickSheetOpen: false },
      mockDoc
    );
    assert.equal(bubble.style.getPropertyValue("bottom"), "20px");
    assert.equal(bubble.style.getPropertyValue("right"), "20px");
    assert.equal(bubble.style.getPropertyValue("transform"), "");

    // 3. Chat minimized on mobile -> returns smoothly to compact corner dock
    syncTawkMobileLauncherPosition(
      { isMobileNavVisible: true, isChatMaximized: false, isQuickSheetOpen: false },
      mockDoc
    );
    assert.equal(bubble.style.getPropertyValue("transform"), TAWK_MOBILE_BUBBLE_TRANSFORM);
    assert.equal(bubble.style.getPropertyValue("right"), TAWK_MOBILE_RIGHT_OFFSET_CSS);

    // 4. Hidden screen (Auth / Live Cardio / Workout Focus) -> hides bubble cleanly
    syncTawkMobileLauncherPosition(
      { isMobileNavVisible: false, isChatMaximized: false, isHiddenScreen: true },
      mockDoc
    );
    assert.equal(bubble.style.getPropertyValue("opacity"), "0");
    assert.equal(bubble.style.getPropertyValue("pointer-events"), "none");
    assert.equal(bubble.style.getPropertyValue("visibility"), "hidden");

    // 5. Hidden screen cleared -> restores visibility while keeping corner-docked offset
    syncTawkMobileLauncherPosition(
      { isMobileNavVisible: true, isChatMaximized: false, isHiddenScreen: false },
      mockDoc
    );
    assert.equal(bubble.style.getPropertyValue("opacity"), "");
    assert.equal(bubble.style.getPropertyValue("bottom"), TAWK_MOBILE_BOTTOM_OFFSET_CSS);

    // 6. Desktop viewport (>= 768px) -> restores normal floating launcher position
    syncTawkMobileLauncherPosition(
      { isMobileNavVisible: false, isChatMaximized: false, viewportWidth: 1024 },
      mockDoc
    );
    assert.equal(bubble.style.getPropertyValue("bottom"), "20px");
    assert.equal(bubble.style.getPropertyValue("right"), "20px");
    assert.equal(bubble.style.getPropertyValue("transform"), "");
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).HTMLElement = prevHTMLElement;
  }
});

test("index.html sets Tawk_API.customStyle mobile xOffset=12 and yOffset=84 to dock cleanly above bottom nav", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  assert.match(html, /Tawk_API\.customStyle/);
  assert.match(html, /mobile:\s*\{[\s\S]*xOffset:\s*12[\s\S]*yOffset:\s*84/);
});

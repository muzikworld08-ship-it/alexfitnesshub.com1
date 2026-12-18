export const TAWK_UNREAD_EVENT = "afh:tawk-unread";

export interface TawkWindowApi {
  hideWidget?: () => void;
  showWidget?: () => void;
  maximize?: () => void;
  minimize?: () => void;
  isChatMaximized?: () => boolean;
  onLoad?: () => void;
  onStatusChange?: (status: string) => void;
  onChatMaximized?: () => void;
  onChatMinimized?: () => void;
  onChatHidden?: () => void;
  onUnreadCountChanged?: (unreadCount: number) => void;
}

type TawkWin = Window & {
  Tawk_API?: TawkWindowApi;
  __afhLoadTawk?: () => void;
  __AFH_TAWK_OPEN?: boolean;
};

function getTawkApi(): TawkWindowApi | null {
  if (typeof window === "undefined") return null;
  const win = window as TawkWin;
  win.Tawk_API = win.Tawk_API || {};
  return win.Tawk_API;
}

function isChatOpen(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as TawkWin;
  if (win.__AFH_TAWK_OPEN) return true;
  try {
    return Boolean(win.Tawk_API?.isChatMaximized?.());
  } catch {
    return false;
  }
}

function isLauncherBubbleElement(el: HTMLElement): boolean {
  const id = (el.id || "").toLowerCase();
  const cls = typeof el.className === "string" ? el.className.toLowerCase() : "";
  if (cls.includes("tawk-min-container") || cls.includes("tawk-bubble-container")) {
    return true;
  }
  const hasTawkIframe =
    el.tagName === "IFRAME"
      ? ((el.getAttribute("title") || "").toLowerCase().includes("chat") ||
          (el.getAttribute("src") || "").toLowerCase().includes("tawk"))
      : Boolean(el.querySelector?.('iframe[src*="tawk"], iframe[title*="chat" i]'));

  if (!hasTawkIframe && !id.includes("tawk")) {
    return false;
  }

  // Never hide an active, full-sized maximized chat window container (> 160px wide & > 180px tall)
  if (typeof el.getBoundingClientRect === "function") {
    const rect = el.getBoundingClientRect();
    if (rect.width > 160 && rect.height > 180) {
      return false;
    }
  }
  return true;
}

export function enforceHiddenLauncherDomNodes(): void {
  if (typeof document === "undefined" || !document.body) return;
  const open = isChatOpen();
  document.body.setAttribute("data-afh-tawk-open", open ? "true" : "false");

  const candidates = document.body.querySelectorAll<HTMLElement>(
    '.tawk-min-container, .tawk-bubble-container, [id*="tawk"], body > div iframe[title*="chat" i]'
  );

  candidates.forEach((node) => {
    const target =
      node.tagName === "IFRAME" && node.parentElement && node.parentElement !== document.body
        ? node.parentElement
        : node;

    if (open) {
      if (target.dataset.afhHiddenLauncher === "1") {
        target.style.removeProperty("display");
        target.style.removeProperty("visibility");
        target.style.removeProperty("opacity");
        target.style.removeProperty("pointer-events");
        delete target.dataset.afhHiddenLauncher;
      }
      return;
    }

    if (isLauncherBubbleElement(target)) {
      target.dataset.afhHiddenLauncher = "1";
      target.style.setProperty("display", "none", "important");
      target.style.setProperty("visibility", "hidden", "important");
      target.style.setProperty("opacity", "0", "important");
      target.style.setProperty("pointer-events", "none", "important");
    }
  });
}

export function hideDefaultTawkLauncher(): void {
  const api = getTawkApi();
  if (!api) return;
  try {
    const maximized = typeof api.isChatMaximized === "function" ? Boolean(api.isChatMaximized()) : false;
    if (!maximized) {
      if (typeof window !== "undefined") {
        (window as TawkWin).__AFH_TAWK_OPEN = false;
      }
      api.hideWidget?.();
      enforceHiddenLauncherDomNodes();
    }
  } catch {
    // Ignore third-party Tawk errors
  }
}

export function openTawkSupportChat(): void {
  if (typeof window === "undefined") return;
  const win = window as TawkWin;
  win.__AFH_TAWK_OPEN = true;
  if (typeof document !== "undefined" && document.body) {
    document.body.setAttribute("data-afh-tawk-open", "true");
  }
  enforceHiddenLauncherDomNodes();

  const tryOpen = () => {
    const api = getTawkApi();
    if (!api) return;
    try {
      api.showWidget?.();
      api.maximize?.();
    } catch {}
  };

  if (typeof win.__afhLoadTawk === "function") {
    win.__afhLoadTawk();
  }
  const api = getTawkApi();
  if (!api) return;
  try {
    api.showWidget?.();
    api.maximize?.();
  } catch {
    const prevOnLoad = api.onLoad;
    api.onLoad = () => {
      if (typeof prevOnLoad === "function") prevOnLoad();
      win.__AFH_TAWK_OPEN = true;
      if (typeof document !== "undefined" && document.body) {
        document.body.setAttribute("data-afh-tawk-open", "true");
      }
      enforceHiddenLauncherDomNodes();
      tryOpen();
    };
  }
}

export function setupTawkHiddenBubbleHooks(): () => void {
  if (typeof window === "undefined") return () => {};
  const win = window as TawkWin;
  const api = getTawkApi();
  if (!api) return () => {};

  const prevOnLoad = api.onLoad;
  const prevOnStatus = api.onStatusChange;
  const prevOnMax = api.onChatMaximized;
  const prevOnMin = api.onChatMinimized;
  const prevOnHidden = api.onChatHidden;
  const prevOnUnread = api.onUnreadCountChanged;

  const hideNow = () => {
    win.__AFH_TAWK_OPEN = false;
    try {
      api.hideWidget?.();
    } catch {}
    enforceHiddenLauncherDomNodes();
  };

  const handleLoad = () => {
    if (typeof prevOnLoad === "function") prevOnLoad();
    if (win.__AFH_TAWK_OPEN) {
      try {
        api.showWidget?.();
        api.maximize?.();
      } catch {}
    } else {
      hideNow();
    }
  };

  const handleStatusChange = (status: string) => {
    if (typeof prevOnStatus === "function") prevOnStatus(status);
    if (!isChatOpen()) {
      hideNow();
    }
  };

  const handleMax = () => {
    win.__AFH_TAWK_OPEN = true;
    if (typeof prevOnMax === "function") prevOnMax();
    enforceHiddenLauncherDomNodes();
  };

  const handleMin = () => {
    if (typeof prevOnMin === "function") prevOnMin();
    hideNow();
  };

  const handleHidden = () => {
    if (typeof prevOnHidden === "function") prevOnHidden();
    hideNow();
  };

  const handleUnread = (unreadCount: number) => {
    if (typeof prevOnUnread === "function") prevOnUnread(unreadCount);
    try {
      window.dispatchEvent(
        new CustomEvent(TAWK_UNREAD_EVENT, { detail: { count: Number(unreadCount) || 0 } })
      );
    } catch {}
  };

  api.onLoad = handleLoad;
  api.onStatusChange = handleStatusChange;
  api.onChatMaximized = handleMax;
  api.onChatMinimized = handleMin;
  api.onChatHidden = handleHidden;
  api.onUnreadCountChanged = handleUnread;

  hideDefaultTawkLauncher();

  return () => {
    if (api.onLoad === handleLoad) api.onLoad = prevOnLoad;
    if (api.onStatusChange === handleStatusChange) api.onStatusChange = prevOnStatus;
    if (api.onChatMaximized === handleMax) api.onChatMaximized = prevOnMax;
    if (api.onChatMinimized === handleMin) api.onChatMinimized = prevOnMin;
    if (api.onChatHidden === handleHidden) api.onChatHidden = prevOnHidden;
    if (api.onUnreadCountChanged === handleUnread) api.onUnreadCountChanged = prevOnUnread;
  };
}

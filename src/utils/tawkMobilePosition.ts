export const TAWK_UNREAD_EVENT = "afh:tawk-unread";

export interface TawkWindowApi {
  hideWidget?: () => void;
  showWidget?: () => void;
  maximize?: () => void;
  minimize?: () => void;
  isChatMaximized?: () => boolean;
  onLoad?: () => void;
  onChatMaximized?: () => void;
  onChatMinimized?: () => void;
  onChatHidden?: () => void;
  onUnreadCountChanged?: (unreadCount: number) => void;
}

function getTawkApi(): TawkWindowApi | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { Tawk_API?: TawkWindowApi };
  win.Tawk_API = win.Tawk_API || {};
  return win.Tawk_API;
}

export function hideDefaultTawkLauncher(): void {
  const api = getTawkApi();
  if (!api) return;
  try {
    const maximized = typeof api.isChatMaximized === "function" ? Boolean(api.isChatMaximized()) : false;
    if (!maximized) {
      api.hideWidget?.();
    }
  } catch {
    // Ignore third-party Tawk errors
  }
}

export function openTawkSupportChat(): void {
  if (typeof window === "undefined") return;
  const win = window as Window & {
    Tawk_API?: TawkWindowApi;
    __afhLoadTawk?: () => void;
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
    // Queue maximize after load if script just started loading
    const prevOnLoad = api.onLoad;
    api.onLoad = () => {
      if (typeof prevOnLoad === "function") prevOnLoad();
      try {
        api.showWidget?.();
        api.maximize?.();
      } catch {}
    };
  }
}

export function setupTawkHiddenBubbleHooks(): () => void {
  if (typeof window === "undefined") return () => {};
  const api = getTawkApi();
  if (!api) return () => {};

  const prevOnLoad = api.onLoad;
  const prevOnMin = api.onChatMinimized;
  const prevOnHidden = api.onChatHidden;
  const prevOnUnread = api.onUnreadCountChanged;

  const handleLoad = () => {
    if (typeof prevOnLoad === "function") prevOnLoad();
    try {
      api.hideWidget?.();
    } catch {}
  };

  const handleMin = () => {
    if (typeof prevOnMin === "function") prevOnMin();
    try {
      api.hideWidget?.();
    } catch {}
  };

  const handleHidden = () => {
    if (typeof prevOnHidden === "function") prevOnHidden();
    try {
      api.hideWidget?.();
    } catch {}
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
  api.onChatMinimized = handleMin;
  api.onChatHidden = handleHidden;
  api.onUnreadCountChanged = handleUnread;

  hideDefaultTawkLauncher();

  return () => {
    if (api.onLoad === handleLoad) api.onLoad = prevOnLoad;
    if (api.onChatMinimized === handleMin) api.onChatMinimized = prevOnMin;
    if (api.onChatHidden === handleHidden) api.onChatHidden = prevOnHidden;
    if (api.onUnreadCountChanged === handleUnread) api.onUnreadCountChanged = prevOnUnread;
  };
}

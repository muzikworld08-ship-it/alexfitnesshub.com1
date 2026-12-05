/**
 * Unified Paystack checkout launcher for Web, iOS Safari / standalone PWA,
 * embedded iframes, and Capacitor native iOS & Android apps.
 * Avoids window.open() popups; uses Capacitor Browser + deep-link return on native,
 * Paystack Inline JS v2 inside cross-origin iframes, and standard redirect navigation otherwise.
 */
import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import type { PluginListenerHandle } from "@capacitor/core";
import { isCapacitorNative } from "../platform/apiClient";

export interface PaystackLaunchOptions {
  authorizationUrl: string;
  accessCode?: string;
  reference: string;
  onSuccess?: (reference: string) => void;
  onCancel?: () => void;
}

function loadPaystackInlineScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as any).PaystackPop) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[src*="js.paystack.co"]') as HTMLScriptElement | null;
    if (existing) {
      const started = Date.now();
      const poll = setInterval(() => {
        if ((window as any).PaystackPop) {
          clearInterval(poll);
          resolve(true);
        } else if (Date.now() - started > 3000) {
          clearInterval(poll);
          resolve(false);
        }
      }, 100);
      return;
    }

    const s = document.createElement("script");
    s.async = true;
    s.src = "https://js.paystack.co/v2/inline.js";
    s.onload = () => resolve(Boolean((window as any).PaystackPop));
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(Boolean((window as any).PaystackPop)), 3500);
  });
}

async function launchNativePaystackBrowser(opts: PaystackLaunchOptions): Promise<void> {
  const { authorizationUrl, reference, onSuccess, onCancel } = opts;

  let settled = false;
  let browserHandle: PluginListenerHandle | null = null;
  let urlHandle: PluginListenerHandle | null = null;

  const cleanup = () => {
    browserHandle?.remove().catch(() => {});
    urlHandle?.remove().catch(() => {});
    browserHandle = null;
    urlHandle = null;
  };

  urlHandle = await CapApp.addListener("appUrlOpen", async ({ url }) => {
    if (!url || settled) return;
    try {
      const parsed = new URL(url);
      const callbackRef = parsed.searchParams.get("reference") || parsed.searchParams.get("trxref") || reference;
      if (url.includes("payment/cancel")) {
        settled = true;
        cleanup();
        await Browser.close().catch(() => {});
        onCancel?.();
        return;
      }
      if (url.includes("payment/success") || parsed.searchParams.has("reference") || parsed.searchParams.has("trxref")) {
        settled = true;
        cleanup();
        await Browser.close().catch(() => {});
        onSuccess?.(callbackRef);
      }
    } catch {
      // Ignore unrelated URL opens
    }
  });

  browserHandle = await Browser.addListener("browserFinished", () => {
    if (settled) return;
    settled = true;
    cleanup();
    // Re-check authoritative transaction status on the server if user closed SFSafariViewController / Custom Tab
    if (onSuccess) {
      onSuccess(reference);
    } else {
      onCancel?.();
    }
  });

  await Browser.open({
    url: authorizationUrl,
    toolbarColor: "#FFFFFF",
    presentationStyle: "popover"
  });
}

export async function launchPaystackCheckout(opts: PaystackLaunchOptions): Promise<void> {
  const { authorizationUrl, accessCode, reference, onSuccess, onCancel } = opts;
  if (typeof window === "undefined") return;

  // Native Capacitor iOS / Android: open checkout inside SFSafariViewController / Chrome Custom Tabs
  // so the WebView never navigates away from capacitor://localhost.
  if (isCapacitorNative()) {
    await launchNativePaystackBrowser(opts);
    return;
  }

  const isInsideIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  // Inside an iframe, checkout.paystack.com rejects X-Frame-Options if navigated directly.
  // Use PaystackPop.resumeTransaction(accessCode) so payment completes cleanly inline!
  if (isInsideIframe && accessCode) {
    const ready = await loadPaystackInlineScript();
    const PaystackPopCtor = (window as any).PaystackPop;
    if (ready && typeof PaystackPopCtor === "function") {
      try {
        const popup = new PaystackPopCtor();
        if (typeof popup.resumeTransaction === "function") {
          popup.resumeTransaction(accessCode, {
            onSuccess: (trx: any) => {
              const verifiedRef = trx?.reference || trx?.trxref || reference;
              if (onSuccess) onSuccess(verifiedRef);
            },
            onCancel: () => {
              if (onCancel) onCancel();
            }
          });
          return;
        }
      } catch (err) {
        console.warn("[PaystackCheckout] Inline resumeTransaction fallback to redirect:", err);
      }
    }
  }

  // Standard Safari / iOS PWA / Desktop / Android browser navigation
  window.location.assign(authorizationUrl);
}

/**
 * Unified Paystack checkout launcher for Web, iOS Safari / standalone PWA, and embedded iframes.
 * Avoids window.open() popups; uses Paystack Inline JS v2 inside cross-origin iframes when available,
 * and standard top-window redirect navigation otherwise.
 */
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

export async function launchPaystackCheckout(opts: PaystackLaunchOptions): Promise<void> {
  const { authorizationUrl, accessCode, reference, onSuccess, onCancel } = opts;
  if (typeof window === "undefined") return;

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

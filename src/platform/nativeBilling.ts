/**
 * Native App Store (StoreKit 2) & Google Play Billing Service via @revenuecat/purchases-capacitor.
 * Handles localized store pricing, native checkout sheets, and mandatory Restore Purchases
 * inside iOS/Android Capacitor builds while cleanly no-oping on Web/PWA.
 */
import { Purchases, LOG_LEVEL, type PurchasesPackage } from "@revenuecat/purchases-capacitor";
import { getNativePlatform, isCapacitorNative } from "./apiClient";

export type NativeBillingPlan = "monthly" | "multi" | "yearly";

export interface NativeOfferingPackageInfo {
  plan: NativeBillingPlan;
  identifier: string;
  productIdentifier: string;
  priceString: string;
  title: string;
  description: string;
  rawPackage: PurchasesPackage;
}

export interface NativePurchaseAttemptResult {
  cancelled: boolean;
  plan: NativeBillingPlan;
  productIdentifier?: string;
  expirationDate?: string | null;
  hasActiveEntitlement: boolean;
}

const DEFAULT_ENTITLEMENT_ID =
  ((typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_REVENUECAT_ENTITLEMENT_ID) || "premium")
    .trim();

export const NATIVE_PRODUCT_IDS: Record<NativeBillingPlan, string> = {
  monthly: "afh_premium_monthly",
  multi: "afh_premium_quarterly",
  yearly: "afh_premium_annual"
};

let configuredForUserId: string | null = null;
let isConfigured = false;

function getPlatformRevenueCatApiKey(): string {
  if (!isCapacitorNative() || typeof import.meta === "undefined") return "";
  const env = (import.meta as any).env || {};
  const platform = getNativePlatform();
  if (platform === "ios") {
    return String(env.VITE_REVENUECAT_IOS_KEY || "").trim();
  }
  if (platform === "android") {
    return String(env.VITE_REVENUECAT_ANDROID_KEY || "").trim();
  }
  return "";
}

export function isNativeIapConfigured(): boolean {
  return isCapacitorNative() && Boolean(getPlatformRevenueCatApiKey());
}

export async function initializeNativeBilling(firebaseUid?: string | null): Promise<boolean> {
  if (!isNativeIapConfigured()) return false;

  const apiKey = getPlatformRevenueCatApiKey();
  const cleanUid = firebaseUid ? String(firebaseUid).trim() : null;

  try {
    if (!isConfigured) {
      await Purchases.setLogLevel({ level: LOG_LEVEL.WARN }).catch(() => {});
      await Purchases.configure({
        apiKey,
        ...(cleanUid ? { appUserID: cleanUid } : {})
      });
      isConfigured = true;
      configuredForUserId = cleanUid;
      return true;
    }

    if (cleanUid && cleanUid !== configuredForUserId) {
      await Purchases.logIn({ appUserID: cleanUid });
      configuredForUserId = cleanUid;
    }
    return true;
  } catch (err) {
    console.warn("[NativeBilling] Initialization notice:", err);
    return false;
  }
}

function mapPackageToPlan(pkg: PurchasesPackage): NativeBillingPlan | null {
  const pkgType = String((pkg as any).packageType || "").toUpperCase();
  const pkgId = String(pkg.identifier || "").toLowerCase();
  const prodId = String(pkg.product?.identifier || "").toLowerCase();

  if (pkgType === "ANNUAL" || pkgId.includes("annual") || prodId === NATIVE_PRODUCT_IDS.yearly) {
    return "yearly";
  }
  if (
    pkgType === "THREE_MONTH" ||
    pkgType === "SIX_MONTH" ||
    pkgId.includes("three") ||
    pkgId.includes("quarter") ||
    prodId === NATIVE_PRODUCT_IDS.multi
  ) {
    return "multi";
  }
  if (pkgType === "MONTHLY" || pkgId.includes("month") || prodId === NATIVE_PRODUCT_IDS.monthly) {
    return "monthly";
  }
  return null;
}

export async function getNativeStoreOfferings(
  firebaseUid?: string | null
): Promise<Partial<Record<NativeBillingPlan, NativeOfferingPackageInfo>>> {
  const ready = await initializeNativeBilling(firebaseUid);
  if (!ready) return {};

  try {
    const offerings = await Purchases.getOfferings();
    const available = offerings?.current?.availablePackages || [];
    const mapped: Partial<Record<NativeBillingPlan, NativeOfferingPackageInfo>> = {};

    for (const pkg of available) {
      const plan = mapPackageToPlan(pkg);
      if (!plan || mapped[plan]) continue;
      mapped[plan] = {
        plan,
        identifier: pkg.identifier,
        productIdentifier: pkg.product.identifier,
        priceString: pkg.product.priceString,
        title: pkg.product.title,
        description: pkg.product.description,
        rawPackage: pkg
      };
    }

    return mapped;
  } catch (err) {
    console.warn("[NativeBilling] Unable to fetch store offerings:", err);
    return {};
  }
}

export async function purchaseNativePlan(
  plan: NativeBillingPlan,
  firebaseUid?: string | null
): Promise<NativePurchaseAttemptResult> {
  const ready = await initializeNativeBilling(firebaseUid);
  if (!ready) {
    throw new Error("App Store / Google Play in-app billing key is not configured for this build.");
  }

  const offeringsMap = await getNativeStoreOfferings(firebaseUid);
  const pkgInfo = offeringsMap[plan];
  if (!pkgInfo) {
    throw new Error(
      `Store product for the ${plan} membership tier was not found in the current App Store / Google Play offering.`
    );
  }

  try {
    const result = await Purchases.purchasePackage({ aPackage: pkgInfo.rawPackage });
    const entitlement = result?.customerInfo?.entitlements?.active?.[DEFAULT_ENTITLEMENT_ID];
    return {
      cancelled: false,
      plan,
      productIdentifier: result?.productIdentifier || pkgInfo.productIdentifier,
      expirationDate: entitlement?.expirationDate || null,
      hasActiveEntitlement: Boolean(entitlement?.isActive)
    };
  } catch (err: any) {
    if (err?.userCancelled === true || err?.code === "1" || err?.code === 1) {
      return {
        cancelled: true,
        plan,
        hasActiveEntitlement: false
      };
    }
    throw err;
  }
}

export async function restoreNativeIapPurchases(
  firebaseUid?: string | null
): Promise<{ hasActiveEntitlement: boolean; productIdentifier?: string; expirationDate?: string | null }> {
  const ready = await initializeNativeBilling(firebaseUid);
  if (!ready) {
    throw new Error("App Store / Google Play in-app billing key is not configured for this build.");
  }

  const { customerInfo } = await Purchases.restorePurchases();
  const entitlement = customerInfo?.entitlements?.active?.[DEFAULT_ENTITLEMENT_ID];
  return {
    hasActiveEntitlement: Boolean(entitlement?.isActive),
    productIdentifier: entitlement?.productIdentifier,
    expirationDate: entitlement?.expirationDate || null
  };
}

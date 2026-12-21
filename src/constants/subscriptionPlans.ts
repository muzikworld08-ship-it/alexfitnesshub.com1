export const SUBSCRIPTION_PLAN_DURATIONS = [2, 3, 4, 5, 6, 12] as const;

export type SubscriptionDurationMonths = (typeof SUBSCRIPTION_PLAN_DURATIONS)[number];

export type SubscriptionPricingMap = Record<SubscriptionDurationMonths, number>;

export const DEFAULT_SUBSCRIPTION_PRICING_NGN: SubscriptionPricingMap = {
  2: 2499,
  3: 3499,
  4: 4499,
  5: 5299,
  6: 5999,
  12: 9999
};

export function normalizeSubscriptionPricing(
  raw: unknown
): SubscriptionPricingMap {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const result: SubscriptionPricingMap = { ...DEFAULT_SUBSCRIPTION_PRICING_NGN };

  for (const months of SUBSCRIPTION_PLAN_DURATIONS) {
    const val = Number(source[String(months)] ?? source[months]);
    if (Number.isFinite(val) && val >= 500 && val <= 10_000_000) {
      result[months] = Math.round(val);
    }
  }

  return result;
}

export function getSubscriptionPlanAmountNGN(
  plan: string,
  months?: number,
  pricing: SubscriptionPricingMap = DEFAULT_SUBSCRIPTION_PRICING_NGN
): number {
  const cleanPlan = String(plan || "multi").toLowerCase().trim();
  const normalized = normalizeSubscriptionPricing(pricing);

  if (cleanPlan === "yearly" || cleanPlan === "annual" || Number(months) === 12) {
    return normalized[12];
  }

  const numMonths = Number(months);
  if (
    numMonths === 2 ||
    numMonths === 3 ||
    numMonths === 4 ||
    numMonths === 5 ||
    numMonths === 6 ||
    numMonths === 12
  ) {
    return normalized[numMonths];
  }

  if (cleanPlan === "monthly" || numMonths === 1) {
    return Math.max(500, Math.round(normalized[2] / 2));
  }

  return normalized[3];
}

export function getMonthlyEquivalentNGN(amount: number, months: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(months) || months <= 0) return 0;
  return Math.round(amount / months);
}

export function getSavingsVsBaseRateNGN(
  months: SubscriptionDurationMonths,
  pricing: SubscriptionPricingMap
): { saved: number; pct: number } {
  if (months <= 2) return { saved: 0, pct: 0 };
  const baseMonthly = pricing[2] / 2;
  const undiscounted = Math.round(baseMonthly * months);
  const actual = pricing[months];
  const saved = Math.max(0, undiscounted - actual);
  const pct = undiscounted > 0 ? Math.round((saved / undiscounted) * 100) : 0;
  return { saved, pct };
}

export function formatNGN(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₦${safe.toLocaleString("en-NG")}`;
}

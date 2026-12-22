export const SUBSCRIPTION_PLAN_DURATIONS = [1, 2, 3, 4, 5, 6, 12] as const;

export type SubscriptionDurationMonths = (typeof SUBSCRIPTION_PLAN_DURATIONS)[number];

export type SubscriptionPricingMap = Record<SubscriptionDurationMonths, number>;

export const BASE_MONTHLY_PRICE_NGN = 9999;

export const SUBSCRIPTION_DISCOUNT_PCT: Record<SubscriptionDurationMonths, number> = {
  1: 0,
  2: 5,
  3: 0,
  4: 0,
  5: 0,
  6: 0,
  12: 10
};

function roundToKobo(amountNGN: number): number {
  return Math.round((Number(amountNGN) || 0) * 100) / 100;
}

export function buildPricingFromMonthlyRate(monthlyRateNGN: number = BASE_MONTHLY_PRICE_NGN): SubscriptionPricingMap {
  const safeMonthly = Math.max(500, roundToKobo(monthlyRateNGN));
  return {
    1: roundToKobo(safeMonthly * 1),
    2: roundToKobo(safeMonthly * 2 * (1 - SUBSCRIPTION_DISCOUNT_PCT[2] / 100)),
    3: roundToKobo(safeMonthly * 3),
    4: roundToKobo(safeMonthly * 4),
    5: roundToKobo(safeMonthly * 5),
    6: roundToKobo(safeMonthly * 6),
    12: roundToKobo(safeMonthly * 12 * (1 - SUBSCRIPTION_DISCOUNT_PCT[12] / 100))
  };
}

export const DEFAULT_SUBSCRIPTION_PRICING_NGN: SubscriptionPricingMap =
  buildPricingFromMonthlyRate(BASE_MONTHLY_PRICE_NGN);

export function normalizeSubscriptionPricing(
  raw: unknown
): SubscriptionPricingMap {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const result: SubscriptionPricingMap = { ...DEFAULT_SUBSCRIPTION_PRICING_NGN };

  for (const months of SUBSCRIPTION_PLAN_DURATIONS) {
    const val = Number(source[String(months)] ?? source[months]);
    if (Number.isFinite(val) && val >= 500 && val <= 10_000_000) {
      result[months] = roundToKobo(val);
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
    numMonths === 1 ||
    numMonths === 2 ||
    numMonths === 3 ||
    numMonths === 4 ||
    numMonths === 5 ||
    numMonths === 6 ||
    numMonths === 12
  ) {
    return normalized[numMonths];
  }

  if (cleanPlan === "monthly") {
    return normalized[1];
  }

  return normalized[3];
}

export function getSubscriptionPlanAmountKobo(
  plan: string,
  months?: number,
  pricing: SubscriptionPricingMap = DEFAULT_SUBSCRIPTION_PRICING_NGN
): number {
  return Math.round(getSubscriptionPlanAmountNGN(plan, months, pricing) * 100);
}

export function getMonthlyEquivalentNGN(amount: number, months: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(months) || months <= 0) return 0;
  return roundToKobo(amount / months);
}

export function getSubscriptionPricingBreakdown(
  months: SubscriptionDurationMonths,
  pricing: SubscriptionPricingMap = DEFAULT_SUBSCRIPTION_PRICING_NGN
): {
  months: SubscriptionDurationMonths;
  regularTotal: number;
  discountPct: number;
  saved: number;
  finalAmount: number;
  finalAmountKobo: number;
  monthlyEquivalent: number;
} {
  const normalized = normalizeSubscriptionPricing(pricing);
  const baseMonthly = normalized[1] || BASE_MONTHLY_PRICE_NGN;
  const regularTotal = roundToKobo(baseMonthly * months);
  const finalAmount = normalized[months];
  const saved = Math.max(0, roundToKobo(regularTotal - finalAmount));
  const discountPct =
    saved > 0 && regularTotal > 0 ? Math.round((saved / regularTotal) * 100) : 0;
  return {
    months,
    regularTotal,
    discountPct,
    saved,
    finalAmount,
    finalAmountKobo: Math.round(finalAmount * 100),
    monthlyEquivalent: getMonthlyEquivalentNGN(finalAmount, months)
  };
}

export function getSavingsVsBaseRateNGN(
  months: SubscriptionDurationMonths,
  pricing: SubscriptionPricingMap
): { saved: number; pct: number } {
  const breakdown = getSubscriptionPricingBreakdown(months, pricing);
  return { saved: breakdown.saved, pct: breakdown.discountPct };
}

export function formatNGN(amount: number): string {
  const safe = Number.isFinite(amount) ? roundToKobo(amount) : 0;
  const hasKobo = Math.abs(safe - Math.round(safe)) >= 0.005;
  return `₦${safe.toLocaleString("en-NG", {
    minimumFractionDigits: hasKobo ? 2 : 0,
    maximumFractionDigits: hasKobo ? 2 : 0
  })}`;
}

export const PLATFORM_FEE_RATE = 0.30; // Mandatory 30% Developer/Platform Commission
export const PLATFORM_FEE_PERCENT = 30;
export const NET_PAYOUT_PERCENT = 70;
export const ACTIVATION_FEE_NGN = 5000;
export const DEFAULT_COIN_CREATION_FEE_BNB = 0.015;

export function roundCurrency(value: number, decimals: number = 6): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

export interface FeeBreakdown {
  grossAmount: number;
  platformFee: number;
  developerCommission: number;
  netAmount: number;
  feeRate: number;
  feePercent: number;
}

export function calculateFeeBreakdown(
  grossAmountInput: number,
  feePercent: number = PLATFORM_FEE_PERCENT
): FeeBreakdown {
  const parsed = Number(feePercent);
  const pct = Number.isFinite(parsed) ? Math.max(0, Math.min(50, parsed)) : PLATFORM_FEE_PERCENT;
  const feeRate = pct / 100;
  const grossAmount = Math.max(0, roundCurrency(grossAmountInput, 8));
  const platformFee = roundCurrency(grossAmount * feeRate, 8);
  const netAmount = Math.max(0, roundCurrency(grossAmount - platformFee, 8));
  return {
    grossAmount,
    platformFee,
    developerCommission: platformFee,
    netAmount,
    feeRate,
    feePercent: pct,
  };
}

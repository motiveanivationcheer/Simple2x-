// Reusable safe number, currency, price, and bigint blockchain balance formatters.
// Guarantees Intl.NumberFormat / toLocaleString NEVER throw RangeError:
//   - minimumFractionDigits & maximumFractionDigits are always integers clamped safely
//   - maximumFractionDigits is never above 20 for Intl.NumberFormat (and strictly <= 100)
//   - minimumFractionDigits is never negative and never exceeds maximumFractionDigits
//   - large blockchain balances are formatted directly with bigint arithmetic

const INTL_MAX_FRACTION_DIGITS = 20;

export function clampFractionDigits(
  minDigits: number | undefined | null,
  maxDigits: number | undefined | null,
  hardCap: number = INTL_MAX_FRACTION_DIGITS
): { minimumFractionDigits: number; maximumFractionDigits: number } {
  const safeCap = Math.min(100, Math.max(0, Math.floor(Number.isFinite(hardCap) ? hardCap : INTL_MAX_FRACTION_DIGITS)));
  const rawMax = Number(maxDigits);
  const clampedMax = Number.isFinite(rawMax)
    ? Math.min(safeCap, Math.max(0, Math.floor(rawMax)))
    : Math.min(6, safeCap);
  const rawMin = Number(minDigits);
  const clampedMin = Number.isFinite(rawMin)
    ? Math.min(clampedMax, Math.max(0, Math.floor(rawMin)))
    : 0;
  return {
    minimumFractionDigits: clampedMin,
    maximumFractionDigits: clampedMax,
  };
}

/**
 * Normalizes a numeric or string value (including scientific notation like 1e-8)
 * into a clean decimal string suitable for viem's parseUnits().
 * Never throws on NaN, commas, negative signs, or excess fractional digits.
 */
export function toSafeDecimalString(
  val: number | string | bigint | null | undefined,
  tokenDecimals: number = 18
): string {
  const safeDec = Number.isFinite(Number(tokenDecimals))
    ? Math.min(78, Math.max(0, Math.floor(Number(tokenDecimals))))
    : 18;

  if (val === null || val === undefined) return '0';
  if (typeof val === 'bigint') {
    return val <= 0n ? '0' : val.toString();
  }

  let raw = String(val).replace(/,/g, '').trim();
  if (!raw || raw === '-' || raw === '+') return '0';

  // Expand scientific notation without losing precision when possible
  if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(raw)) {
    const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/);
    if (match) {
      const sign = match[1];
      if (sign === '-') return '0';
      const intPart = match[2];
      const fracPart = match[3] || '';
      const exp = parseInt(match[4], 10);
      const digits = intPart + fracPart;
      const pointPos = intPart.length + exp;
      if (pointPos <= 0) {
        raw = `0.${'0'.repeat(Math.min(100, -pointPos))}${digits}`;
      } else if (pointPos >= digits.length) {
        raw = `${digits}${'0'.repeat(Math.min(100, pointPos - digits.length))}`;
      } else {
        raw = `${digits.slice(0, pointPos)}.${digits.slice(pointPos)}`;
      }
    }
  }

  if (raw.startsWith('-')) return '0';
  raw = raw.replace(/^\+/, '').replace(/[^0-9.]/g, '');
  const parts = raw.split('.');
  const intStr = (parts[0] || '0').replace(/^0+(?=\d)/, '') || '0';
  if (safeDec === 0 || parts.length === 1) return intStr;

  const fracStr = (parts.slice(1).join('') || '').slice(0, safeDec).replace(/0+$/, '');
  return fracStr ? `${intStr}.${fracStr}` : intStr;
}

/**
 * Formats a raw blockchain bigint / integer string using exact bigint division.
 * Never converts huge uint256 balances into inaccurate JS floats, and never passes
 * token decimals directly to Intl.NumberFormat maximumFractionDigits.
 */
export function formatBigIntUnits(
  rawAmount: bigint | string | number | null | undefined,
  tokenDecimals: number = 18,
  maxDisplayDecimals: number = 6
): string {
  if (rawAmount === null || rawAmount === undefined) return '0';
  const safeTokenDec = Number.isFinite(Number(tokenDecimals))
    ? Math.min(78, Math.max(0, Math.floor(Number(tokenDecimals))))
    : 18;
  const displayDec = Math.min(18, Math.max(0, Math.floor(Number.isFinite(maxDisplayDecimals) ? maxDisplayDecimals : 6)));

  let rawBig: bigint;
  try {
    if (typeof rawAmount === 'bigint') {
      rawBig = rawAmount;
    } else if (typeof rawAmount === 'string' && /^-?\d+$/.test(rawAmount.trim())) {
      rawBig = BigInt(rawAmount.trim());
    } else if (typeof rawAmount === 'number' && Number.isInteger(rawAmount) && Number.isSafeInteger(rawAmount)) {
      rawBig = BigInt(rawAmount);
    } else {
      return formatNumberSafe(rawAmount, { minDigits: 0, maxDigits: displayDec });
    }
  } catch {
    return '0';
  }

  const neg = rawBig < 0n;
  const abs = neg ? -rawBig : rawBig;
  const base = 10n ** BigInt(safeTokenDec);
  const intPart = abs / base;
  const remPart = abs % base;

  const intFormatted = intPart.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (remPart === 0n || displayDec === 0) {
    return `${neg ? '-' : ''}${intFormatted}`;
  }

  const fracPadded = remPart.toString().padStart(safeTokenDec, '0');
  const fracTrimmed = fracPadded.slice(0, displayDec).replace(/0+$/, '');
  if (!fracTrimmed) {
    return `${neg ? '-' : ''}${intFormatted}`;
  }
  return `${neg ? '-' : ''}${intFormatted}.${fracTrimmed}`;
}

export function formatNumberSafe(
  amount: number | string | bigint | null | undefined,
  options?: { minDigits?: number; maxDigits?: number; useGrouping?: boolean }
): string {
  const { minimumFractionDigits, maximumFractionDigits } = clampFractionDigits(
    options?.minDigits ?? 0,
    options?.maxDigits ?? 6
  );

  if (typeof amount === 'bigint') {
    const str = amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return options?.useGrouping === false ? amount.toString() : str;
  }

  const num = Number(amount);
  if (!Number.isFinite(num)) return '0';

  // Extremely large values: avoid Intl precision issues or overflow strings
  if (Math.abs(num) >= 1e21) {
    return num.toExponential(Math.min(4, maximumFractionDigits));
  }

  try {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits,
      maximumFractionDigits,
      useGrouping: options?.useGrouping !== false,
    }).format(num);
  } catch {
    return num.toFixed(Math.min(maximumFractionDigits, 8));
  }
}

export function formatBnb(amount: number | string | bigint | null | undefined, maxDecimals: number = 6): string {
  const { maximumFractionDigits: safeMax } = clampFractionDigits(0, maxDecimals);
  const num = typeof amount === 'bigint' ? Number(amount) : Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;

  // Never let minimumFractionDigits exceed safeMax (fixes RangeError when maxDecimals < 4!)
  const desiredMin = safe > 0 && safe < 0.01 ? Math.min(6, safeMax) : Math.min(4, safeMax);
  const formatted = formatNumberSafe(safe, {
    minDigits: desiredMin,
    maxDigits: safeMax,
  });
  return `${formatted} BNB`;
}

export function formatUsd(amount: number | string | null | undefined, maxDecimals?: number): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  if (safe === 0) return '$0.00';

  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';

  // Handle very small token prices (e.g. meme coins at $0.000000042)
  if (abs > 0 && abs < 0.0001) {
    const cap = clampFractionDigits(0, maxDecimals ?? 10).maximumFractionDigits;
    if (abs < 1e-10) {
      return `${sign}$${abs.toExponential(2)}`;
    }
    return `${sign}$${formatNumberSafe(abs, { minDigits: Math.min(6, cap), maxDigits: Math.max(8, cap) })}`;
  }

  if (abs > 0 && abs < 0.01) {
    const cap = clampFractionDigits(0, maxDecimals ?? 6).maximumFractionDigits;
    return `${sign}$${formatNumberSafe(abs, { minDigits: Math.min(4, cap), maxDigits: cap })}`;
  }

  if (abs < 1) {
    const cap = clampFractionDigits(0, maxDecimals ?? 4).maximumFractionDigits;
    return `${sign}$${formatNumberSafe(abs, { minDigits: Math.min(2, cap), maxDigits: cap })}`;
  }

  const cap = clampFractionDigits(0, maxDecimals ?? 2).maximumFractionDigits;
  return `${sign}$${formatNumberSafe(abs, { minDigits: Math.min(2, cap), maxDigits: cap })}`;
}

export function formatCompactUsd(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num >= 1_000_000_000_000) return `$${formatNumberSafe(num / 1_000_000_000_000, { minDigits: 2, maxDigits: 2 })}T`;
  if (num >= 1_000_000_000) return `$${formatNumberSafe(num / 1_000_000_000, { minDigits: 2, maxDigits: 2 })}B`;
  if (num >= 1_000_000) return `$${formatNumberSafe(num / 1_000_000, { minDigits: 2, maxDigits: 2 })}M`;
  if (num >= 1_000) return `$${formatNumberSafe(num / 1_000, { minDigits: 2, maxDigits: 2 })}K`;
  return formatUsd(num);
}

export function formatTokenQty(
  amount: number | string | bigint | null | undefined,
  symbol?: string,
  maxDecimals?: number
): string {
  let formatted: string;
  if (typeof amount === 'bigint') {
    formatted = formatNumberSafe(amount, { minDigits: 0, maxDigits: 0 });
  } else {
    const num = Number(amount ?? 0);
    const safe = Number.isFinite(num) ? num : 0;
    const abs = Math.abs(safe);
    const autoMax = abs > 0 && abs < 0.0001 ? 10 : abs > 0 && abs < 1 ? 6 : 4;
    const { maximumFractionDigits } = clampFractionDigits(0, maxDecimals ?? autoMax);
    formatted = formatNumberSafe(safe, {
      minDigits: 0,
      maxDigits: maximumFractionDigits,
    });
  }
  return symbol ? `${formatted} ${symbol}` : formatted;
}

export function shortAddress(address?: string | null): string {
  if (!address) return 'Not Connected';
  const s = String(address).trim();
  if (s.length < 12) return s;
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

export function formatReceiptDate(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatFiat(amount: number | string | null | undefined, currency: string = 'NGN'): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const code = String(currency || 'NGN').toUpperCase();
  const symMap: Record<string, string> = {
    NGN: '₦',
    USD: '$',
    GBP: '£',
    EUR: '€',
    GHS: 'GH₵',
    ZAR: 'R',
    CAD: 'C$',
    KES: 'KSh ',
    INR: '₹',
    AUD: 'A$',
    JPY: '¥',
  };
  const prefix = symMap[code] || `${code} `;
  const decimals = code === 'JPY' || code === 'UGX' || code === 'RWF' ? 0 : 2;
  const { minimumFractionDigits, maximumFractionDigits } = clampFractionDigits(decimals, decimals);
  return `${prefix}${formatNumberSafe(safe, {
    minDigits: minimumFractionDigits,
    maxDigits: maximumFractionDigits,
  })}`;
}

export function formatNgn(amount: number | string | null | undefined): string {
  return formatFiat(amount, 'NGN');
}

// Legacy alias kept only for non-breaking imports during incremental view updates
export const formatNaira = formatBnb;

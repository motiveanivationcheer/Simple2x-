import { fetchLiveMarketPrices, roundBnb } from './bnb';
import { ACTIVATION_FEE_NGN } from '../utils/fees';

export interface CountryCurrencyInfo {
  code: string;
  name: string;
  currency: string;
  symbol: string;
}

export const SUPPORTED_COUNTRIES: CountryCurrencyInfo[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦' },
  { code: 'US', name: 'United States', currency: 'USD', symbol: '$' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', symbol: '£' },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: 'GH₵' },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR', symbol: 'R' },
  { code: 'CA', name: 'Canada', currency: 'CAD', symbol: 'C$' },
  { code: 'DE', name: 'Germany', currency: 'EUR', symbol: '€' },
  { code: 'FR', name: 'France', currency: 'EUR', symbol: '€' },
  { code: 'IT', name: 'Italy', currency: 'EUR', symbol: '€' },
  { code: 'ES', name: 'Spain', currency: 'EUR', symbol: '€' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', symbol: '€' },
  { code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh' },
  { code: 'UG', name: 'Uganda', currency: 'UGX', symbol: 'USh' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'FRw' },
  { code: 'EG', name: 'Egypt', currency: 'EGP', symbol: 'E£' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', symbol: 'AED ' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', symbol: 'SAR ' },
  { code: 'IN', name: 'India', currency: 'INR', symbol: '₹' },
  { code: 'AU', name: 'Australia', currency: 'AUD', symbol: 'A$' },
  { code: 'BR', name: 'Brazil', currency: 'BRL', symbol: 'R$' },
  { code: 'JP', name: 'Japan', currency: 'JPY', symbol: '¥' },
  { code: 'SG', name: 'Singapore', currency: 'SGD', symbol: 'S$' },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', symbol: 'CHF ' },
  { code: 'PH', name: 'Philippines', currency: 'PHP', symbol: '₱' },
  { code: 'PK', name: 'Pakistan', currency: 'PKR', symbol: 'Rs' },
  { code: 'MY', name: 'Malaysia', currency: 'MYR', symbol: 'RM' },
  { code: 'TR', name: 'Turkey', currency: 'TRY', symbol: '₺' },
  { code: 'MX', name: 'Mexico', currency: 'MXN', symbol: 'MX$' },
];

export function resolveCountryInfo(countryCodeOrName?: string | null): CountryCurrencyInfo {
  const q = String(countryCodeOrName || '').trim().toLowerCase();
  if (!q) return SUPPORTED_COUNTRIES[0];
  const found = SUPPORTED_COUNTRIES.find(
    (c) => c.code.toLowerCase() === q || c.name.toLowerCase() === q || c.currency.toLowerCase() === q
  );
  return found || SUPPORTED_COUNTRIES[0];
}

export interface FxRateSnapshot {
  baseCurrency: 'NGN';
  rates: Record<string, number>;
  bnbUsd: number;
  bnbNgn: number;
  source: string;
  fetchedAt: string;
}

let memoryFxCache: { snapshot: FxRateSnapshot; ts: number } | null = null;
const FX_TTL_MS = 180_000; // 3 minutes

async function fetchNgnRatesFromProviders(): Promise<{ rates: Record<string, number>; source: string } | null> {
  const endpoints = [
    { url: 'https://open.er-api.com/v6/latest/NGN', source: 'open.er-api.com' },
    { url: 'https://api.exchangerate-api.com/v4/latest/NGN', source: 'exchangerate-api.com' },
  ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(ep.url, { signal: controller.signal });
      if (!res.ok) continue;
      const data: any = await res.json();
      const rawRates = data?.rates;
      if (rawRates && typeof rawRates === 'object' && Number(rawRates.USD) > 0) {
        const clean: Record<string, number> = { NGN: 1 };
        for (const [k, v] of Object.entries(rawRates)) {
          const num = Number(v);
          if (Number.isFinite(num) && num > 0) {
            clean[k.toUpperCase()] = num;
          }
        }
        return { rates: clean, source: ep.source };
      }
    } catch {
      // Try fallback FX provider
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function getLiveFxSnapshot(db?: any): Promise<FxRateSnapshot> {
  const now = Date.now();
  if (memoryFxCache && now - memoryFxCache.ts < FX_TTL_MS) {
    return memoryFxCache.snapshot;
  }

  const [fxResult, cryptoPrices] = await Promise.all([
    fetchNgnRatesFromProviders(),
    fetchLiveMarketPrices(),
  ]);

  const bnbUsd = cryptoPrices.bnbUsd > 0 ? cryptoPrices.bnbUsd : 615;
  const nowIso = new Date().toISOString();

  if (fxResult && fxResult.rates.USD > 0) {
    const ngnToUsd = fxResult.rates.USD;
    const bnbNgn = Math.round((bnbUsd / ngnToUsd) * 100) / 100;
    const snapshot: FxRateSnapshot = {
      baseCurrency: 'NGN',
      rates: fxResult.rates,
      bnbUsd,
      bnbNgn,
      source: `${fxResult.source} + ${cryptoPrices.source}`,
      fetchedAt: nowIso,
    };
    memoryFxCache = { snapshot, ts: now };

    // Persist live rates into exchange_rates table
    if (db) {
      const tracked = Array.from(new Set(['NGN', ...SUPPORTED_COUNTRIES.map((c) => c.currency)]));
      for (const cur of tracked) {
        const rate = snapshot.rates[cur];
        if (!rate || !Number.isFinite(rate)) continue;
        await db
          .prepare(
            `INSERT INTO exchange_rates (id, base_currency, target_currency, rate, bnb_usd, bnb_ngn, source, fetched_at)
             VALUES (?, 'NGN', ?, ?, ?, ?, ?, ?)
             ON CONFLICT(base_currency, target_currency) DO UPDATE SET
               rate = excluded.rate,
               bnb_usd = excluded.bnb_usd,
               bnb_ngn = excluded.bnb_ngn,
               source = excluded.source,
               fetched_at = excluded.fetched_at`
          )
          .bind(`fx_NGN_${cur}`, cur, rate, bnbUsd, bnbNgn, snapshot.source, nowIso)
          .run()
          .catch(() => {});
      }
    }

    return snapshot;
  }

  // Fallback to most recently fetched database exchange_rates if upstream API is temporarily unreachable
  if (db) {
    const rows = await db
      .prepare('SELECT target_currency, rate, bnb_usd, bnb_ngn, source, fetched_at FROM exchange_rates WHERE base_currency = ?')
      .bind('NGN')
      .all()
      .catch(() => null);
    const list: any[] = rows?.results || [];
    if (list.length > 0) {
      const rates: Record<string, number> = { NGN: 1 };
      for (const r of list) {
        if (Number(r.rate) > 0) rates[String(r.target_currency).toUpperCase()] = Number(r.rate);
      }
      const ngnToUsd = rates.USD || 0.00062;
      const bnbNgn = Number(list[0]?.bnb_ngn) || Math.round((bnbUsd / ngnToUsd) * 100) / 100;
      const snapshot: FxRateSnapshot = {
        baseCurrency: 'NGN',
        rates,
        bnbUsd,
        bnbNgn,
        source: `${list[0]?.source || 'db_cached'} (cached)`,
        fetchedAt: list[0]?.fetched_at || nowIso,
      };
      memoryFxCache = { snapshot, ts: now - (FX_TTL_MS - 30_000) };
      return snapshot;
    }
  }

  throw new Error('Live foreign exchange rate feed is temporarily unavailable. Please retry in a moment.');
}

export async function convertNgnToLocalAndBnb(
  ngnAmount: number,
  targetCurrencyInput: string,
  db?: any
): Promise<{
  ngnAmount: number;
  localCurrency: string;
  localAmount: number;
  rateNgnToLocal: number;
  bnbAmount: number;
  bnbUsd: number;
  bnbNgn: number;
  source: string;
  fetchedAt: string;
}> {
  const snapshot = await getLiveFxSnapshot(db);
  const targetCurrency = String(targetCurrencyInput || 'NGN').trim().toUpperCase();
  const rate = snapshot.rates[targetCurrency] || snapshot.rates.USD || 1;
  const effectiveCurrency = snapshot.rates[targetCurrency] ? targetCurrency : 'USD';
  const cleanNgn = Math.max(0, Number(ngnAmount) || 0);
  const localAmount = Math.round(cleanNgn * rate * 100) / 100;
  const bnbAmount = snapshot.bnbNgn > 0 ? roundBnb(cleanNgn / snapshot.bnbNgn) : 0;

  return {
    ngnAmount: cleanNgn,
    localCurrency: effectiveCurrency,
    localAmount,
    rateNgnToLocal: rate,
    bnbAmount,
    bnbUsd: snapshot.bnbUsd,
    bnbNgn: snapshot.bnbNgn,
    source: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
  };
}

export async function getActivationQuote(countryOrCurrency?: string | null, db?: any) {
  const info = resolveCountryInfo(countryOrCurrency);
  const conv = await convertNgnToLocalAndBnb(ACTIVATION_FEE_NGN, info.currency, db);
  return {
    country: info,
    ...conv,
  };
}

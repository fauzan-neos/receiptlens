import type { FxConversion } from "./types.ts";

interface RateLookup {
  rate: number;
  rateDate: string;
  source: string;
  note?: string;
}

// ponytail: in-memory FX cache; swap for Redis if multi-instance scale matters
const rateCache = new Map<string, RateLookup>();

function isValidIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function roundMoney(amount: number, currency: string): number {
  const zeroDecimal = currency === "JPY" || currency === "IDR" || currency === "KRW" || currency === "VND";
  const factor = zeroDecimal ? 1 : 100;
  return Math.round(amount * factor) / factor;
}

async function fetchFrankfurter(
  date: string,
  from: string,
  to: string
): Promise<RateLookup | null> {
  const url = `https://api.frankfurter.dev/v1/${date}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const data = (await res.json()) as { date?: string; rates?: Record<string, number> };
  const rate = data.rates?.[to];
  if (typeof rate !== "number" || !Number.isFinite(rate)) return null;
  return {
    rate,
    rateDate: data.date ?? date,
    source: "Frankfurter (ECB)",
    note: data.date && data.date !== date ? `Nearest business day (${data.date})` : undefined,
  };
}

async function fetchCurrencyApiFallback(
  date: string,
  from: string,
  to: string
): Promise<RateLookup | null> {
  const lowerFrom = from.toLowerCase();
  const lowerTo = to.toLowerCase();
  const urls = [
    {
      url: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${lowerFrom}.json`,
      note: undefined,
    },
    {
      url: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${lowerFrom}.json`,
      note: `Historical date ${date} unavailable; used latest rate`,
    },
  ];

  for (const attempt of urls) {
    try {
      const res = await fetch(attempt.url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      const ratesMap = data[lowerFrom] as Record<string, number> | undefined;
      const rate = ratesMap?.[lowerTo];
      if (typeof rate === "number" && Number.isFinite(rate)) {
        return {
          rate,
          rateDate: typeof data.date === "string" ? data.date : date,
          source: "Currency API (jsDelivr)",
          note: attempt.note,
        };
      }
    } catch {
      // Try next fallback
    }
  }
  return null;
}

export async function lookupExchangeRate(
  date: string | null,
  fromCurrency: string | null,
  targetCurrency: string
): Promise<RateLookup | null> {
  if (!fromCurrency) return null;
  const from = fromCurrency.trim().toUpperCase();
  const to = targetCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;

  const today = new Date().toISOString().slice(0, 10);
  const queryDate = isValidIsoDate(date) ? (date > today ? today : date) : today;
  const dateNote = !isValidIsoDate(date)
    ? "Receipt date missing; used latest rate"
    : date > today
      ? "Future receipt date; used latest rate"
      : undefined;

  if (from === to) {
    return {
      rate: 1,
      rateDate: queryDate,
      source: "Same currency",
      note: dateNote,
    };
  }

  const cacheKey = `${queryDate}:${from}:${to}`;
  const cached = rateCache.get(cacheKey);
  if (cached) return cached;

  let result: RateLookup | null = null;
  try {
    result = await fetchFrankfurter(queryDate, from, to);
  } catch {
    result = null;
  }

  if (!result) {
    result = await fetchCurrencyApiFallback(queryDate, from, to);
  }

  if (result) {
    if (dateNote) {
      result = { ...result, note: result.note ? `${dateNote}; ${result.note}` : dateNote };
    }
    rateCache.set(cacheKey, result);
  }
  return result;
}

export async function convertReceiptAmounts(params: {
  date: string | null;
  currency: string | null;
  total: number | null;
  tax: number | null;
  targetCurrency: string;
}): Promise<FxConversion | null> {
  if (params.total === null || !params.currency) return null;
  const lookup = await lookupExchangeRate(params.date, params.currency, params.targetCurrency);
  if (!lookup) return null;

  const target = params.targetCurrency.trim().toUpperCase();
  return {
    targetCurrency: target,
    rate: lookup.rate,
    rateDate: lookup.rateDate,
    convertedTotal: roundMoney(params.total * lookup.rate, target),
    convertedTax:
      params.tax !== null ? roundMoney(params.tax * lookup.rate, target) : null,
    source: lookup.source,
    note: lookup.note,
  };
}

import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { computeFlags, getDuplicateCopyIds } from "./audit.ts";
import {
  CATEGORIES,
  type Category,
  type PolicyConfig,
  type QAResponse,
  type Receipt,
  type ReceiptExtraction,
} from "./types.ts";

const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const FALLBACK_MODELS = [PRIMARY_MODEL, "gemini-3.5-flash", "gemini-3.1-flash-lite"].filter(
  (m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx
);

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in environment variables");
  }
  return new GoogleGenAI({ apiKey });
}

async function withModelFallback<T>(fn: (model: string) => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (const model of FALLBACK_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await fn(model);
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const retryable = /429|503|404|RESOURCE_EXHAUSTED|UNAVAILABLE|NOT_FOUND|high demand|rate/i.test(
          msg
        );
        if (!retryable) throw err;
        // On 404 (deprecated/unavailable model), jump straight to next fallback model
        if (/404|NOT_FOUND/i.test(msg)) break;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
        }
      }
    }
  }
  throw lastError;
}

const extractionSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    merchant: { type: Type.STRING, nullable: true },
    date: {
      type: Type.STRING,
      nullable: true,
      description: "Receipt date in YYYY-MM-DD format, or null if unreadable/missing",
    },
    total: { type: Type.NUMBER, nullable: true },
    subtotal: { type: Type.NUMBER, nullable: true },
    tax: { type: Type.NUMBER, nullable: true },
    tip: {
      type: Type.NUMBER,
      nullable: true,
      description: "Printed tip, gratuity, or service charge if listed separately, else null",
    },
    currency: {
      type: Type.STRING,
      nullable: true,
      description: "3-letter ISO 4217 code e.g. USD, EUR, JPY, IDR, GBP, or null if unclear",
    },
    category: {
      type: Type.STRING,
      enum: [...CATEGORIES],
    },
    language: { type: Type.STRING, nullable: true },
    containsAlcohol: { type: Type.BOOLEAN },
    lineItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          amount: { type: Type.NUMBER, nullable: true },
        },
        required: ["description", "amount"],
      },
    },
    confidence: {
      type: Type.OBJECT,
      properties: {
        merchant: { type: Type.NUMBER },
        date: { type: Type.NUMBER },
        total: { type: Type.NUMBER },
        currency: { type: Type.NUMBER },
        tax: { type: Type.NUMBER },
        category: { type: Type.NUMBER },
      },
      required: ["merchant", "date", "total", "currency", "tax", "category"],
    },
    isUnreadable: { type: Type.BOOLEAN },
    unreadableReason: { type: Type.STRING, nullable: true },
  },
  required: [
    "merchant",
    "date",
    "total",
    "subtotal",
    "tax",
    "tip",
    "currency",
    "category",
    "language",
    "containsAlcohol",
    "lineItems",
    "confidence",
    "isUnreadable",
    "unreadableReason",
  ],
};

function clamp01(n: unknown): number {
  const num = typeof n === "number" && Number.isFinite(n) ? n : 0;
  return Math.max(0, Math.min(1, Math.round(num * 100) / 100));
}

export async function extractReceiptWithGemini(
  base64Data: string,
  mimeType: string,
  fileName: string
): Promise<ReceiptExtraction> {
  const ai = getClient();

  const prompt = [
    "Extract expense receipt data strictly from the attached image or PDF.",
    "STRICT GUARDRAILS:",
    "1. NEVER invent, guess, or hallucinate any number, date, or merchant name.",
    "2. If the image is blurry, heavily cropped, cut off, illegible, OR NOT a receipt/invoice (e.g., notes, random photo, diagram), set unreadable/missing fields to null, set their confidence to 0, and set isUnreadable=true with a clear unreadableReason (e.g., 'Not a receipt or invoice').",
    "3. Do NOT convert currencies. Return the exact printed currency as a 3-letter ISO 4217 code (e.g. USD, EUR, JPY, IDR, GBP, SGD, VND) and exact printed numbers. Watch for European comma decimals (14,50 = 14.50) vs Indonesian/Vietnamese dot thousands (1.250.000 = 1250000).",
    "4. Return date strictly as YYYY-MM-DD (convert localized dates like DD/MM/YYYY, DD.MM.YYYY, or Japanese dates carefully; if ambiguous or unreadable, return null). For non-Latin merchant names, include a readable Latin transliteration in parentheses if not printed.",
    "5. Extract visible line items as printed (include discounts/coupons as negative line items, put separate tip/gratuity/service charge in the tip field rather than lineItems, and do NOT fabricate line items to make totals match).",
    "6. Set containsAlcohol=true ONLY if alcoholic beverages (beer, wine, sake, spirits, cocktails) clearly appear.",
    "7. Score confidence honestly from 0.0 (unreadable/missing) to 1.0 (crystal clear). For missing/null fields, confidence MUST be 0.",
    `Source filename: ${fileName}`,
  ].join("\n");

  const response = await withModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { data: base64Data, mimeType } },
            { text: prompt },
          ],
        },
      ],
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: extractionSchema,
      },
    })
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Empty response from Gemini");
  }

  const parsed = JSON.parse(rawText) as Partial<ReceiptExtraction>;
  const category: Category = CATEGORIES.includes(parsed.category as Category)
    ? (parsed.category as Category)
    : "Other";

  const currency =
    typeof parsed.currency === "string" && /^[A-Za-z]{3}$/.test(parsed.currency.trim())
      ? parsed.currency.trim().toUpperCase()
      : null;

  const date =
    typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
      ? parsed.date.trim()
      : null;

  const total = typeof parsed.total === "number" && Number.isFinite(parsed.total) ? parsed.total : null;
  const subtotal = typeof parsed.subtotal === "number" && Number.isFinite(parsed.subtotal) ? parsed.subtotal : null;
  const tax = typeof parsed.tax === "number" && Number.isFinite(parsed.tax) ? parsed.tax : null;
  const tip = typeof parsed.tip === "number" && Number.isFinite(parsed.tip) ? parsed.tip : null;

  return {
    merchant: parsed.merchant?.trim() || null,
    date,
    total,
    subtotal,
    tax,
    tip,
    currency,
    category,
    language: parsed.language?.trim() || null,
    containsAlcohol: Boolean(parsed.containsAlcohol),
    lineItems: Array.isArray(parsed.lineItems)
      ? parsed.lineItems.map((item) => ({
          description: String(item.description ?? "").trim() || "Item",
          amount: typeof item.amount === "number" && Number.isFinite(item.amount) ? item.amount : null,
        }))
      : [],
    confidence: {
      merchant: parsed.merchant ? clamp01(parsed.confidence?.merchant) : 0,
      date: date ? clamp01(parsed.confidence?.date) : 0,
      total: total !== null ? clamp01(parsed.confidence?.total) : 0,
      currency: currency ? clamp01(parsed.confidence?.currency) : 0,
      tax: tax !== null ? clamp01(parsed.confidence?.tax) : 0,
      category: clamp01(parsed.confidence?.category ?? 0.8),
    },
    isUnreadable: Boolean(parsed.isUnreadable),
    unreadableReason: parsed.unreadableReason?.trim() || null,
  };
}

const qaSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    answer: { type: Type.STRING },
    citedReceiptIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    breakdown: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          receiptId: { type: Type.STRING },
          label: { type: Type.STRING },
          amount: { type: Type.STRING },
        },
        required: ["receiptId", "label", "amount"],
      },
    },
  },
  required: ["answer", "citedReceiptIds", "breakdown"],
};

const DEFAULT_POLICY: PolicyConfig = {
  enabled: true,
  maxMealAmount: 50,
  maxSingleExpense: 500,
  blockAlcohol: true,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function answerSpendingQuestion(
  question: string,
  receipts: Receipt[],
  targetCurrency: string,
  policy: PolicyConfig = DEFAULT_POLICY,
  excludeDuplicates = false
): Promise<QAResponse> {
  const ai = getClient();

  const duplicateCopyIds = excludeDuplicates ? getDuplicateCopyIds(receipts) : new Set<string>();
  const byCategory: Record<string, number> = {};
  const byMonth: Record<string, number> = {};
  const byCategoryAndMonth: Record<string, number> = {};
  const byPaidBy: Record<string, number> = {};
  const flaggedReceiptIds: string[] = [];
  let overallConvertedTotal = 0;

  const compactReceipts = receipts.map((r) => {
    const flags = computeFlags(r, receipts, policy);
    if (flags.length > 0) flaggedReceiptIds.push(r.id);

    const excludedAsDuplicate = duplicateCopyIds.has(r.id);
    const amt = r.fx?.convertedTotal ?? null;
    if (amt !== null && !excludedAsDuplicate) {
      overallConvertedTotal += amt;
      byCategory[r.category] = round2((byCategory[r.category] ?? 0) + amt);
      byPaidBy[r.paidBy] = round2((byPaidBy[r.paidBy] ?? 0) + amt);
      if (r.date && r.date.length >= 7) {
        const ym = r.date.slice(0, 7);
        byMonth[ym] = round2((byMonth[ym] ?? 0) + amt);
        const key = `${r.category}|${ym}`;
        byCategoryAndMonth[key] = round2((byCategoryAndMonth[key] ?? 0) + amt);
      }
    }

    return {
      id: r.id,
      fileName: r.fileName,
      merchant: r.merchant,
      date: r.date,
      category: r.category,
      originalTotal: r.total,
      originalCurrency: r.currency,
      convertedTotal: amt,
      targetCurrency: r.fx?.targetCurrency ?? targetCurrency,
      fxRate: r.fx?.rate ?? null,
      fxRateDate: r.fx?.rateDate ?? null,
      tax: r.tax,
      tip: r.tip ?? null,
      paidBy: r.paidBy,
      containsAlcohol: r.containsAlcohol,
      isUnreadable: r.isUnreadable,
      excludedAsDuplicate,
      flags: flags.map((f) => `${f.code}: ${f.message}`),
      lineItems: r.lineItems,
    };
  });

  const precomputedTotals = {
    targetCurrency,
    excludeDuplicates,
    excludedDuplicateIds: [...duplicateCopyIds],
    overallConvertedTotal: round2(overallConvertedTotal),
    byCategory,
    byMonth,
    byCategoryAndMonth,
    byPaidBy,
    flaggedReceiptIds,
  };

  const prompt = [
    `You are an expense report analyst. Answer the user's question ONLY using the receipts JSON and precomputedTotals below.`,
    `Target reporting currency: ${targetCurrency}.`,
    `STRICT RULES:`,
    `1. NEVER do mental addition when a matching sum is in precomputedTotals — copy the exact precomputed number verbatim.`,
    `2. Cite EVERY matching receipt ID (e.g. R-001) in citedReceiptIds and breakdown.`,
    excludeDuplicates
      ? `3. Duplicate copies are EXCLUDED from totals (excludedAsDuplicate=true): do NOT add their amounts into spending totals, and mention if duplicates were excluded.`
      : `3. Check the flags array when asked about issues, duplicates, mismatches, or policy violations.`,
    `4. Mention clearly if any receipts are unreadable/missing amounts or flagged as duplicates.`,
    `5. Never invent receipts or figures not present in the data. Keep the answer concise and exact.`,
    ``,
    `Precomputed Exact Totals (computed in code — trust these numbers):`,
    JSON.stringify(precomputedTotals, null, 2),
    ``,
    `Receipts JSON:`,
    JSON.stringify(compactReceipts, null, 2),
    ``,
    `User question: ${question}`,
  ].join("\n");

  const response = await withModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: qaSchema,
      },
    })
  );

  const rawText = response.text;
  if (!rawText) throw new Error("Empty Q&A response from Gemini");

  const parsed = JSON.parse(rawText) as QAResponse;
  const receiptMap = new Map(receipts.map((r) => [r.id, r]));
  const citedReceiptIds = [...new Set((parsed.citedReceiptIds ?? []).filter((id) => receiptMap.has(id)))];

  // Deterministic verification of the sum of all cited receipts (respecting excludeDuplicates)
  let sum = 0;
  let hasConverted = false;
  for (const id of citedReceiptIds) {
    if (duplicateCopyIds.has(id)) continue;
    const val = receiptMap.get(id)?.fx?.convertedTotal;
    if (typeof val === "number" && Number.isFinite(val)) {
      sum += val;
      hasConverted = true;
    }
  }

  return {
    answer: parsed.answer || "No answer generated.",
    citedReceiptIds,
    breakdown: (parsed.breakdown ?? []).filter((item) => receiptMap.has(item.receiptId)),
    verifiedCitedTotal: hasConverted ? round2(sum) : null,
  };
}

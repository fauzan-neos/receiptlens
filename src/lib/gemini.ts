import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { CATEGORIES, type Category, type QAResponse, type Receipt, type ReceiptExtraction } from "./types";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in environment variables");
  }
  return new GoogleGenAI({ apiKey });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|rate/i.test(msg);
      if (!retryable || attempt === maxAttempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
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
    "2. If the image is blurry, heavily cropped, cut off, or illegible, set unreadable fields to null, set their confidence to 0, and set isUnreadable=true with a short unreadableReason.",
    "3. Do NOT convert currencies. Return the exact printed currency as a 3-letter ISO 4217 code (e.g. USD, EUR, JPY, IDR, GBP, SGD) and exact printed numbers.",
    "4. Return date strictly as YYYY-MM-DD (convert localized dates like DD/MM/YYYY or Reiwa/Japanese dates carefully; if ambiguous or unreadable, return null).",
    "5. Extract visible line items as printed (do NOT fabricate line items to make totals match; preserve printed amounts faithfully so downstream code can detect math mismatches).",
    "6. Set containsAlcohol=true ONLY if alcoholic beverages (beer, wine, sake, spirits, cocktails) clearly appear.",
    "7. Score confidence honestly from 0.0 (unreadable/missing) to 1.0 (crystal clear). For missing/null fields, confidence MUST be 0.",
    `Source filename: ${fileName}`,
  ].join("\n");

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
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

  return {
    merchant: parsed.merchant?.trim() || null,
    date,
    total,
    subtotal,
    tax,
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

export async function answerSpendingQuestion(
  question: string,
  receipts: Receipt[],
  targetCurrency: string
): Promise<QAResponse> {
  const ai = getClient();

  const compactReceipts = receipts.map((r) => ({
    id: r.id,
    fileName: r.fileName,
    merchant: r.merchant,
    date: r.date,
    category: r.category,
    originalTotal: r.total,
    originalCurrency: r.currency,
    convertedTotal: r.fx?.convertedTotal ?? null,
    targetCurrency: r.fx?.targetCurrency ?? targetCurrency,
    fxRate: r.fx?.rate ?? null,
    fxRateDate: r.fx?.rateDate ?? null,
    tax: r.tax,
    paidBy: r.paidBy,
    containsAlcohol: r.containsAlcohol,
    isUnreadable: r.isUnreadable,
    lineItems: r.lineItems,
  }));

  const prompt = [
    `You are an expense report analyst. Answer the user's question ONLY using the receipts JSON below.`,
    `Target reporting currency: ${targetCurrency}.`,
    `Rules:`,
    `1. Cite every receipt ID (e.g. R-001) that backs up your answer in citedReceiptIds and breakdown.`,
    `2. Use the convertedTotal (${targetCurrency}) when summing across currencies, and note if any matching receipt is missing an amount or FX conversion.`,
    `3. Never invent receipts or figures not present in the data. If nothing matches, say so clearly.`,
    `4. Keep the answer concise, clear, and exact.`,
    ``,
    `Receipts JSON:`,
    JSON.stringify(compactReceipts, null, 2),
    ``,
    `User question: ${question}`,
  ].join("\n");

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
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
  const validIds = new Set(receipts.map((r) => r.id));

  return {
    answer: parsed.answer || "No answer generated.",
    citedReceiptIds: (parsed.citedReceiptIds ?? []).filter((id) => validIds.has(id)),
    breakdown: (parsed.breakdown ?? []).filter((item) => validIds.has(item.receiptId)),
  };
}

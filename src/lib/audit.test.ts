import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCsv, computeFlags, computeSplits, computeSummary } from "./audit.ts";
import { buildExpenseReportPdf } from "./pdf.ts";
import type { PolicyConfig, Receipt } from "./types.ts";

const basePolicy: PolicyConfig = {
  enabled: true,
  maxMealAmount: 50,
  maxSingleExpense: 500,
  blockAlcohol: true,
};

function makeReceipt(overrides: Partial<Receipt>): Receipt {
  return {
    id: "R-001",
    fileName: "sample.png",
    mimeType: "image/png",
    fileHash: "hash-1",
    merchant: "Ichiran Ramen",
    date: "2025-03-14",
    total: 2860,
    subtotal: 2600,
    tax: 260,
    currency: "JPY",
    category: "Meals",
    language: "Japanese",
    containsAlcohol: false,
    lineItems: [
      { description: "Ramen x2", amount: 2160 },
      { description: "Pudding", amount: 440 },
    ],
    confidence: {
      merchant: 0.95,
      date: 0.96,
      total: 0.98,
      currency: 0.99,
      tax: 0.9,
      category: 0.92,
    },
    isUnreadable: false,
    unreadableReason: null,
    fx: {
      targetCurrency: "USD",
      rate: 0.0067,
      rateDate: "2025-03-14",
      convertedTotal: 19.16,
      convertedTax: 1.74,
      source: "Frankfurter (ECB)",
    },
    paidBy: "Alice",
    userEditedFields: [],
    ...overrides,
  };
}

describe("ReceiptLens deterministic audit engine", () => {
  it("passes a clean tax-exclusive receipt with zero flags", () => {
    const r = makeReceipt({});
    assert.deepEqual(computeFlags(r, [r], basePolicy), []);
  });

  it("detects exact file duplicates and content duplicates", () => {
    const r1 = makeReceipt({ id: "R-001", fileHash: "same-hash" });
    const r2 = makeReceipt({ id: "R-002", fileHash: "same-hash" });
    const flags = computeFlags(r2, [r1, r2], basePolicy);
    assert.ok(flags.some((f) => f.code === "duplicate"));
  });

  it("detects line-item total mismatch", () => {
    const r = makeReceipt({
      total: 19.5,
      tax: 1.05,
      currency: "USD",
      lineItems: [
        { description: "Coffee", amount: 6.5 },
        { description: "Croissant", amount: 5.5 },
      ],
    });
    const flags = computeFlags(r, [r], basePolicy);
    assert.ok(flags.some((f) => f.code === "total_mismatch"));
  });

  it("flags blurry unreadable receipts and missing fields without guessing", () => {
    const r = makeReceipt({
      merchant: null,
      date: null,
      total: null,
      currency: null,
      isUnreadable: true,
      unreadableReason: "Blurred and cropped bottom half",
      fx: null,
    });
    const flags = computeFlags(r, [r], basePolicy);
    const codes = flags.map((f) => f.code);
    assert.ok(codes.includes("unreadable"));
    assert.ok(codes.includes("missing_fields"));
  });

  it("enforces spending policy limits and alcohol block", () => {
    const r = makeReceipt({
      containsAlcohol: true,
      category: "Meals",
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-21",
        convertedTotal: 65,
        convertedTax: 6,
        source: "Same currency",
      },
    });
    const flags = computeFlags(r, [r], basePolicy);
    const policyFlags = flags.filter((f) => f.code === "policy_violation");
    assert.equal(policyFlags.length, 2);
  });

  it("computes exact multi-person cost splits and CSV totals", () => {
    const r1 = makeReceipt({
      id: "R-001",
      paidBy: "Alice",
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-14",
        convertedTotal: 100,
        convertedTax: 10,
        source: "Same currency",
      },
    });
    const r2 = makeReceipt({
      id: "R-002",
      fileHash: "hash-2",
      merchant: "Hotel Paris",
      paidBy: "Bob",
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-18",
        convertedTotal: 40,
        convertedTax: 4,
        source: "Same currency",
      },
    });

    const split = computeSplits([r1, r2], ["Alice", "Bob"]);
    assert.equal(split.totalSplit, 140);
    assert.equal(split.perPersonShare, 70);
    assert.deepEqual(split.settlements, [{ from: "Bob", to: "Alice", amount: 30 }]);

    const summary = computeSummary([r1, r2], basePolicy);
    assert.equal(summary.totalConverted, 140);

    const csv = buildCsv([r1, r2], "USD", basePolicy);
    assert.ok(csv.includes("TOTAL,2 receipts"));
    assert.ok(csv.includes(",140,14,"));

    const pdfBytes = buildExpenseReportPdf([r1, r2], "USD", basePolicy);
    const pdfText = new TextDecoder().decode(pdfBytes);
    assert.ok(pdfText.startsWith("%PDF-1.4"));
    assert.ok(pdfText.includes("$140.00"));
    assert.ok(pdfText.trimEnd().endsWith("%%EOF"));
  });
});

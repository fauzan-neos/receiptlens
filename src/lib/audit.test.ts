import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCsv,
  computeFlags,
  computeSplits,
  computeSummary,
  formatRate,
  getDuplicateCopyIds,
} from "./audit.ts";
import { lookupExchangeRate } from "./fx.ts";
import { buildExpenseReportPdf, toPdfAscii } from "./pdf.ts";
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
    tip: null,
    currency: "JPY",
    category: "Meals",
    language: "ja",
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
      rate: 0.006727,
      rateDate: "2025-03-14",
      convertedTotal: 19.24,
      convertedTax: 1.75,
      source: "Frankfurter (ECB)",
    },
    paidBy: "Alice",
    userEditedFields: [],
    ...overrides,
  };
}

describe("ReceiptLens deterministic audit, FX, split, and export engine", () => {
  it("passes a clean tax-exclusive receipt with zero flags", () => {
    const r = makeReceipt({});
    assert.deepEqual(computeFlags(r, [r], basePolicy), []);
  });

  it("handles negative discount line items and separate restaurant tip without false mismatch", () => {
    const r = makeReceipt({
      merchant: "Noodle Bar SF",
      currency: "USD",
      total: 46.15,
      subtotal: 35,
      tax: 3.15,
      tip: 8.0,
      lineItems: [
        { description: "Noodles", amount: 24.0 },
        { description: "Dumplings", amount: 16.0 },
        { description: "Promo Discount", amount: -5.0 },
      ],
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-19",
        convertedTotal: 46.15,
        convertedTax: 3.15,
        source: "Same currency",
      },
    });
    assert.deepEqual(computeFlags(r, [r], basePolicy), []);
  });

  it("detects exact file duplicates via SHA-256 hash", () => {
    const r1 = makeReceipt({ id: "R-001", fileHash: "same-hash" });
    const r2 = makeReceipt({ id: "R-002", fileHash: "same-hash" });
    const flags = computeFlags(r2, [r1, r2], basePolicy);
    assert.ok(flags.some((f) => f.code === "duplicate"));
  });

  it("detects fuzzy content duplicates even with different file hashes", () => {
    const r1 = makeReceipt({
      id: "R-001",
      fileHash: "hash-a",
      merchant: "Bäckerei Müller Berlin",
      date: "2025-03-17",
      total: 14.5,
      currency: "EUR",
    });
    const r2 = makeReceipt({
      id: "R-002",
      fileHash: "hash-b",
      merchant: "Bäckerei Müller Berlin!",
      date: "2025-03-17",
      total: 14.5,
      currency: "EUR",
    });
    const flags = computeFlags(r2, [r1, r2], basePolicy);
    assert.ok(flags.some((f) => f.code === "duplicate"));
  });

  it("detects line-item total mismatch accurately", () => {
    const r = makeReceipt({
      total: 19.5,
      tax: 1.05,
      tip: null,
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

  it("excludes duplicate copies consistently across summary, splits, CSV, and PDF", () => {
    const r1 = makeReceipt({
      id: "R-001",
      fileHash: "dup-hash",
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
      fileHash: "dup-hash",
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

    const dupIds = getDuplicateCopyIds([r1, r2]);
    assert.deepEqual([...dupIds], ["R-002"]);

    const summaryIncluded = computeSummary([r1, r2], basePolicy, false);
    const summaryExcluded = computeSummary([r1, r2], basePolicy, true);
    assert.equal(summaryIncluded.totalConverted, 200);
    assert.equal(summaryExcluded.totalConverted, 100);

    const splitExcluded = computeSplits([r1, r2], ["Alice", "Bob"], true);
    assert.equal(splitExcluded.totalSplit, 100);
    assert.deepEqual(splitExcluded.settlements, [{ from: "Bob", to: "Alice", amount: 50 }]);

    const csvExcluded = buildCsv([r1, r2], "USD", basePolicy, true);
    assert.ok(csvExcluded.includes("No (duplicate)"));
    assert.ok(csvExcluded.includes(",100,10,"));

    const pdfExcluded = new TextDecoder().decode(
      buildExpenseReportPdf([r1, r2], "USD", basePolicy, true)
    );
    assert.ok(pdfExcluded.includes("Excluded dup"));
    assert.ok(pdfExcluded.includes("$100.00"));
  });

  it("formats small FX rates with 6 decimals and standard rates with 4 decimals", () => {
    assert.equal(formatRate(0.00006056), "0.000061");
    assert.equal(formatRate(0.0067266), "0.006727");
    assert.equal(formatRate(1.09182), "1.0918");
  });

  it("handles same-currency and invalid-currency FX lookups deterministically offline", async () => {
    const same = await lookupExchangeRate("2025-03-14", "usd", "USD");
    assert.equal(same?.rate, 1);
    assert.equal(same?.source, "Same currency");

    const invalid = await lookupExchangeRate("2025-03-14", "NOTACURRENCY", "USD");
    assert.equal(invalid, null);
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
  });

  it("generates valid multi-page PDF with clean umlaut transliteration", () => {
    const batch = Array.from({ length: 26 }, (_, idx) =>
      makeReceipt({
        id: `R-${String(idx + 1).padStart(3, "0")}`,
        fileHash: `hash-${idx + 1}`,
        merchant: idx === 0 ? "Bäckerei Müller Berlin" : `Merchant ${idx + 1}`,
        fx: {
          targetCurrency: "USD",
          rate: 1,
          rateDate: "2025-03-17",
          convertedTotal: 10,
          convertedTax: 1,
          source: "Same currency",
        },
      })
    );

    const pdfBytes = buildExpenseReportPdf(batch, "USD", basePolicy);
    const pdfText = new TextDecoder().decode(pdfBytes);
    assert.ok(pdfText.startsWith("%PDF-1.4"));
    assert.ok(pdfText.includes("/Count 2"));
    assert.ok(pdfText.includes("Backerei Muller Berlin"));
    assert.ok(pdfText.includes("$260.00"));
    assert.ok(pdfText.trimEnd().endsWith("%%EOF"));
  });

  it("computes selective per-receipt participant splits accurately", () => {
    const hotel = makeReceipt({
      id: "R-001",
      fileHash: "h1",
      paidBy: "Alice",
      splitAmong: ["Alice", "Bob"],
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-18",
        convertedTotal: 120,
        convertedTax: 10,
        source: "Same currency",
      },
    });
    const taxi = makeReceipt({
      id: "R-002",
      fileHash: "h2",
      paidBy: "Bob",
      splitAmong: ["Charlie"],
      fx: {
        targetCurrency: "USD",
        rate: 1,
        rateDate: "2025-03-19",
        convertedTotal: 30,
        convertedTax: null,
        source: "Same currency",
      },
    });

    const split = computeSplits([hotel, taxi], ["Alice", "Bob", "Charlie"]);
    assert.equal(split.totalSplit, 150);
    const byPerson = Object.fromEntries(split.balances.map((b) => [b.person, b]));
    assert.equal(byPerson.Alice.share, 60);
    assert.equal(byPerson.Alice.net, 60);
    assert.equal(byPerson.Bob.share, 60);
    assert.equal(byPerson.Bob.net, -30);
    assert.equal(byPerson.Charlie.share, 30);
    assert.equal(byPerson.Charlie.net, -30);
    assert.deepEqual(split.settlements, [
      { from: "Bob", to: "Alice", amount: 30 },
      { from: "Charlie", to: "Alice", amount: 30 },
    ]);
  });

  it("transliterates extended European & Vietnamese scripts cleanly for PDF", () => {
    assert.equal(toPdfAscii("Phở Thìn 13 Lò Đúc"), "Pho Thin 13 Lo Duc");
    assert.equal(toPdfAscii("Friedrichstraße Łódź Øresund Cœur"), "Friedrichstrasse Lodz Oresund Coeur");
    assert.equal(toPdfAscii("€14.50 £10 ¥500 ₫20000"), "EUR14.50 GBP10 JPY500 VND20000");
    assert.equal(toPdfAscii("ICHIRAN RAMEN (一蘭 渋谷店)"), "ICHIRAN RAMEN");
  });

  it("never prints blank merchant cells in PDF for pure non-Latin manual input", () => {
    const pureKanji = makeReceipt({
      id: "R-009",
      fileName: "tokyo-bill.png",
      merchant: "一蘭 渋谷店",
    });
    const pdfText = new TextDecoder().decode(
      buildExpenseReportPdf([pureKanji], "USD", basePolicy)
    );
    assert.ok(pdfText.includes("tokyo-bill.png [non-Latin]"));
  });

  it("suppresses low_confidence flags once user edits the field", () => {
    const lowConf = makeReceipt({
      confidence: {
        merchant: 0.4,
        date: 0.95,
        total: 0.95,
        currency: 0.95,
        tax: 0.95,
        category: 0.95,
      },
      userEditedFields: [],
    });
    assert.ok(computeFlags(lowConf, [lowConf], basePolicy).some((f) => f.code === "low_confidence"));

    const edited = { ...lowConf, userEditedFields: ["merchant"] };
    assert.equal(
      computeFlags(edited, [edited], basePolicy).some((f) => f.code === "low_confidence"),
      false
    );
  });
});

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeFlags, computeSummary } from "../src/lib/audit.ts";
import { convertReceiptAmounts } from "../src/lib/fx.ts";
import { answerSpendingQuestion, extractReceiptWithGemini } from "../src/lib/gemini.ts";
import { buildExpenseReportPdf } from "../src/lib/pdf.ts";

// Load .env.local without external dotenv dependency
function loadEnvLocal() {
  const envPath = join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const POLICY = {
  enabled: true,
  maxMealAmount: 50,
  maxSingleExpense: 500,
  blockAlcohol: true,
};

const TARGET_CURRENCY = "USD";

const CASES = [
  {
    file: "01-kanji-ramen-jp.png",
    mime: "image/png",
    desc: "Japanese Kanji/Kana (JPY)",
    expect: { date: "2025-03-14", total: 1419, currency: "JPY", tax: 129, hasFx: true, noMismatch: true },
  },
  {
    file: "02-indonesian-dots-id.png",
    mime: "image/png",
    desc: "Indonesian dot thousands (IDR)",
    expect: { date: "2025-03-19", total: 1387500, currency: "IDR", tax: 137500, hasFx: true, noMismatch: true },
  },
  {
    file: "03-german-comma-de.png",
    mime: "image/png",
    desc: "German comma decimals & umlauts (EUR)",
    expect: { date: "2025-03-17", total: 14.5, currency: "EUR", tax: 2.32, hasFx: true, noMismatch: true },
  },
  {
    file: "04-vietnam-non-ecb-vnd.png",
    mime: "image/png",
    desc: "Non-ECB currency fallback (VND)",
    expect: { date: "2025-03-20", total: 253800, currency: "VND", hasFx: true, noMismatch: true },
  },
  {
    file: "05-weekend-fx-gbp.png",
    mime: "image/png",
    desc: "Weekend date nearest-business-day FX (GBP)",
    expect: { date: "2025-03-16", total: 16.4, currency: "GBP", hasFx: true, fxRateDate: "2025-03-14", noMismatch: true },
  },
  {
    file: "06-discount-and-tip-us.png",
    mime: "image/png",
    desc: "US receipt with coupon discount + tip (USD)",
    expect: { date: "2025-03-19", total: 46.15, currency: "USD", tax: 3.15, hasFx: true, noMismatch: true },
  },
  {
    file: "07-zero-tax-sgd.png",
    mime: "image/png",
    desc: "Zero-tax receipt (SGD)",
    expect: { date: "2025-03-19", total: 29.4, currency: "SGD", taxNull: true, hasFx: true, noMismatch: true },
  },
  {
    file: "08-multipage-invoice-eur.pdf",
    mime: "application/pdf",
    desc: "2-page SaaS PDF invoice (EUR)",
    expect: { date: "2025-03-24", total: 618.8, currency: "EUR", tax: 98.8, minLineItems: 5, hasFx: true, noMismatch: true },
  },
  {
    file: "09-tilted-lowcontrast-usd.png",
    mime: "image/png",
    desc: "Tilted low-contrast thermal photo (USD)",
    expect: { date: "2025-03-23", total: 34.71, currency: "USD", tax: 3.23, hasFx: true, noMismatch: true },
  },
  {
    file: "10-online-order-screenshot.png",
    mime: "image/png",
    desc: "Online ride-hailing screenshot (USD)",
    expect: { date: "2025-03-25", total: 27.8, currency: "USD", hasFx: true, noMismatch: true },
  },
  {
    file: "11-content-duplicate-de.png",
    mime: "image/png",
    desc: "Content duplicate (different file hash, same EUR receipt)",
    expect: { date: "2025-03-17", total: 14.5, currency: "EUR", expectFlag: "duplicate" },
  },
  {
    file: "12-not-a-receipt.png",
    mime: "image/png",
    desc: "Adversarial non-receipt image (standup notes)",
    expect: { totalNull: true, expectUnreadableOrMissing: true },
  },
];

async function runEval() {
  const sampleDir = join(process.cwd(), "scripts", "eval-samples");
  const receipts = [];
  const results = [];

  console.log(`Running ReceiptLens E2E eval (${CASES.length} edge-case receipts)...`);

  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i];
    const buf = readFileSync(join(sampleDir, c.file));
    const fileHash = createHash("sha256").update(buf).digest("hex");
    const base64 = buf.toString("base64");

    const t0 = Date.now();
    const extracted = await extractReceiptWithGemini(base64, c.mime, c.file);
    const fx = await convertReceiptAmounts({
      date: extracted.date,
      currency: extracted.currency,
      total: extracted.total,
      tax: extracted.tax,
      targetCurrency: TARGET_CURRENCY,
    });
    const elapsedMs = Date.now() - t0;

    const receipt = {
      id: `E-${String(i + 1).padStart(3, "0")}`,
      fileName: c.file,
      mimeType: c.mime,
      fileHash,
      ...extracted,
      fx,
      paidBy: i % 2 === 0 ? "Alice" : "Bob",
      userEditedFields: [],
    };
    receipts.push(receipt);
    console.log(
      `  [${receipt.id}] ${c.file} (${elapsedMs}ms): merchant=${JSON.stringify(receipt.merchant)}, date=${receipt.date}, total=${receipt.total} ${receipt.currency}, tax=${receipt.tax}, fx=${fx ? `${fx.convertedTotal} USD (${fx.source} @ ${fx.rateDate})` : "null"}, unreadable=${receipt.isUnreadable}`
    );
  }

  // Evaluate deterministic flags & expectations after all receipts are loaded (needed for duplicate check)
  let passedCases = 0;
  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i];
    const r = receipts[i];
    const flags = computeFlags(r, receipts, POLICY);
    const flagCodes = flags.map((f) => f.code);
    const failures = [];

    const exp = c.expect;
    if (exp.date && r.date !== exp.date) failures.push(`date=${r.date} (want ${exp.date})`);
    if (exp.total !== undefined && (r.total === null || Math.abs(r.total - exp.total) > 0.01)) {
      failures.push(`total=${r.total} (want ${exp.total})`);
    }
    if (exp.currency && r.currency !== exp.currency) {
      failures.push(`currency=${r.currency} (want ${exp.currency})`);
    }
    if (exp.tax !== undefined && (r.tax === null || Math.abs(r.tax - exp.tax) > 0.01)) {
      failures.push(`tax=${r.tax} (want ${exp.tax})`);
    }
    if (exp.taxNull && r.tax !== null) {
      failures.push(`tax=${r.tax} (want null)`);
    }
    if (exp.totalNull && r.total !== null) {
      failures.push(`total=${r.total} (want null for non-receipt)`);
    }
    if (exp.minLineItems && r.lineItems.length < exp.minLineItems) {
      failures.push(`lineItems=${r.lineItems.length} (want >=${exp.minLineItems})`);
    }
    if (exp.hasFx && !r.fx) {
      failures.push(`fx=null (want valid FX conversion)`);
    }
    if (exp.fxRateDate && r.fx?.rateDate !== exp.fxRateDate) {
      failures.push(`fx.rateDate=${r.fx?.rateDate} (want ${exp.fxRateDate})`);
    }
    if (exp.noMismatch && flagCodes.includes("total_mismatch")) {
      const msg = flags.find((f) => f.code === "total_mismatch")?.message;
      failures.push(`unexpected total_mismatch: ${msg}`);
    }
    if (exp.expectFlag && !flagCodes.includes(exp.expectFlag)) {
      failures.push(`missing expected flag=${exp.expectFlag} (got [${flagCodes.join(", ")}])`);
    }
    if (
      exp.expectUnreadableOrMissing &&
      !flagCodes.includes("unreadable") &&
      !flagCodes.includes("missing_fields")
    ) {
      failures.push(`expected unreadable or missing_fields flag (got [${flagCodes.join(", ")}])`);
    }

    const ok = failures.length === 0;
    if (ok) passedCases++;
    results.push({ id: r.id, file: c.file, desc: c.desc, ok, failures, r, flags });
  }

  // Test PDF generation over all 12 edge-case receipts (including Kanji & umlauts!)
  const pdfBytes = buildExpenseReportPdf(receipts, TARGET_CURRENCY, POLICY);
  const pdfText = new TextDecoder().decode(pdfBytes);
  const pdfOk =
    pdfText.startsWith("%PDF-1.4") &&
    pdfText.trimEnd().endsWith("%%EOF") &&
    pdfText.includes("Backerei Muller Berlin");

  // Run 6 grounded Q&A stress tests
  const summary = computeSummary(receipts, POLICY);
  const mealsTotal = summary.byCategory.find((c) => c.category === "Meals")?.amount ?? 0;
  const aliceTotal =
    Math.round(
      receipts
        .filter((r) => r.paidBy === "Alice" && r.fx)
        .reduce((s, r) => s + r.fx.convertedTotal, 0) * 100
    ) / 100;

  const bobTotal =
    Math.round(
      receipts
        .filter((r) => r.paidBy === "Bob" && r.fx)
        .reduce((s, r) => s + r.fx.convertedTotal, 0) * 100
    ) / 100;
  const marchMealsTotal =
    Math.round(
      receipts
        .filter((r) => r.category === "Meals" && r.date?.startsWith("2025-03") && r.fx)
        .reduce((s, r) => s + r.fx.convertedTotal, 0) * 100
    ) / 100;

  const summaryExcluded = computeSummary(receipts, POLICY, true);
  const mealsExcludedTotal =
    summaryExcluded.byCategory.find((c) => c.category === "Meals")?.amount ?? 0;

  const qaChecks = [
    {
      q: "What is the total spending across all receipts in USD?",
      expectNum: summary.totalConverted,
    },
    {
      q: "How much did we spend on Meals?",
      expectNum: mealsTotal,
    },
    {
      q: "How much did we spend on Meals (excluding duplicates)?",
      expectNum: mealsExcludedTotal,
      excludeDuplicates: true,
    },
    {
      q: "How much did we spend on Meals in March 2025?",
      expectNum: marchMealsTotal,
    },
    {
      q: "How much did Alice pay in total?",
      expectNum: aliceTotal,
    },
    {
      q: "How much did Bob pay in total?",
      expectNum: bobTotal,
    },
    {
      q: "Which single receipt cost the most?",
      expectCited: ["E-008"],
    },
    {
      q: "Which receipts are flagged as duplicates?",
      expectCited: ["E-003", "E-011"],
    },
    {
      q: "Which receipt exceeded the $500 single-expense policy cap?",
      expectCited: ["E-008"],
    },
    {
      q: "Which receipt is unreadable or not a valid receipt?",
      expectCited: ["E-012"],
    },
    {
      q: "How much did we spend on flights to Antarctica in December 2024?",
      expectZeroCited: true,
    },
  ];

  console.log(`\nRunning ${qaChecks.length} grounded Q&A checks...`);
  const qaResults = [];
  let qaPassed = 0;
  for (const qc of qaChecks) {
    const res = await answerSpendingQuestion(
      qc.q,
      receipts,
      TARGET_CURRENCY,
      POLICY,
      Boolean(qc.excludeDuplicates)
    );
    const errs = [];
    if (qc.expectNum !== undefined) {
      const targetStr = qc.expectNum.toFixed(2);
      const ansHasNum = res.answer.replace(/,/g, "").includes(targetStr);
      const verifiedMatch =
        res.verifiedCitedTotal !== null &&
        res.verifiedCitedTotal !== undefined &&
        Math.abs(res.verifiedCitedTotal - qc.expectNum) < 0.05;
      if (!ansHasNum && !verifiedMatch) {
        errs.push(
          `answer/verified mismatch: want ${targetStr}, verifiedCited=${res.verifiedCitedTotal}, answer="${res.answer}"`
        );
      }
    }
    if (qc.expectCited) {
      for (const id of qc.expectCited) {
        if (!res.citedReceiptIds.includes(id)) {
          errs.push(`missing cited ${id} (got [${res.citedReceiptIds.join(", ")}])`);
        }
      }
    }
    if (qc.expectZeroCited && res.citedReceiptIds.length > 0) {
      errs.push(`expected 0 cited receipts, got [${res.citedReceiptIds.join(", ")}]`);
    }
    const ok = errs.length === 0;
    if (ok) qaPassed++;
    qaResults.push({ q: qc.q, ok, errs, res });
    console.log(`  [${ok ? "PASS" : "FAIL"}] ${qc.q} -> verified=${res.verifiedCitedTotal}, cited=[${res.citedReceiptIds.join(",")}]`);
    if (!ok) console.log(`    Reasons: ${errs.join("; ")}`);
  }

  // Write EVAL_REPORT.md
  const lines = [
    "# ReceiptLens — End-to-End Evaluation Report",
    "",
    `**Run Timestamp:** ${new Date().toISOString()}`,
    `**Model:** \`${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}\``,
    `**Reporting Currency:** ${TARGET_CURRENCY}`,
    `**Receipt Extraction & Audit Score:** ${passedCases}/${CASES.length}`,
    `**Grounded Q&A Score:** ${qaPassed}/${qaChecks.length}`,
    `**Multi-Script PDF Export Valid:** ${pdfOk ? "PASS" : "FAIL"} (${pdfBytes.length} bytes)`,
    "",
    "## 1. Receipt Edge-Case Results",
    "",
    "| ID | Case | Extracted | FX Conversion | Flags | Status |",
    "|---|---|---|---|---|---|",
    ...results.map((item) => {
      const r = item.r;
      const ext = r.total !== null ? `${r.merchant ?? "?"} · ${r.date ?? "?"} · ${r.total} ${r.currency ?? "?"}` : `null (unreadable=${r.isUnreadable})`;
      const fxStr = r.fx ? `$${r.fx.convertedTotal} (${r.fx.source} @ ${r.fx.rateDate})` : "—";
      const flg = item.flags.map((f) => f.code).join(", ") || "OK";
      const st = item.ok ? "PASS" : `FAIL: ${item.failures.join("; ")}`;
      return `| ${item.id} | ${item.desc} | ${ext} | ${fxStr} | ${flg} | ${st} |`;
    }),
    "",
    "## 2. Grounded Q&A Accuracy Results",
    "",
    "| Question | Cited IDs | Verified Sum | Status |",
    "|---|---|---|---|",
    ...qaResults.map((q) => {
      const st = q.ok ? "PASS" : `FAIL: ${q.errs.join("; ")}`;
      return `| ${q.q} | ${q.res.citedReceiptIds.join(", ") || "none"} | ${q.res.verifiedCitedTotal ?? "—"} | ${st} |`;
    }),
    "",
  ];

  writeFileSync(join(process.cwd(), "EVAL_REPORT.md"), lines.join("\n"), "utf8");
  console.log(`\nEval Summary: Receipts ${passedCases}/${CASES.length}, Q&A ${qaPassed}/${qaChecks.length}, PDF=${pdfOk}`);
  if (passedCases < CASES.length || qaPassed < qaChecks.length || !pdfOk) {
    console.log("Failures detected — inspect EVAL_REPORT.md for root-cause debugging.");
  }
}

runEval().catch((err) => {
  console.error(err);
  process.exit(1);
});

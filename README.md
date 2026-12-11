# ReceiptLens

**Track:** PS-02 — AI for Work (Edvinci AI Hackathon)

Turn a pile of multilingual receipts (photos, screenshots, PDFs) into an audited, multi-currency expense report with historical exchange rates, problem flags, inline human corrections, grounded spending Q&A, spending policy checks, charts, cost splitting, and CSV/PDF export.

## Problem & Who It's For

Freelancers, small teams, startups, and student event treasurers deal with messy receipts across languages, currencies, date formats, and tax systems. Manual spreadsheet entry is slow and error-prone, and asking an LLM to do currency math produces silent hallucinations.

**ReceiptLens** splits the job cleanly between AI and deterministic code:
- **Gemini (`gemini-3.5-flash-lite`)** reads photos/PDFs into strict JSON with per-field confidence scores and answers grounded Q&A linking every figure back to exact receipt IDs.
- **Deterministic server & client code** performs all historical FX conversions (via real exchange-rate APIs), SHA-256 + content duplicate detection, line-item math audits, spending policy checks, cost splits, and CSV/PDF totals.

## Features

### Core Requirements
1. **Batch Multi-Format Upload:** Drag & drop JPG, PNG, WebP, and PDF receipts simultaneously (processed with controlled concurrency and automatic retry on HTTP 429).
2. **Structured Extraction:** Extracts `merchant`, `date`, `total`, `subtotal`, `tax`, `currency`, `category`, `language`, and `lineItems` with 0–100% confidence per field.
3. **Real Historical FX Conversion:** Converts every receipt into the user's chosen reporting currency using the exact receipt date via **Frankfurter API (ECB)** (with automatic fallback to `@fawazahmed0/currency-api` for non-ECB currencies). Never lets the LLM guess exchange rates.
4. **Automated Problem Flagging:**
   - Exact file duplicates (SHA-256 hash) and content duplicates (same merchant + date + total + currency)
   - Blurry / cropped / unreadable receipts (`null` fields, never invented numbers)
   - Missing required fields (`merchant`, `date`, `total`, `currency`)
   - Line-item math mismatches (supports both tax-inclusive and tax-exclusive receipts)
   - Low-confidence fields (<70%)
5. **Human-in-the-Loop Inline Review:** Edit any extracted field directly in the card; FX conversions, audit flags, charts, and report totals recalculate immediately.
6. **Grounded Spending Q&A:** Ask natural-language questions (*"How much did we spend on Meals?"*) and click cited receipt chips (`R-001`, `R-002`) to jump straight to the underlying receipts.
7. **CSV & PDF Export:** One-click RFC 4180 CSV download (with totals row) and clean print-to-PDF executive report (`@media print`).

### Bonus Features
- **Spending Policy Checks:** Configure per-meal caps, single-receipt limits, and alcohol flagging.
- **Spending Summary Charts:** Visual breakdowns by category and by ISO week.
- **Team Cost Splitting:** Assign who paid each receipt and compute minimal *"Who owes whom"* reimbursements.

## Guardrails

- **Never invent numbers:** Gemini is instructed to leave unreadable fields `null`, set confidence to `0`, and flag `isUnreadable: true`.
- **Real FX math in code:** All currency conversions run server-side against live historical rate APIs (`src/lib/fx.ts`).
- **Synthetic test data only:** All 5 bundled sample receipts in `public/samples/` are synthetic — no real personal data.
- **Server-side API key:** `GEMINI_API_KEY` stays strictly inside Next.js API routes.

## How to Test (Judge Checklist)

You can click **Load 5 Samples** in the top bar (which feeds the bundled files in `public/samples/` through the real `/api/extract` pipeline), or upload them manually:

1. **Multilingual & multi-currency + PDF:** Upload `01-tokyo-ramen-jp.png` (Japanese, JPY), `02-paris-hotel-fr.pdf` (French PDF, EUR), `03-jakarta-dinner-id.png` (Indonesian, IDR), and `04-coffee-mismatch-us.png` (English, USD). Verify historical FX rates and the line-item math mismatch warning on `04-coffee-mismatch-us.png`.
2. **Blurry / cropped receipt:** Upload `05-blurry-cropped.png` and verify it is flagged as `unreadable` / `missing_fields` rather than guessed.
3. **Duplicate detection:** Upload `01-tokyo-ramen-jp.png` a second time and verify the duplicate warning appears.
4. **Manual correction:** Edit any field (e.g., fix the total on `04-coffee-mismatch-us.png` or fill in `05-blurry-cropped.png`) and watch the converted amount, flags, and report totals update live.
5. **Grounded Q&A:** Ask *"How much did we spend on Meals?"* or *"Which receipts have issues?"* and click the cited receipt badges to jump to the source receipt.
6. **Download & verify:** Click **Export CSV** or **Export PDF** and confirm the itemized converted amounts sum to the reported total.

## Local Setup

```bash
git clone <your-repo-url>
cd receiptlens
npm install
cp .env.example .env.local
# Add your GEMINI_API_KEY to .env.local
npm run dev
```

Open `http://localhost:3000`.

### Run Unit Tests

```bash
npm test
```

## AI & Tools Used

- **Next.js 15 (App Router) + Tailwind CSS v4** — Full-stack web app & serverless API routes
- **Google Gemini API (`@google/genai`, `gemini-3.5-flash-lite`)** — Multimodal receipt extraction (images & PDFs) with `responseSchema` structured JSON output, plus grounded spending Q&A
- **Frankfurter API (`api.frankfurter.dev`)** + **Currency API (`@fawazahmed0/currency-api`)** — Historical exchange rates in code
- **Node.js built-in `crypto` & `node:test`** — SHA-256 duplicate hashing and deterministic audit unit tests

# ReceiptLens

**Live Demo:** https://receiptlens-delta.vercel.app/  
**Demo Video:** https://youtu.be/EpvsKmJsd2I  
**Track:** PS-02 — AI for Work (Edvinci AI Hackathon)

## What It Does

**ReceiptLens** takes a batch of messy, multilingual receipts (JPG, PNG, WebP photos, screenshots, and multi-page PDFs) and turns them into a finished, audited, multi-currency expense report end to end:

1. **Extracts structured data with confidence scores:** Reads merchant, date, total, subtotal, tax, tip, currency, category, language, and line items via multimodal Gemini — refusing to guess on blurry, cropped, or non-receipt images.
2. **Converts currencies in code using real historical rates:** Looks up each receipt's exact-date exchange rate via the Frankfurter ECB API (with automatic jsDelivr fallback for non-ECB currencies like VND) and supports instant atomic currency switching.
3. **Audits and flags problems automatically:** Catches exact SHA-256 and fuzzy content duplicates (with 1-click exclude or remove), line-item math mismatches (aware of negative discounts and restaurant tips), missing/unreadable fields, low-confidence values, and configurable spending policy violations (meal caps, single-receipt caps, alcohol).
4. **Keeps the user in control:** Lets users edit any field inline (recalculating FX, flags, and totals live), filter/search receipts, inspect original images/PDFs persistently across page reloads, split costs selectively across team members (*who owes whom*), ask natural-language spending questions backed by clickable receipt citations and a deterministic *Verified Sum*, and export ready-to-submit CSV and multi-page PDF reports.

## Problem & Who It's For

Freelancers, small teams, startups, and student event treasurers deal with messy receipts across languages, currencies, date formats, and tax systems. Manual spreadsheet entry is slow and error-prone, and asking a general LLM to do currency conversions or sum floats produces silent hallucinations.

**ReceiptLens** enforces a strict boundary between AI and deterministic code:
- **Multimodal AI (`@google/genai`, `gemini-3.5-flash-lite` with automatic fallback to `gemini-3.5-flash` & `gemini-3.1-flash-lite`)** reads images and multi-page PDFs into strict JSON with per-field confidence scores, and answers spending Q&A grounded in cited receipt IDs.
- **Deterministic Code** performs all historical FX conversions via live exchange-rate APIs, SHA-256 + content duplicate detection, tip/discount-aware line-item math audits, spending policy enforcement, cost-split settlements, Q&A sum verification, and CSV/PDF generation.

## Architecture

```mermaid
flowchart LR
  U["Browser UI (Next.js 15)"] -->|"Canvas resize >1.2MB + SHA-256 hash"| E["POST /api/extract"]
  E -->|"Structured JSON + fallback"| G["Gemini API"]
  E -->|"Exact receipt date"| FX["Frankfurter ECB + jsDelivr Fallback"]
  U -->|"Manual edit / currency switch"| FXR["POST /api/fx"]
  U -->|"Question + precomputed totals"| QA["POST /api/ask"]
  U -->|"Direct binary PDF"| PDF["POST /api/export/pdf"]
```

## Features

### Core Requirements (All 7 Must-Haves)
1. **Batch Multi-Format Upload + Persistent Previews:** Drag & drop JPG, PNG, WebP, and multi-page PDF receipts simultaneously, or add cash expenses via **+ Add Manual**. Large smartphone photos (>1.2 MB) are compressed client-side via `<canvas>` (staying under Vercel's 4.5 MB limit) while preserving original SHA-256 hashes; oversized PDFs (>4.2 MB) show a clear pre-upload guard. Receipt image/PDF previews persist across page reloads via native `IndexedDB` with clickable thumbnails and Escape-key modal lightbox. Failed uploads include per-file **Retry** and **Retry All**.
2. **Multilingual Structured Extraction:** Extracts `merchant`, `date`, `total`, `subtotal`, `tax`, `tip`, `currency`, `category`, `language`, and `lineItems` with 0–100% confidence per field (tested on Japanese Kanji, French, German umlauts/commas, Indonesian dot-thousands, Vietnamese Dong, GBP, SGD, and USD).
3. **Real Historical FX Conversion:** Converts every receipt into the chosen reporting currency using the receipt's exact date via **Frankfurter API (ECB)** with automatic fallback to **`@fawazahmed0/currency-api`** for non-ECB currencies (e.g., VND). Switching reporting currency atomically converts all receipts and scales spending policy limits without rounding drift; weekend dates surface the nearest business-day note.
4. **Automated Deterministic Auditing:**
   - **Duplicates:** Exact SHA-256 hash match + fuzzy content match (same merchant, date, total, currency across different files), with 1-click **Remove Duplicates** and **Exclude duplicates from total** synced across KPIs, Charts, Splits, Q&A, CSV, and PDF.
   - **Blurry / Cropped / Non-Receipts:** Left `null` with `0%` confidence and flagged `unreadable` / `missing_fields` — numbers are never invented.
   - **Line-Item Math Audit:** Validates tax-inclusive, tax-exclusive, negative discounts, and separate restaurant tips; flags genuine total mismatches.
   - **Low-Confidence Review:** Highlights fields below 70% confidence until verified by the user.
5. **Inline Human Review + Filters:** Edit any field inline (including `Tip / Gratuity`) and watch FX conversions, flags, charts, and totals update live. Filter by `All` / `Flagged`, category, or merchant search.
6. **Grounded Spending Q&A:** Precomputes exact category, month, payer, and overall totals in code (respecting `excludeDuplicates`) before calling Gemini, displays clickable receipt citation chips (`R-001`) that jump/highlight the card, and renders a deterministic **Verified sum** badge.
7. **Instant CSV, Multi-Page PDF, & Full-Unicode Print Export:** One-click RFC 4180 CSV download, zero-dependency Landscape PDF 1.4 export (with extended European/Vietnamese transliteration and clean non-Latin fallback), plus a dedicated **Print** view supporting full native OS CJK/Arabic/Unicode fonts.

### Bonus Features
- **Spending Policy Checks:** Live-configurable per-meal limit, single-receipt cap (auto-scaled cleanly across reporting currencies), and alcohol flagging.
- **Spending Summary Charts:** Visual breakdowns by Category and ISO Week.
- **Selective Team Cost Splitting:** Assign payers per receipt, toggle exactly which members share each receipt, and compute minimal *"Who owes whom"* settlement transfers.

## Verified Evaluation & Test Results

Full logs and detailed per-case tables are recorded in [EVAL_REPORT.md](EVAL_REPORT.md) and [WORKLOG.md](WORKLOG.md):

| Verification Suite | Scope | Result |
|---|---|---|
| **Deterministic Unit Tests (`npm test`)** | Audit flags, tips/discounts, fuzzy duplicates, duplicate exclusion, selective participant splits, extended PDF Unicode transliteration, FX helpers, CSV, multi-page PDF | **16/16 PASS** |
| **Live Edge-Case E2E Eval (`scripts/eval-receipts.mjs`)** | 12 hard receipts (Kanji JPY, IDR dots, German commas, VND non-ECB, Sunday GBP FX, discount+tip, zero-tax SGD, 2-page PDF, tilted photo, Uber screenshot, fuzzy duplicate, non-receipt) | **12/12 PASS** |
| **Live Grounded Q&A Eval** | 11 questions (totals, Meals, Meals excluding duplicates, March Meals, Alice/Bob splits, max receipt, duplicates, policy cap, non-receipt, zero-match Antarctica) | **11/11 PASS** |
| **Live Production Browser Audit** | Full interactive suite (load samples, IndexedDB reload persistence, 4 custom uploads, filters, duplicate banner/remove, inline edit, IDR/EUR/USD policy auto-scale, Q&A jump, charts, selective split, manual entry, PDF/CSV export, Lighthouse mobile) | **PASS** (0 console errors, 0 404s, Lighthouse **100 / 100 / 100 / 100**) |

## How to Test (Judge Checklist)

Click **Load 5 Samples** in the top bar (sends all 5 bundled synthetic files in `public/samples/` through the real `/api/extract` pipeline), or upload them manually:

1. **Multilingual + multi-currency + PDF:** `01-tokyo-ramen-jp.png` (Japanese Kanji, JPY), `02-paris-hotel-fr.pdf` (French PDF, EUR), `03-jakarta-dinner-id.png` (Indonesian, IDR — also triggers alcohol + meal cap policy flags), and `04-coffee-mismatch-us.png` (USD — triggers `total_mismatch`).
2. **Blurry / cropped receipt:** `05-blurry-cropped.png` is flagged `unreadable` + `missing_fields` with zero guessed numbers.
3. **Duplicate warning:** Upload `01-tokyo-ramen-jp.png` a second time -> amber Duplicate Banner appears with 1-click **Exclude from total** and **Remove Duplicates**.
4. **Manual correction:** Edit `04-coffee-mismatch-us.png` Original Total from `19.5` to `13.05` -> `total_mismatch` disappears and report totals update live.
5. **Grounded Q&A:** Ask *"How much did we spend on Meals?"* -> verify exact **Verified sum** and click any cited receipt chip (`R-001`) to highlight the source receipt.
6. **Download & verify:** Click **Export CSV** or **Export PDF** and confirm itemized converted amounts sum exactly to the `TOTAL` row.

## Local Setup & Vercel Deployment

```bash
git clone https://github.com/fauzan-neos/receiptlens.git
cd receiptlens
npm install
cp .env.example .env.local
# Add GEMINI_API_KEY=<your key from https://aistudio.google.com/apikey>
npm run dev
```

Open `http://localhost:3000`.

### Commands
- `npm test` — Run 16 deterministic unit tests (offline, zero external test framework)
- `npm run build` — Production build + strict TypeScript check
- `node --experimental-strip-types scripts/eval-receipts.mjs` — Run live 12-receipt + 10-Q&A end-to-end evaluation (requires `GEMINI_API_KEY`)

### Deploy to Vercel
1. Push repository to GitHub and import into Vercel.
2. Add environment variable `GEMINI_API_KEY` in Vercel Project Settings.
3. Deploy — API routes include `maxDuration = 60` and client-side image compression keeps phone photos safely below Vercel's 4.5 MB limit.

## AI & Tools Used

- **Next.js 15 (App Router) + React 19 + Tailwind CSS v4**
- **Google Gemini API (`@google/genai`)** — `gemini-3.5-flash-lite` primary with automatic failover to `gemini-3.5-flash` and `gemini-3.1-flash-lite`
- **Frankfurter API (`api.frankfurter.dev`)** + **Currency API (`@fawazahmed0/currency-api`)** — Historical exchange rates in code
- **Node.js built-in `crypto` & `node:test`** — SHA-256 duplicate hashing and deterministic test suite

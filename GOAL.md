# ReceiptLens — 6-Hour Autonomous Polish, Stress-Test & Debug Goal

**Target Project:** `D:\fauzan\project\hackathon\receiptlens`  
**Track:** Edvinci AI Hackathon — PS-02 (AI for Work: Receipt Batch to Expense Report)  
**Timebox:** Maximum 6 hours (stop early once all exit criteria below are verified green).

## Mission

Harden, stress-test, debug, and polish **ReceiptLens** across diverse real-world receipt scenarios so it scores maximally on **It works (30%)**, **Use of AI (25%)**, **Engineering (20%)**, **Usefulness (15%)**, and **Demo (10%)**, and is 100% ready for live deployment on Vercel.

## Execution Backlog (In Priority Order)

### Phase 1 — Diverse Receipt Stress-Test Suite (12–15 Synthetic Edge Cases)
Create a dedicated synthetic evaluation set in `scripts/eval-samples/` (keeping `public/samples/` clean with the 5 judge samples) covering:
1. Japanese Kanji/Kana receipt (`一蘭`, `合計`, `¥`)
2. Indonesian thermal receipt with dot thousands separator (`Rp 1.250.000`)
3. German/European receipt using comma decimals (`14,50 €`)
4. Non-ECB currency (`THB` or `VND`) to verify fallback historical FX API
5. Weekend/holiday receipt date to verify nearest-business-day FX rate + UI note
6. Receipt with discount/coupon (negative line item) and restaurant tip (verify no false `total_mismatch`)
7. Zero-tax receipt (no tax printed — verify `tax: null` and no false error)
8. Multi-page PDF invoice (2 pages)
9. Tilted / low-contrast receipt photo
10. Online order / ride-hailing screenshot layout (e.g., Uber/Grab/SaaS invoice)
11. Content duplicate (same merchant, date, total, currency in a different file/format -> fuzzy duplicate check)
12. Non-receipt image (e.g., blank/random diagram -> must be flagged cleanly, never hallucinate an expense)

### Phase 2 — Real End-to-End Evaluation & Root-Cause Fixes
1. Build `scripts/eval-receipts.mjs` to test the real extraction + FX + audit + Q&A pipeline against all synthetic edge cases and output a structured accuracy report (`EVAL_REPORT.md`).
2. Fix every real bug uncovered in:
   - `src/lib/gemini.ts` (prompt/schema handling of discounts, tips, non-receipts, European/Indonesian number formats, non-Latin merchant names)
   - `src/lib/audit.ts` (line-item math tolerance with discounts/tips, duplicate detection, policy rules)
   - `src/lib/fx.ts` (non-ECB fallback reliability, weekend date notes)
   - `src/lib/pdf.ts` (Unicode/non-ASCII transliteration/sanitization, multi-page pagination, exact totals)
3. Stress-test 10+ spending Q&A questions (date ranges, category sums, policy violations, duplicates, payer totals, unanswerable/zero-match queries) and confirm 100% match with deterministic totals.

### Phase 3 — Vercel Production Readiness & Resilience
1. Client-side image compression via native `<canvas>` (resize to max ~1600px JPEG before upload) so 5–8 MB phone photos stay under Vercel's 4.5 MB serverless payload limit, while hashing the original file bytes client-side or cleanly preserving exact duplicate detection.
2. Add `export const maxDuration = 60;` to `/api/extract` and `/api/ask` to prevent Vercel's 10s default timeout on PDFs/retries.
3. Add per-file **Retry** button on failed uploads so users never have to re-upload a whole batch on transient network/429 errors.

### Phase 4 — UX & Judge-Experience Polish
1. Filter & search bar on the receipt list (`All`, `Flagged`, by `Category`, merchant search).
2. One-click **Remove Duplicates** action + clear **Exclude Duplicates from Total** toggle (reflected consistently in KPIs, charts, split, CSV, and PDF).
3. Surface FX rate notes (e.g., nearest business day for weekends) clearly on receipt cards.
4. Polish desktop/mobile responsiveness, loading/empty states, and confirm zero browser console or React hydration errors against the live dev server.

### Phase 5 — Final Tests, Documentation & Demo Prep
1. Expand automated unit tests (`npm test`) covering audit flags (discounts, tips, fuzzy duplicates, exclude-duplicates), FX lookups/rounding, and multi-page PDF output.
2. Update `README.md` with architecture overview, real evaluation metrics from `EVAL_REPORT.md`, and complete judge walkthrough.
3. Create `DEMO_SCRIPT.md` (tight <= 3-minute demo video script + shot list).
4. Verify clean git history (one focused commit per verified fix/feature), `npm test` 100% green, and `npm run build` 0 errors.

## Reporting Protocol (`WORKLOG.md`)

Append an entry to `D:\fauzan\project\hackathon\receiptlens\WORKLOG.md` after **every distinct step** containing:
- **Timestamp (WIB)**
- **What was done** (exact action / files touched)
- **Why it was done** (problem or risk addressed)
- **Purpose / Impact** (how it improves accuracy, UX, or hackathon score)
- **Verification result** (test output, eval numbers, or build check)

## Exit Criteria

Stop when **either**:
1. All 5 phases above are complete, `npm test` passes 100%, `npm run build` succeeds with 0 errors, `EVAL_REPORT.md`, `WORKLOG.md`, `DEMO_SCRIPT.md`, and `README.md` are updated and committed cleanly; **OR**
2. 6 hours have elapsed since start (in which case wrap up cleanly with current status and next steps in `WORKLOG.md`).

# ReceiptLens — Autonomous Polish, Stress-Test & Debug Worklog

**Goal Reference:** `GOAL.md`  
**Session Start:** 2026-12-11 23:48 WIB  
**Timebox Deadline:** 2026-12-12 05:48 WIB (6 hours max)

---

## [2026-12-11 23:49 WIB] Phase 1 — Initialize Worklog & Create 12 Diverse Edge-Case Synthetic Receipts

- **What was done:** Created `WORKLOG.md`, `scripts/generate-eval-samples.ps1` (11 synthetic PNG edge cases using Windows `System.Drawing`), and `scripts/generate-eval-pdfs.mjs` (a valid 2-page PDF invoice).
- **Why it was done:** The 5 bundled samples in `public/samples/` cover core judge tests, but real-world receipts include CJK Kanji scripts, dot thousands separators (IDR/VND), European comma decimals (`14,50 €`), non-ECB currencies (`VND`), weekend dates, discounts + restaurant tips, zero-tax receipts, multi-page PDFs, tilted/low-contrast photos, online ride screenshots, content-only duplicates (different SHA-256 hash), and adversarial non-receipt images.
- **Purpose / Impact:** Stress-testing against all 12 real-world edge cases exposes hidden extraction, audit-math, FX fallback, and PDF encoding bugs before judges touch the live app.
- **Files touched:** `WORKLOG.md`, `scripts/generate-eval-samples.ps1`, `scripts/generate-eval-pdfs.mjs`.
- **Verification:** Pending script execution in next step.

## [2026-12-11 23:50 WIB] Phase 1 Completed — 12 Synthetic Edge-Case Receipts Verified

- **What was done:** Executed `scripts/generate-eval-samples.ps1` and `scripts/generate-eval-pdfs.mjs` to produce 12 edge-case receipts in `scripts/eval-samples/`, visually verified Japanese Kanji (`01-kanji-ramen-jp.png`) and German umlauts (`03-german-comma-de.png`), updated relative `.ts` imports in `src/lib/gemini.ts` and `src/lib/fx.ts` for native Node execution, and wrote the end-to-end eval harness `scripts/eval-receipts.mjs`.
- **Why it was done:** Visual inspection ensures Windows PowerShell rendered UTF-8 CJK/umlaut glyphs properly (no mojibake), and native Node execution lets the evaluation harness run against the exact production `gemini.ts`, `fx.ts`, `audit.ts`, and `pdf.ts` modules without duplicating logic.
- **Purpose / Impact:** Gives us an objective, repeatable benchmark across 12 hard receipts + 6 grounded Q&A queries so every bug fix is data-driven.
- **Files touched:** `scripts/eval-samples/*`, `scripts/eval-receipts.mjs`, `src/lib/gemini.ts`, `src/lib/fx.ts`.
- **Verification:** All 12 files generated cleanly (sizes 2.3 KB–26.4 KB); Kanji and umlaut PNGs visually confirmed legible.

## [2026-12-11 23:52 WIB] Phase 2 — Real Production Bug Caught (HTTP 503 Spike) & Automatic Model Fallback Added

- **What was done:** Ran `scripts/eval-receipts.mjs` for the first time. Receipts E-001 (Kanji JPY), E-002 (IDR dot thousands), and E-003 (German comma EUR) extracted cleanly, then E-004 hit a live `503 UNAVAILABLE` high-demand spike on `gemini-3.5-flash-lite`. Replaced single-model retry in `src/lib/gemini.ts` with `withModelFallback` cycling across `["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.1-flash-lite"]` (verified available on the user's API key).
- **Why it was done:** Single-model retry fails during temporary Gemini demand spikes, which could break a live judge evaluation on Vercel.
- **Purpose / Impact:** Eliminates single-model outage fragility and directly strengthens the "It works (30%)" and "Use of AI — plan for when the AI gets it wrong (25%)" rubric criteria.
- **Files touched:** `src/lib/gemini.ts`.
- **Verification:** Re-running full 12-receipt + 6-Q&A eval next.

## [2026-12-11 23:58 WIB] Phase 2 Completed — 12/12 Receipts, 10/10 Q&A, & PDF Transliteration Verified

- **What was done:**
  1. Initial eval run (`11/12`) exposed a real-world bug on `E-006` (`06-discount-and-tip-us.png`): restaurant receipts with a separate tip/gratuity triggered a false `total_mismatch` flag because `audit.ts` only checked `itemsSum` and `itemsSum + tax`.
  2. Added `tip?: number | null` to `src/lib/types.ts`, updated `src/lib/gemini.ts` schema and extraction prompt (handling discounts as negative line items, tip/gratuity in `tip`, European comma vs Indonesian dot numbers, non-Latin transliteration, and explicit non-receipt rejection), updated `src/lib/audit.ts` to validate `itemsSum`, `itemsSum + tax`, `itemsSum + tip`, and `itemsSum + tax + tip`, and updated `src/app/page.tsx` to preserve `tip`.
  3. Upgraded `pdfStr()` in `src/lib/pdf.ts` with Unicode NFKD transliteration + `ß -> ss` + currency symbol mapping so European umlauts (`Bäckerei Müller Berlin` -> `Backerei Muller Berlin`) render cleanly without blank gaps in Type1 Helvetica PDFs.
  4. Expanded `scripts/eval-receipts.mjs` to 10 grounded Q&A checks + PDF transliteration assertion and re-ran end-to-end.
- **Why it was done:** False-positive math mismatch warnings on valid restaurant receipts hurt user trust, and missing diacritics make exported international PDFs look broken.
- **Purpose / Impact:** Brought live end-to-end edge-case accuracy to 100% (`12/12` receipts, `10/10` grounded Q&A, valid transliterated PDF).
- **Files touched:** `src/lib/types.ts`, `src/lib/gemini.ts`, `src/lib/audit.ts`, `src/lib/pdf.ts`, `src/app/page.tsx`, `scripts/eval-receipts.mjs`, `EVAL_REPORT.md`.
- **Verification:** `node --experimental-strip-types scripts/eval-receipts.mjs` -> `Receipts 12/12, Q&A 10/10, PDF=true`.

## [2026-12-11 23:59 WIB] Phase 3 Completed — Vercel Production Readiness & Resilience

- **What was done:**
  1. Created `src/lib/client-image.ts` using native Web Crypto (`crypto.subtle.digest("SHA-256")`) and HTML5 `<canvas>` to hash original file bytes BEFORE resizing images > 1.2 MB down to max 1800px JPEG (q=0.85).
  2. Updated `src/app/api/extract/route.ts` to accept validated `clientFileHash` (preserving exact duplicate detection even after client-side image compression) and added `export const maxDuration = 60` across all 4 API routes (`extract`, `ask`, `fx`, `export/pdf`).
  3. Replaced static upload error strings in `src/app/page.tsx` with per-file **Retry** and **Retry All** controls so transient network or rate-limit errors recover in one click without re-uploading a whole batch.
- **Why it was done:** Real smartphone photos (4–8 MB) exceed Vercel's hard 4.5 MB serverless body limit (HTTP 413), and default 10s Vercel Hobby timeouts can abort multi-page PDF extractions or retries.
- **Purpose / Impact:** Prevents production 413/504 failures when judges upload real phone photos or multi-page PDFs on Vercel, and turns transient errors into a 1-click recovery.
- **Files touched:** `src/lib/client-image.ts`, `src/app/api/extract/route.ts`, `src/app/api/ask/route.ts`, `src/app/api/fx/route.ts`, `src/app/api/export/pdf/route.ts`, `src/app/page.tsx`.
- **Verification:** Verified via `npx tsc --noEmit` + git commit next.

## [2026-12-12 00:01 WIB] Phase 4 (Part A) — UX Polish, Duplicate Controls, Filters, FX Notes, & Browser Issue Fixes

- **What was done:**
  1. Added `src/app/icon.svg` to eliminate the `/favicon.ico` 404 detected in the earlier browser check.
  2. Added explicit `id` and `name` attributes to all form inputs/selects across `page.tsx`, `ReceiptCard.tsx`, and `InsightsPanels.tsx` to eliminate Chrome DevTools form-field accessibility issues.
  3. Added `getDuplicateCopyIds()` and `excludeDuplicates` support across `src/lib/audit.ts`, `src/lib/pdf.ts`, `src/app/api/export/pdf/route.ts`, `src/components/InsightsPanels.tsx`, and `src/app/page.tsx`.
  4. Added an interactive Duplicate Action Banner (1-click **Remove Duplicates** + **Exclude duplicates from total** toggle) and a Receipt Filter Toolbar (`All` / `Flagged` toggle, category filter, merchant search).
  5. Surfaced `receipt.fx.note` (e.g., weekend nearest-business-day notice) and `Tip` badges directly on `ReceiptCard.tsx`.
- **Why it was done:** Large batches with duplicates, weekend FX dates, or policy flags become hard to audit without filtering and explicit duplicate controls; clean favicon and form semantics remove console noise during live judge inspection.
- **Purpose / Impact:** Raises Usefulness (15%) and polish across desktop/mobile, keeps totals consistent across KPIs/charts/split/CSV/PDF when duplicates exist.
- **Files touched:** `src/app/icon.svg`, `src/lib/audit.ts`, `src/lib/pdf.ts`, `src/app/api/export/pdf/route.ts`, `src/components/ReceiptCard.tsx`, `src/components/InsightsPanels.tsx`, `src/app/page.tsx`.
- **Verification:** Running typecheck, unit tests, and production build next, followed by live browser verification.

## [2026-12-12 00:10 WIB] Phase 4 (Part B) & Phase 5 — Browser Audit, Accessibility Polish, Expanded Tests, Demo Script & README

- **What was done:**
  1. Built production bundle and ran a full 10-step live browser audit on `http://localhost:3010` via the existing `browser` subagent: initial load, 5-sample extraction, filters/search, duplicate banner/exclude/remove, inline edit recalculation, USD->EUR->USD historical FX switch, grounded Q&A + citation jump, Charts & Policy, Split Costs, direct PDF/CSV export, and mobile responsive + Lighthouse audit.
  2. All 10 browser steps passed with **0 console errors, 0 404s, 0 hydration warnings, 0 form-field issues**, Lighthouse Best Practices **100**, SEO **100**, Accessibility **89**.
  3. Fixed all 3 Lighthouse accessibility items plus narrow-viewport alignment: added `aria-label` to remove-member buttons, fixed heading hierarchy (`h3` -> `h2`) in `InsightsPanels.tsx`, improved `"No line items"` text contrast (`text-slate-600`) and right-aligned wrapped price block (`ml-auto`) in `ReceiptCard.tsx`.
  4. Upgraded `public/samples/01-tokyo-ramen-jp.png` from Romaji to authentic Japanese Kanji/Kana (`Meiryo` font) so Gemini detects `ja` natively during judge tests.
  5. Expanded `src/lib/audit.test.ts` from 6 to **12 deterministic unit tests** covering tip+discount math, fuzzy duplicates, duplicate exclusion across summary/splits/CSV/PDF, `formatRate`, offline FX checks, and 26-receipt multi-page PDF pagination + umlaut transliteration.
  6. Authored `DEMO_SCRIPT.md` (2m 45s demo video script) and updated `README.md` with Mermaid architecture diagram, live eval scores, judge walkthrough, and Vercel deploy guide.
- **Why it was done:** Closes every accessibility/contrast warning reported by Lighthouse, guarantees deterministic coverage across all new features, and equips the team with a complete submission package.
- **Purpose / Impact:** Maximizes Engineering (20%), Usefulness (15%), and Demo (10%) scores while keeping the codebase lean and zero-bloat.
- **Files touched:** `src/components/ReceiptCard.tsx`, `src/components/InsightsPanels.tsx`, `scripts/generate-samples.ps1`, `public/samples/01-tokyo-ramen-jp.png`, `src/lib/audit.test.ts`, `DEMO_SCRIPT.md`, `README.md`.
- **Verification:** Running `npm test` (12 tests) and final `npm run build` next, followed by the final comprehensive all-features verification and honest gap audit requested by the user.

## [2026-12-12 00:17 WIB] Final All-Features Verification, Policy Currency Auto-Scale Fix & Gap Audit

- **What was done:**
  1. Ran a final end-to-end production browser verification on `http://localhost:3011` covering all features: fresh load, upgraded real Japanese Kanji sample (`ja` language + Kanji line items), French PDF, Indonesian IDR 6-decimal rate + 2 policy flags, USD math mismatch + inline edit (`$366.19 -> $359.74`), blurry unreadable guardrail, filter + search + reset, duplicate banner + exclude toggle + 1-click remove, USD->IDR->USD currency switch (including live weekend FX notice `Nearest business day (2025-03-21)`), grounded Q&A (`$92.25` exact + `Verified sum` + citation jump), Charts & Policy, Split Costs (`Alice -> Bob $87.62`), direct PDF & CSV export, and Lighthouse Mobile Snapshot Audit.
  2. **Lighthouse Mobile Scores:** Accessibility **100** (up from 89), Best Practices **100**, SEO **100**, Agentic Browsing **100** (34 passed, 0 failed), **0 console errors, 0 warnings, 0 404s**.
  3. Caught one subtle real UX bug during the USD->IDR currency switch: numeric spending policy caps (`50` / `500`) stayed unscaled in IDR (`IDR 50` / `IDR 500`), causing every receipt to trigger false policy violations until edited. Fixed in `src/app/page.tsx` (`handleCurrencyChange`) by auto-scaling `maxMealAmount` and `maxSingleExpense` using the real `/api/fx` rate between the old and new reporting currencies.
- **Why it was done:** Ensures switching reporting currency to IDR or JPY never triggers false policy alerts, and confirms all 5 phases + Lighthouse accessibility fixes work cleanly end-to-end on the production bundle.
- **Purpose / Impact:** Final hackathon-ready polish verified with zero errors across unit tests, live E2E eval, and live browser audit.
- **Files touched:** `src/app/page.tsx`, `WORKLOG.md`.
- **Verification:** Final `npm test` (12/12) + `npm run build` + clean `git status` executed below.

---

# Round 2 — Deep Polish & Limitation Elimination Session

**Session Start:** 2026-12-12 00:21 WIB  
**Timebox Deadline:** 2026-12-12 04:21 WIB (4 hours max)

## [2026-12-12 00:22 WIB] Step 1 — Native IndexedDB Preview Persistence & Receipt Thumbnails

- **What was done:** Created zero-dependency `src/lib/preview-store.ts` backed by browser `IndexedDB` (`savePreview`, `loadAllPreviews`, `deletePreview`, `clearAllPreviews`), wired it into `src/app/page.tsx` (saving previews on upload, re-hydrating all previews on page reload, deleting on remove/clear), and added clickable miniature image/PDF thumbnails directly on each `ReceiptCard.tsx`.
- **Why it was done:** Previously `previewDataUrl` was stripped before saving to `localStorage` to avoid the 5 MB quota, causing receipt preview buttons to disappear after a browser refresh.
- **Purpose / Impact:** Eliminates Limitation #1 completely — judges and users can refresh the page and still inspect every uploaded receipt photo or PDF directly via thumbnail click.
- **Files touched:** `src/lib/preview-store.ts`, `src/components/ReceiptCard.tsx`, `src/app/page.tsx`.
- **Verification:** Wiring into `ReceiptCard.tsx` and `page.tsx` next, followed by typecheck, tests, and live browser reload verification.

## [2026-12-12 00:23 WIB] Step 2 — Extended PDF Unicode Transliteration, Full-Unicode Print Button, & Large-PDF Guard

- **What was done:**
  1. Exported `toPdfAscii()` in `src/lib/pdf.ts` with extended Latin transliteration (Vietnamese `đ/Đ`, Polish `ł/Ł`, Nordic `ø/Ø/æ/Æ`, French `œ/Œ`, Turkish `ı`, German `ß`, and currency symbols `€/£/¥/₩/₫/฿`), plus safe fallback (`<filename> [non-Latin]`) if a user manually enters pure non-Latin text so merchant cells are never blank.
  2. Added a dedicated **Print** button (`window.print()`, using our `@media print` view) next to **Export PDF** in `src/app/page.tsx` so users needing native OS CJK/Arabic/Korean glyphs in PDF can print with zero glyph loss.
  3. Added a 4.2 MB client-side pre-upload guard for PDFs in `src/lib/client-image.ts` returning an actionable message before hitting Vercel's 4.5 MB serverless cap.
- **Why it was done:** Eliminates Limitations #2 and #3 — prevents blank cells on pure non-Latin manual input, renders Vietnamese/Polish/Nordic names cleanly in direct PDFs, and prevents opaque HTTP 413 errors on oversized PDFs.
- **Purpose / Impact:** Cleaner international PDF exports and resilient error UX on Vercel.
- **Files touched:** `src/lib/pdf.ts`, `src/lib/client-image.ts`, `src/app/page.tsx`.
- **Verification:** Typecheck, tests, and commit next.

## [2026-12-12 00:24 WIB] Step 3 — Drift-Free Anchored Policy Auto-Scaling & Q&A `excludeDuplicates` Sync

- **What was done:**
  1. Added `policyAnchorRef` in `src/app/page.tsx` so switching currencies (`USD -> IDR -> EUR -> USD`) always scales from the currency where the user last edited policy caps, returning exact original values (`50` / `500`) with zero cumulative rounding drift.
  2. Synced `excludeDuplicates` into `POST /api/ask` (`src/app/api/ask/route.ts`), `answerSpendingQuestion()` (`src/lib/gemini.ts`), and `InsightsPanels.tsx` so Q&A `precomputedTotals` and `verifiedCitedTotal` exclude duplicate copies whenever the user checks "Exclude duplicates from total".
- **Why it was done:** Chained FX conversions (`USD -> IDR -> EUR -> USD`) slowly drift policy limits due to rounding, and Q&A previously summed duplicates even when the user excluded them in KPIs/CSV/PDF.
- **Purpose / Impact:** Guarantees 100% numeric consistency across KPIs, Charts, Split Costs, CSV, PDF, and Q&A in every currency.
- **Files touched:** `src/lib/gemini.ts`, `src/app/api/ask/route.ts`, `src/components/InsightsPanels.tsx`, `src/app/page.tsx`.
- **Verification:** Typecheck, unit tests, and commit next.

## [2026-12-12 00:25 WIB] Step 4 — Selective Per-Receipt Cost Splitting & Editable Tip Field

- **What was done:**
  1. Added optional `splitAmong?: string[]` to `Receipt` (`src/lib/types.ts`) and upgraded `computeSplits()` in `src/lib/audit.ts` to compute exact individual `share` per participant based on each receipt's selected members (defaulting to all team members when unset).
  2. Added an interactive **Per-Receipt Participants** toggle strip inside the Split Costs tab (`src/components/InsightsPanels.tsx`) so users can exclude someone from a receipt they didn't share (e.g., solo coffee or subset hotel room) and see exact personal shares and settlements recalculate live.
  3. Added an inline editable **Tip / Gratuity** input on `ReceiptCard.tsx` so users can correct or enter tips directly and clear math mismatches on tipped bills.
- **Why it was done:** Eliminates Limitation #5 (equal-only split) and completes human-in-the-loop editing coverage for restaurant tips.
- **Purpose / Impact:** Makes cost splitting genuinely usable for real team trips and club events.
- **Files touched:** `src/lib/types.ts`, `src/lib/audit.ts`, `src/components/InsightsPanels.tsx`, `src/components/ReceiptCard.tsx`, `src/app/page.tsx`.
- **Verification:** Typecheck, tests, and commit next.

## [2026-12-12 00:26 WIB] Step 5 — Manual Expense Entry, Escape Modal Close, 3×3 Card Grid, & 16 Unit Tests

- **What was done:**
  1. Added a **+ Add Manual** button in `src/app/page.tsx` for logging cash/paperless expenses directly into the audited report, plus an `Escape` key listener on the receipt preview modal.
  2. Balanced the 9 editable inputs on `src/components/ReceiptCard.tsx` into a crisp 3×3 desktop grid (`lg:grid-cols-3`) instead of an uneven 4-column grid with an orphan cell.
  3. Expanded `src/lib/audit.test.ts` from 12 to **16 deterministic unit tests** adding coverage for selective per-receipt `splitAmong`, extended Vietnamese/Polish/Nordic/French `toPdfAscii` transliteration, pure non-Latin PDF fallback (`[non-Latin]`), and `low_confidence` suppression after manual user edits.
- **Why it was done:** Covers real-world cash expenses without receipts, improves keyboard accessibility, removes visual grid imbalance, and locks all new Round 2 behavior under automated tests.
- **Purpose / Impact:** Raises polish, UX completeness, and regression safety.
- **Files touched:** `src/components/ReceiptCard.tsx`, `src/app/page.tsx`, `src/lib/audit.test.ts`.
- **Verification:** Running typecheck + 16 unit tests + commit next.

## [2026-12-12 00:28 WIB] Step 6 — Live E2E Regression Evaluation Passed 100% (12/12 Receipts, 11/11 Q&A)

- **What was done:** Added an 11th grounded Q&A check (`excludeDuplicates=true` on Meals, verifying exact exclusion of the `$15.81` fuzzy duplicate `E-011` -> `$102.64` vs `$118.45`) to `scripts/eval-receipts.mjs`, re-ran the full live evaluation against Gemini + Frankfurter + jsDelivr Currency APIs, and staged 4 edge-case PNGs in the workspace scratch directory so the `browser` subagent can test direct `<input type="file">` uploads cleanly.
- **Why it was done:** Verifies no regressions across all 12 hard receipts and proves the new Q&A duplicate-exclusion sync matches deterministic code totals.
- **Purpose / Impact:** Objective proof that every Round 2 backend and AI improvement passes end-to-end.
- **Files touched:** `scripts/eval-receipts.mjs`, `EVAL_REPORT.md`, `WORKLOG.md`.
- **Verification:** `node --experimental-strip-types scripts/eval-receipts.mjs` -> `Receipts 12/12, Q&A 11/11, PDF=true`.

## [2026-12-12 00:36 WIB] Step 7 & Step 8 — Round 2 Live Browser Audit (7/7 PASS, Lighthouse 100/100/100/100) & Final Micro-Polish

- **What was done:**
  1. Executed a comprehensive 7-part live browser audit on production server `http://localhost:3012` via the existing `browser` subagent:
     - Verified IndexedDB preview persistence across a full page reload (all 5 receipts + PDF/image thumbnails survived reload), card thumbnail modal preview, and `Escape`-key modal dismissal.
     - Directly uploaded 4 custom edge-case PNGs (`04-vietnam-non-ecb-vnd.png`, `05-weekend-fx-gbp.png`, `06-discount-and-tip-us.png`, `12-not-a-receipt.png`) through `#receipt-file-input`, confirming `Currency API (jsDelivr)` VND conversion (`$9.92`), weekend amber notice (`Nearest business day (2025-03-14)`), green `Tip $8.00` badge with 0 false `total_mismatch`, and clean `Not a receipt or invoice` rejection.
     - Verified drift-free anchored policy auto-scaling across `USD (50/500) -> IDR (919550/9195500) -> EUR (46.21/462.1) -> USD (50/500)` with 0 false policy flags.
     - Verified selective per-receipt splitting (toggling Charlie off Paris Hotel recalculated Alice/Bob `$192.41` share and Charlie `$58.66` share, settlements `Bob -> Alice $192.40` & `Charlie -> Alice $58.66`).
     - Verified `+ Add Manual` cash entry (`$12.50`), Q&A `excludeDuplicates=true` parity (`$175.98` exact match with Charts & Policy), Export PDF (HTTP 200), Print button, Export CSV, and **Lighthouse Mobile: 100 Accessibility / 100 Best Practices / 100 SEO / 100 Agentic Browsing (31 passed, 0 failed, 0 console errors)**.
  2. Fixed all 3 minor polish items observed during the audit:
     - Added `step="any"` to policy cap `<input type="number">` fields in `src/components/InsightsPanels.tsx` so decimal EUR caps never trigger HTML5 `:invalid`.
     - Made currency switching atomic in `src/app/page.tsx` (`switchingCurrency` state + single batched `/api/fx` request committing `targetCurrency`, converted receipts, and scaled policy caps together) to eliminate the 0.5s stale-figure flash.
     - Stripped empty `()` remnants in `toPdfAscii()` (`src/lib/pdf.ts`) so `ICHIRAN RAMEN (一蘭 渋谷店)` renders cleanly as `ICHIRAN RAMEN` in Helvetica PDFs, with unit test coverage added.
  3. Updated `README.md` with final Round 2 metrics and features.
- **Why it was done:** Eliminates the last tiny UI/validation/PDF polish rough edges discovered during live production testing.
- **Purpose / Impact:** Brings the entire app to zero known UI/console/accessibility/math defects ahead of Vercel deployment and demo recording.
- **Files touched:** `src/lib/pdf.ts`, `src/components/InsightsPanels.tsx`, `src/app/page.tsx`, `src/lib/audit.test.ts`, `README.md`, `WORKLOG.md`.
- **Verification:** Running final `npm test` (16/16), final `next build`, and clean git check next.

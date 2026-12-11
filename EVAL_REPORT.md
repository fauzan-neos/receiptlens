# ReceiptLens — End-to-End Evaluation Report

**Run Timestamp:** 2026-12-11T17:27:47.259Z
**Model:** `gemini-3.5-flash-lite`
**Reporting Currency:** USD
**Receipt Extraction & Audit Score:** 12/12
**Grounded Q&A Score:** 11/11
**Multi-Script PDF Export Valid:** PASS (9825 bytes)

## 1. Receipt Edge-Case Results

| ID | Case | Extracted | FX Conversion | Flags | Status |
|---|---|---|---|---|---|
| E-001 | Japanese Kanji/Kana (JPY) | 一蘭 渋谷店 (ICHIRAN) · 2025-03-14 · 1419 JPY | $9.55 (Frankfurter (ECB) @ 2025-03-14) | OK | PASS |
| E-002 | Indonesian dot thousands (IDR) | GRAMEDIA GRAND INDONESIA · 2025-03-19 · 1387500 IDR | $83.96 (Frankfurter (ECB) @ 2025-03-19) | OK | PASS |
| E-003 | German comma decimals & umlauts (EUR) | Bäckerei Müller Berlin · 2025-03-17 · 14.5 EUR | $15.81 (Frankfurter (ECB) @ 2025-03-17) | duplicate | PASS |
| E-004 | Non-ECB currency fallback (VND) | PHO THIN 13 LO DUC HANOI · 2025-03-20 · 253800 VND | $9.92 (Currency API (jsDelivr) @ 2025-03-20) | OK | PASS |
| E-005 | Weekend date nearest-business-day FX (GBP) | PRET A MANGER LONDON · 2025-03-16 · 16.4 GBP | $21.21 (Frankfurter (ECB) @ 2025-03-14) | OK | PASS |
| E-006 | US receipt with coupon discount + tip (USD) | NOODLE BAR SAN FRANCISCO · 2025-03-19 · 46.15 USD | $46.15 (Same currency @ 2025-03-19) | OK | PASS |
| E-007 | Zero-tax receipt (SGD) | COMFORTDELGRO TAXI SG · 2025-03-19 · 29.4 SGD | $22.05 (Frankfurter (ECB) @ 2025-03-19) | OK | PASS |
| E-008 | 2-page SaaS PDF invoice (EUR) | CLOUDCRAFT GMBH · 2025-03-24 · 618.8 EUR | $669.79 (Frankfurter (ECB) @ 2025-03-24) | policy_violation | PASS |
| E-009 | Tilted low-contrast thermal photo (USD) | TARGET EXPRESS CHICAGO · 2025-03-23 · 34.71 USD | $34.71 (Same currency @ 2025-03-23) | OK | PASS |
| E-010 | Online ride-hailing screenshot (USD) | Uber · 2025-03-25 · 27.8 USD | $27.8 (Same currency @ 2025-03-25) | OK | PASS |
| E-011 | Content duplicate (different file hash, same EUR receipt) | Bäckerei Müller Berlin · 2025-03-17 · 14.5 EUR | $15.81 (Frankfurter (ECB) @ 2025-03-17) | duplicate | PASS |
| E-012 | Adversarial non-receipt image (standup notes) | null (unreadable=true) | — | unreadable, missing_fields | PASS |

## 2. Grounded Q&A Accuracy Results

| Question | Cited IDs | Verified Sum | Status |
|---|---|---|---|
| What is the total spending across all receipts in USD? | E-001, E-002, E-003, E-004, E-005, E-006, E-007, E-008, E-009, E-010, E-011, E-012 | 956.76 | PASS |
| How much did we spend on Meals? | E-001, E-003, E-004, E-005, E-006, E-011 | 118.45 | PASS |
| How much did we spend on Meals (excluding duplicates)? | E-001, E-003, E-004, E-005, E-006, E-011 | 102.64 | PASS |
| How much did we spend on Meals in March 2025? | E-001, E-003, E-004, E-005, E-006, E-011 | 118.45 | PASS |
| How much did Alice pay in total? | E-001, E-003, E-005, E-007, E-009, E-011 | 119.14 | PASS |
| How much did Bob pay in total? | E-002, E-004, E-006, E-008, E-010, E-012 | 837.62 | PASS |
| Which single receipt cost the most? | E-008 | 669.79 | PASS |
| Which receipts are flagged as duplicates? | E-003, E-011 | 31.62 | PASS |
| Which receipt exceeded the $500 single-expense policy cap? | E-008 | 669.79 | PASS |
| Which receipt is unreadable or not a valid receipt? | E-012 | — | PASS |
| How much did we spend on flights to Antarctica in December 2024? | none | — | PASS |

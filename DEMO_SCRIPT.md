# ReceiptLens — 3-Minute Demo Video Script

**Target Duration:** 2 minutes 45 seconds (under the 3:00 limit)  
**Track:** PS-02 — AI for Work (Edvinci AI Hackathon)  
**Recording Tip:** Record at 1280×800 or 1920×1080 (100% browser zoom) with the live deployed URL open and receipts cleared before pressing record.

---

## [0:00 – 0:25] The Problem (25s)

- **Screen:** Show a messy folder of 5 multilingual receipts (Japanese Kanji PNG, French Hotel PDF, Indonesian dinner receipt, US coffee receipt, blurry cropped photo).
- **Narration:**  
  "Every freelancer, startup team, or student treasurer ends the month with the same headache: a pile of receipts in different languages, currencies, and formats — JPGs, PDFs, blurry phone shots. Typing them into a spreadsheet, looking up historical exchange rates, catching duplicates, and spotting math errors takes hours — and asking a generic chatbot to do currency math silently hallucinates numbers."

## [0:25 – 1:10] Batch Extraction + Real Historical FX + Guardrails (45s)

- **Screen:** Switch to live **ReceiptLens** web app (`USD` selected). Click **Load 5 Samples** (or drag the 5 files from `public/samples/`). Show progress counter while extracting.
- **Narration:**  
  "Meet **ReceiptLens** — an AI expense report agent that splits the job cleanly between multimodal AI and deterministic code.  
  Watch as it processes five receipts at once: a Japanese Kanji ramen bill in Yen, a French hotel PDF invoice in Euros, an Indonesian dinner bill in Rupiah, a US coffee bill, and an intentionally blurry cropped photo.  
  Gemini extracts every field with per-field confidence scores — but it **never** guesses exchange rates. Our server fetches exact historical ECB rates for each receipt's date from the Frankfurter API, with automatic fallback for non-ECB currencies like Vietnamese Dong."
- **Screen:** Scroll down quickly over the 5 cards, pointing out:
  - Japanese Kanji receipt (`JPY -> USD @ 2025-03-14`)
  - French PDF (`EUR -> USD @ 2025-03-18`)
  - Indonesian dinner (`IDR -> USD @ 2025-03-21`, 2 policy violations: alcohol + >$50 meal cap)
  - US coffee receipt (`total_mismatch`: line items + tax = $13.05 vs printed $19.50)
  - Blurry cropped receipt (`unreadable` + `missing_fields` — zero invented numbers!)

## [1:10 – 1:45] Duplicate Catching + Human-in-the-Loop Edit + Live Currency Switch (35s)

- **Screen:**
  1. Upload `01-tokyo-ramen-jp.png` a second time -> point to the **amber Duplicate Banner** ("1 duplicate copy detected"). Toggle **Exclude duplicates from total**, then click **Remove 1 Duplicate**.
  2. Edit Blue Bottle Coffee's Original Total inline from `19.5` to `13.05` -> point to the `total_mismatch` warning vanishing, the blue `Edited` badge, and the KPI Total Spend dropping by `$6.45` live.
  3. Switch **Report Currency** from `USD` to `EUR` (watch every receipt recalculate with historical EUR rates), then back to `USD`.
- **Narration:**  
  "Upload the same receipt twice and SHA-256 plus content matching flags the duplicate immediately — you can exclude it from totals or remove it in one click.  
  And the user stays in control: when I fix Blue Bottle Coffee's total to $13.05, the math warning clears and report totals recalculate live. Switching the reporting currency to Euros re-runs real historical FX rates across the entire batch."

## [1:45 – 2:20] Grounded Q&A + Bonus Features (Charts, Policy, Cost Split) (35s)

- **Screen:**
  1. In **Ask Spending Q&A**, click *"How much did we spend on Meals?"* -> point to the answer, the clickable receipt badges (`R-001`, `R-003`, `R-004`), and the green **Verified sum ($92.25)** badge. Click `R-004` to show smooth scroll + blue highlight ring.
  2. Click **Charts & Policy** -> show Category & Weekly bar charts and editable spending policy caps.
  3. Click **Split Costs** -> change one receipt's `Paid By` to **Bob** -> show exact *"Who Owes Whom"* settlement updating live.
- **Narration:**  
  "Need answers fast? Ask in plain English. Every figure is backed by precomputed deterministic totals and clickable receipt citations that jump straight to the source receipt.  
  We also built spending charts by category and week, configurable policy limits, and team cost splitting showing exactly who owes whom."

## [2:20 – 2:45] Instant CSV & PDF Export + Engineering Proof (25s)

- **Screen:** Click **Export CSV** and **Export PDF** -> open the downloaded PDF briefly showing the clean landscape header, FX rates, flags, and exact matching TOTAL row.
- **Narration:**  
  "When ready, export a clean CSV or a formatted multi-page PDF report — every line adds up to the cent.  
  Under the hood, ReceiptLens includes automatic Gemini model fallback, client-side canvas image compression for large smartphone photos, and a 12-case multilingual evaluation suite passing 12/12 extractions and 10/10 grounded Q&A checks.  
  Try it live at the link in our submission — thanks for watching!"

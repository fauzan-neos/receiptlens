import {
  computeFlags,
  computeSummary,
  formatMoney,
  formatRate,
  getDuplicateCopyIds,
} from "./audit.ts";
import type { PolicyConfig, Receipt } from "./types.ts";

// Zero-dependency PDF 1.4 generator (Letter Landscape 792x612 pt) for clean multi-page expense reports
export function toPdfAscii(text: string): string {
  return text
    .replace(/ß/g, "ss")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "AE")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/ı/g, "i")
    .replace(/€/g, "EUR")
    .replace(/£/g, "GBP")
    .replace(/¥/g, "JPY")
    .replace(/₩/g, "KRW")
    .replace(/₫/g, "VND")
    .replace(/฿/g, "THB")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pdfStr(text: string): string {
  const clean = toPdfAscii(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  return `(${clean})`;
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 3))}...`;
}

export function buildExpenseReportPdf(
  receipts: Receipt[],
  targetCurrency: string,
  policy: PolicyConfig,
  excludeDuplicates = false
): Uint8Array {
  const summary = computeSummary(receipts, policy, excludeDuplicates);
  const duplicateCopyIds = excludeDuplicates ? getDuplicateCopyIds(receipts) : new Set<string>();
  const generatedDate = new Date().toISOString().slice(0, 10);

  const pageWidth = 792;
  const pageHeight = 612;
  const margin = 36;
  const contentWidth = pageWidth - margin * 2; // 720 pt

  const pages: string[] = [];
  let cmds: string[] = [];
  let y = pageHeight - margin;

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size = 9,
    font: "F1" | "F2" | "F3" = "F1",
    rgb: [number, number, number] = [0.06, 0.09, 0.16]
  ) => {
    cmds.push(
      `BT ${rgb[0]} ${rgb[1]} ${rgb[2]} rg /${font} ${size} Tf ${x.toFixed(1)} ${yPos.toFixed(1)} Td ${pdfStr(text)} Tj ET`
    );
  };

  const drawRect = (
    x: number,
    yPos: number,
    w: number,
    h: number,
    rgb: [number, number, number]
  ) => {
    cmds.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x.toFixed(1)} ${yPos.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) => {
    cmds.push(
      `0.82 0.85 0.89 RG ${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`
    );
  };

  // Column x-positions (Letter Landscape 720pt usable width, starting at x=36)
  const cols = {
    id: 42,
    date: 92,
    merchant: 158,
    category: 325,
    original: 398,
    fx: 492,
    converted: 604,
    flags: 682,
  };

  const startTableHeader = () => {
    drawRect(margin, y - 18, contentWidth, 18, [0.95, 0.96, 0.98]);
    drawText("ID", cols.id, y - 12.5, 8.5, "F2");
    drawText("Date", cols.date, y - 12.5, 8.5, "F2");
    drawText("Merchant", cols.merchant, y - 12.5, 8.5, "F2");
    drawText("Category", cols.category, y - 12.5, 8.5, "F2");
    drawText("Original", cols.original, y - 12.5, 8.5, "F2");
    drawText("FX Rate (Date)", cols.fx, y - 12.5, 8.5, "F2");
    drawText(`Converted (${targetCurrency})`, cols.converted, y - 12.5, 8.5, "F2");
    drawText("Status", cols.flags, y - 12.5, 8.5, "F2");
    y -= 20;
    drawLine(margin, y, margin + contentWidth, y, 0.8);
  };

  const startNewPage = (isFirst: boolean) => {
    if (!isFirst) {
      pages.push(cmds.join("\n"));
      cmds = [];
    }
    y = pageHeight - margin;

    if (isFirst) {
      // Dark Header Banner
      drawRect(margin, y - 54, contentWidth, 54, [0.06, 0.09, 0.16]);
      drawText("ReceiptLens Expense Report", margin + 16, y - 24, 16, "F2", [1, 1, 1]);
      drawText(
        `Generated: ${generatedDate}  |  Reporting Currency: ${targetCurrency}  |  FX Source: Frankfurter / ECB Historical Rates`,
        margin + 16,
        y - 42,
        8.5,
        "F1",
        [0.8, 0.85, 0.92]
      );
      drawText("TOTAL REIMBURSABLE", pageWidth - margin - 145, y - 20, 7.5, "F2", [0.7, 0.78, 0.88]);
      drawText(
        formatMoney(summary.totalConverted, targetCurrency),
        pageWidth - margin - 145,
        y - 41,
        15,
        "F2",
        [0.45, 0.93, 0.68]
      );
      y -= 66;

      // KPI Strip
      drawRect(margin, y - 34, contentWidth, 34, [0.97, 0.98, 0.99]);
      drawText(`Receipts: ${summary.receiptCount} (${summary.convertedCount} converted)`, margin + 12, y - 14, 9, "F2");
      drawText(
        `Converted Tax: ${formatMoney(summary.totalTaxConverted, targetCurrency)}`,
        margin + 210,
        y - 14,
        9,
        "F2"
      );
      drawText(
        `Flagged for Review: ${summary.flaggedCount} (${summary.duplicateCount} duplicates)`,
        margin + 420,
        y - 14,
        9,
        "F2",
        summary.flaggedCount > 0 ? [0.75, 0.32, 0.05] : [0.04, 0.5, 0.32]
      );

      const catSummary =
        summary.byCategory
          .slice(0, 5)
          .map((c) => `${c.category}: ${formatMoney(c.amount, targetCurrency)}`)
          .join("   |   ") || "No converted categories yet";
      drawText(truncate(`By Category: ${catSummary}`, 125), margin + 12, y - 27, 8, "F1", [0.35, 0.4, 0.48]);
      y -= 46;
    } else {
      drawText(`ReceiptLens Expense Report (continued) — ${generatedDate}`, margin, y - 12, 10, "F2");
      y -= 24;
    }

    startTableHeader();
  };

  startNewPage(true);

  receipts.forEach((r, index) => {
    if (y < margin + 46) {
      startNewPage(false);
    }

    const rFlags = computeFlags(r, receipts, policy);
    const rowH = 20;
    if (index % 2 === 1) {
      drawRect(margin, y - rowH, contentWidth, rowH, [0.985, 0.99, 0.995]);
    }

    const origText =
      r.total !== null && r.currency ? formatMoney(r.total, r.currency) : "Missing";
    const fxText = r.fx ? `${formatRate(r.fx.rate)} (${r.fx.rateDate})` : "Unconverted";
    const convText = duplicateCopyIds.has(r.id)
      ? "Excluded dup"
      : r.fx
        ? formatMoney(r.fx.convertedTotal, targetCurrency)
        : "-";
    const flagText = rFlags.length > 0 ? rFlags.map((f) => f.code).join(",") : "OK";

    const rawMerchant = r.merchant?.trim() || r.fileName;
    const merchantAscii = toPdfAscii(rawMerchant) || `${toPdfAscii(r.fileName) || r.id} [non-Latin]`;
    const textY = y - 13;
    drawText(r.id, cols.id, textY, 8.5, "F3");
    drawText(r.date ?? "-", cols.date, textY, 8.5, "F1");
    drawText(truncate(merchantAscii, 29), cols.merchant, textY, 8.5, "F1");
    drawText(truncate(r.category, 12), cols.category, textY, 8.5, "F1");
    drawText(truncate(origText, 16), cols.original, textY, 8.5, "F3");
    drawText(truncate(fxText, 21), cols.fx, textY, 7.8, "F3");
    drawText(truncate(convText, 14), cols.converted, textY, 8.5, "F2");
    drawText(
      truncate(flagText, 14),
      cols.flags,
      textY,
      7.5,
      "F2",
      rFlags.length > 0 ? [0.75, 0.2, 0.2] : [0.06, 0.5, 0.32]
    );

    y -= rowH;
    drawLine(margin, y, margin + contentWidth, y, 0.4);
  });

  // Total Footer Row
  if (y < margin + 34) {
    startNewPage(false);
  }
  drawRect(margin, y - 24, contentWidth, 24, [0.94, 0.95, 0.97]);
  drawText(`TOTAL (${receipts.length} receipts)`, cols.id, y - 15, 9.5, "F2");
  drawText(
    formatMoney(summary.totalConverted, targetCurrency),
    cols.converted,
    y - 15,
    9.5,
    "F2"
  );
  drawText(`${summary.flaggedCount} flagged`, cols.flags, y - 15, 8.5, "F2");

  // Footnote
  drawText(
    "All currency conversions computed deterministically from real historical exchange rates. Numbers are never invented by AI.",
    margin,
    margin - 12,
    7.5,
    "F1",
    [0.45, 0.5, 0.58]
  );

  pages.push(cmds.join("\n"));

  // Assemble PDF 1.4 document with Helvetica (F1), Helvetica-Bold (F2), Courier (F3)
  const objects: string[] = [];
  const pageObjIds: number[] = [];

  // Reserve 1=Catalog, 2=Pages, 3=F1, 4=F2, 5=F3
  objects.push(""); // 1 placeholder
  objects.push(""); // 2 placeholder
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");
  objects.push("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n");

  for (const stream of pages) {
    const contentId = objects.length + 1;
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
    const pageId = objects.length + 1;
    pageObjIds.push(pageId);
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> >>\nendobj\n`
    );
  }

  objects[0] = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj\n`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

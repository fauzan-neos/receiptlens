import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Generates a valid 2-page PDF 1.4 SaaS/cloud invoice (EUR) for multi-page PDF testing
const outDir = join("D:", "fauzan", "project", "hackathon", "receiptlens", "scripts", "eval-samples");
mkdirSync(outDir, { recursive: true });

const page1Lines = [
  "CLOUDCRAFT GMBH — SOFTWARE INVOICE (PAGE 1 OF 2)",
  "Torstrasse 101, 10119 Berlin, Germany",
  "VAT ID: DE301994812  |  Invoice #CC-2025-0324",
  "------------------------------------------------------------",
  "Invoice Date: 2025-03-24",
  "Bill To: ReceiptLens Engineering Team",
  "------------------------------------------------------------",
  "LINE ITEMS (PART 1):",
  "1. Managed Postgres Cluster (March 2025)          EUR 240.00",
  "2. Object Storage 500GB                           EUR  60.00",
  "3. CDN Egress & Edge Bandwidth                    EUR  85.00",
  "------------------------------------------------------------",
  "(Continued on Page 2 — see final totals on Page 2)",
];

const page2Lines = [
  "CLOUDCRAFT GMBH — SOFTWARE INVOICE (PAGE 2 OF 2)",
  "Invoice #CC-2025-0324  |  Date: 2025-03-24",
  "------------------------------------------------------------",
  "LINE ITEMS (PART 2):",
  "4. Observability & Log Retention                  EUR  95.00",
  "5. CI/CD Build Minutes Pack                       EUR  40.00",
  "------------------------------------------------------------",
  "Subtotal Net (EUR)                                EUR 520.00",
  "VAT / MwSt (19%)                                  EUR  98.80",
  "============================================================",
  "GRAND TOTAL DUE (EUR):                            EUR 618.80",
  "============================================================",
  "Status: PAID via SEPA Direct Debit",
];

function escapePdfText(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function makeStream(lines) {
  let stream = "BT\n/F1 11 Tf\n50 750 Td\n18 TL\n";
  for (const line of lines) {
    stream += `(${escapePdfText(line)}) Tj T*\n`;
  }
  stream += "ET\n";
  return stream;
}

const s1 = makeStream(page1Lines);
const s2 = makeStream(page2Lines);

const objects = [
  "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
  "2 0 obj\n<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>\nendobj\n",
  "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n",
  `4 0 obj\n<< /Length ${Buffer.byteLength(s1, "utf8")} >>\nstream\n${s1}endstream\nendobj\n`,
  "5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n",
  `6 0 obj\n<< /Length ${Buffer.byteLength(s2, "utf8")} >>\nstream\n${s2}endstream\nendobj\n`,
  "7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
];

let pdf = "%PDF-1.4\n";
const offsets = [0];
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

writeFileSync(join(outDir, "08-multipage-invoice-eur.pdf"), pdf, "utf8");
console.log("Generated 08-multipage-invoice-eur.pdf (2 pages) successfully.");

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Generates a valid single-page PDF 1.4 French hotel invoice (zero external deps)
const outDir = join("D:", "fauzan", "project", "hackathon", "receiptlens", "public", "samples");
mkdirSync(outDir, { recursive: true });

const lines = [
  "HOTEL LE MARAIS PARIS",
  "14 Rue des Francs-Bourgeois, 75003 Paris, France",
  "SIRET: 412 889 001 00024  |  TVA: FR88412889001",
  "------------------------------------------------------------",
  "FACTURE / INVOICE #FR-2025-0318",
  "Date de facture: 18/03/2025",
  "Client: Hackathon Demo Guest",
  "------------------------------------------------------------",
  "Chambre Standard (2 nuits, 16-18 mars)       EUR 210.00",
  "Petit-dejeuner continental (2x)               EUR  28.00",
  "Taxe de sejour (City Tax)                     EUR   7.00",
  "------------------------------------------------------------",
  "Sous-total HT                                 EUR 222.73",
  "TVA (10%)                                     EUR  22.27",
  "============================================================",
  "TOTAL TTC A PAYER (EUR):                      EUR 245.00",
  "============================================================",
  "Statut: PAYE par Carte Bancaire (Mastercard)",
  "Merci pour votre sejour a Paris!",
];

function escapePdfText(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

let stream = "BT\n/F1 11 Tf\n50 760 Td\n16 TL\n";
for (const line of lines) {
  stream += `(${escapePdfText(line)}) Tj T*\n`;
}
stream += "ET\n";

const objects = [
  "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
  "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
  "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
  `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`,
  "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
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

writeFileSync(join(outDir, "02-paris-hotel-fr.pdf"), pdf, "utf8");
console.log("Generated 02-paris-hotel-fr.pdf successfully.");

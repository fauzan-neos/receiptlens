import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { convertReceiptAmounts } from "@/lib/fx";
import { extractReceiptWithGemini } from "@/lib/gemini";

export const maxDuration = 60;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const targetCurrency = String(formData.get("targetCurrency") || "USD").toUpperCase();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing receipt file" }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: `Unsupported file type: ${file.type || "unknown"}. Use JPG, PNG, WebP, or PDF.` },
        { status: 400 }
      );
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File must be between 1 byte and 10 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const clientHashRaw = formData.get("clientFileHash");
    const clientHash =
      typeof clientHashRaw === "string" && /^[a-f0-9]{64}$/i.test(clientHashRaw.trim())
        ? clientHashRaw.trim().toLowerCase()
        : null;
    const fileHash = clientHash ?? createHash("sha256").update(buffer).digest("hex");
    const base64 = buffer.toString("base64");

    const extracted = await extractReceiptWithGemini(base64, file.type, file.name);
    const fx = await convertReceiptAmounts({
      date: extracted.date,
      currency: extracted.currency,
      total: extracted.total,
      tax: extracted.tax,
      targetCurrency,
    });

    return NextResponse.json({
      fileName: file.name,
      mimeType: file.type,
      fileHash,
      ...extracted,
      fx,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to extract receipt";
    const status = /GEMINI_API_KEY/i.test(message) ? 500 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

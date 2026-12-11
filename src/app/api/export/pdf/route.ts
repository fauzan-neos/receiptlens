import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { buildExpenseReportPdf } from "@/lib/pdf";
import type { PolicyConfig, Receipt } from "@/lib/types";

export const maxDuration = 60;

const DEFAULT_POLICY: PolicyConfig = {
  enabled: true,
  maxMealAmount: 50,
  maxSingleExpense: 500,
  blockAlcohol: true,
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      receipts?: Receipt[];
      targetCurrency?: string;
      policy?: PolicyConfig;
      excludeDuplicates?: boolean;
    };

    const receipts = Array.isArray(body.receipts) ? body.receipts : [];
    const targetCurrency = String(body.targetCurrency || "USD").trim().toUpperCase();
    const policy = body.policy ?? DEFAULT_POLICY;
    const excludeDuplicates = Boolean(body.excludeDuplicates);

    const pdfBytes = buildExpenseReportPdf(receipts, targetCurrency, policy, excludeDuplicates);
    const fileName = `receiptlens-expense-report-${new Date().toISOString().slice(0, 10)}.pdf`;

    // Save locally to public/export/ in dev; skipped safely on read-only serverless (Vercel)
    let savedPath = "";
    if (!process.env.VERCEL) {
      try {
        const exportDir = join(process.cwd(), "public", "export");
        await mkdir(exportDir, { recursive: true });
        await writeFile(join(exportDir, fileName), pdfBytes);
        savedPath = `public/export/${fileName}`;
      } catch {
        // Ignore filesystem write errors in read-only environments
      }
    }

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        ...(savedPath ? { "X-Saved-Path": savedPath } : {}),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate PDF";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

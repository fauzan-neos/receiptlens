import { NextResponse } from "next/server";
import { answerSpendingQuestion } from "@/lib/gemini";
import type { Receipt } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      receipts?: Receipt[];
      targetCurrency?: string;
    };

    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json({ error: "Question is required" }, { status: 400 });
    }
    const receipts = Array.isArray(body.receipts) ? body.receipts : [];
    if (receipts.length === 0) {
      return NextResponse.json({
        answer: "No receipts uploaded yet. Upload at least one receipt to ask spending questions.",
        citedReceiptIds: [],
        breakdown: [],
      });
    }

    const targetCurrency = String(body.targetCurrency || "USD").trim().toUpperCase();
    const result = await answerSpendingQuestion(question, receipts, targetCurrency);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to answer question";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

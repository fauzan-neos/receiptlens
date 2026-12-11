import { NextResponse } from "next/server";
import { convertReceiptAmounts } from "@/lib/fx";
import type { FxConversion } from "@/lib/types";

export const maxDuration = 60;

interface FxRequestItem {
  id: string;
  date: string | null;
  currency: string | null;
  total: number | null;
  tax: number | null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      items?: FxRequestItem[];
      targetCurrency?: string;
    };

    const items = Array.isArray(body.items) ? body.items : [];
    const targetCurrency = String(body.targetCurrency || "USD").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(targetCurrency)) {
      return NextResponse.json({ error: "Invalid targetCurrency" }, { status: 400 });
    }

    const entries = await Promise.all(
      items.map(async (item): Promise<[string, FxConversion | null]> => {
        const fx = await convertReceiptAmounts({
          date: item.date,
          currency: item.currency,
          total: item.total,
          tax: item.tax,
          targetCurrency,
        });
        return [item.id, fx];
      })
    );

    return NextResponse.json({
      conversions: Object.fromEntries(entries),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "FX conversion failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

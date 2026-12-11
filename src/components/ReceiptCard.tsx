"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Trash2,
  Wine,
} from "lucide-react";
import { formatMoney, formatRate } from "@/lib/audit";
import { CATEGORIES, type Category, type Receipt, type ReceiptFlag } from "@/lib/types";

interface ReceiptCardProps {
  receipt: Receipt;
  flags: ReceiptFlag[];
  people: string[];
  highlighted: boolean;
  fxLoading: boolean;
  excludedAsDuplicate?: boolean;
  onUpdate: (id: string, field: keyof Receipt, value: unknown) => void;
  onDelete: (id: string) => void;
  onPreview: (receipt: Receipt) => void;
}

function ConfidencePill({
  score,
  edited,
  missing,
}: {
  score: number;
  edited: boolean;
  missing: boolean;
}) {
  if (edited) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
        <CheckCircle2 className="h-2.5 w-2.5" />
        Edited
      </span>
    );
  }
  if (missing) {
    return (
      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
        Missing
      </span>
    );
  }
  const pct = Math.round(score * 100);
  const cls =
    score >= 0.85
      ? "bg-emerald-50 text-emerald-700"
      : score >= 0.7
        ? "bg-amber-50 text-amber-700"
        : "bg-rose-50 text-rose-700";
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${cls}`}>
      {pct}%
    </span>
  );
}

export function ReceiptCard({
  receipt,
  flags,
  people,
  highlighted,
  fxLoading,
  excludedAsDuplicate = false,
  onUpdate,
  onDelete,
  onPreview,
}: ReceiptCardProps) {
  const [showItems, setShowItems] = useState(false);
  const edited = new Set(receipt.userEditedFields);
  const hasError = flags.some((f) => f.severity === "error");
  const hasWarning = flags.some((f) => f.severity === "warning");

  const borderClass = highlighted
    ? "border-blue-500 ring-2 ring-blue-200"
    : hasError
      ? "border-rose-300"
      : hasWarning
        ? "border-amber-300"
        : "border-slate-200";

  return (
    <article
      id={`receipt-${receipt.id}`}
      className={`rounded-xl border bg-white p-4 shadow-xs transition-all ${borderClass}`}
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          {receipt.previewDataUrl && (
            <button
              type="button"
              onClick={() => onPreview(receipt)}
              aria-label={`Preview ${receipt.fileName}`}
              title="Click to inspect original receipt"
              className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:border-slate-400"
            >
              {receipt.mimeType === "application/pdf" ? (
                <FileText className="h-5 w-5 text-rose-600" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receipt.previewDataUrl}
                  alt={receipt.fileName}
                  className="h-full w-full object-cover"
                />
              )}
            </button>
          )}
          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
            {receipt.id}
          </span>
          <span className="max-w-[240px] truncate text-sm font-medium text-slate-700" title={receipt.fileName}>
            {receipt.fileName}
          </span>
          {receipt.language && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
              {receipt.language}
            </span>
          )}
          {receipt.containsAlcohol && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">
              <Wine className="h-3 w-3" />
              Alcohol
            </span>
          )}
          {typeof receipt.tip === "number" && receipt.tip > 0 && receipt.currency && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              Tip {formatMoney(receipt.tip, receipt.currency)}
            </span>
          )}
          {excludedAsDuplicate && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Excluded from total
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="text-right">
            <div
              className={`text-base font-bold ${
                excludedAsDuplicate ? "text-slate-400 line-through" : "text-slate-900"
              }`}
            >
              {fxLoading
                ? "Converting..."
                : receipt.fx
                  ? formatMoney(receipt.fx.convertedTotal, receipt.fx.targetCurrency)
                  : "Unconverted"}
            </div>
            {receipt.fx && (
              <div className="text-[11px] text-slate-500">
                1 {receipt.currency} = {formatRate(receipt.fx.rate)} {receipt.fx.targetCurrency} ·{" "}
                {receipt.fx.rateDate} ({receipt.fx.source})
              </div>
            )}
            {receipt.fx?.note && (
              <div className="text-[10px] font-medium text-amber-700">{receipt.fx.note}</div>
            )}
          </div>

          {receipt.previewDataUrl && (
            <button
              type="button"
              onClick={() => onPreview(receipt)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              title="View original receipt"
            >
              {receipt.mimeType === "application/pdf" ? (
                <FileText className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(receipt.id)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            title="Remove receipt"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Flags */}
      {flags.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {flags.map((flag, idx) => (
            <div
              key={`${flag.code}-${idx}`}
              className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                flag.severity === "error"
                  ? "bg-rose-50 text-rose-800"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{flag.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Editable fields grid (9 fields -> balanced 3x3 on desktop) */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Merchant</span>
            <ConfidencePill
              score={receipt.confidence.merchant}
              edited={edited.has("merchant")}
              missing={!receipt.merchant}
            />
          </div>
          <input
            id={`merchant-${receipt.id}`}
            name={`merchant-${receipt.id}`}
            type="text"
            value={receipt.merchant ?? ""}
            placeholder="Enter merchant"
            onChange={(e) => onUpdate(receipt.id, "merchant", e.target.value || null)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Date</span>
            <ConfidencePill
              score={receipt.confidence.date}
              edited={edited.has("date")}
              missing={!receipt.date}
            />
          </div>
          <input
            id={`date-${receipt.id}`}
            name={`date-${receipt.id}`}
            type="date"
            value={receipt.date ?? ""}
            onChange={(e) => onUpdate(receipt.id, "date", e.target.value || null)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Original Total</span>
            <ConfidencePill
              score={receipt.confidence.total}
              edited={edited.has("total")}
              missing={receipt.total === null}
            />
          </div>
          <input
            id={`total-${receipt.id}`}
            name={`total-${receipt.id}`}
            type="number"
            step="any"
            value={receipt.total ?? ""}
            placeholder="0.00"
            onChange={(e) => {
              const val = e.target.value === "" ? null : Number(e.target.value);
              onUpdate(receipt.id, "total", Number.isFinite(val) ? val : null);
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Currency (ISO)</span>
            <ConfidencePill
              score={receipt.confidence.currency}
              edited={edited.has("currency")}
              missing={!receipt.currency}
            />
          </div>
          <input
            id={`currency-${receipt.id}`}
            name={`currency-${receipt.id}`}
            type="text"
            maxLength={3}
            value={receipt.currency ?? ""}
            placeholder="USD"
            onChange={(e) =>
              onUpdate(
                receipt.id,
                "currency",
                e.target.value.trim().toUpperCase() || null
              )
            }
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-sm uppercase text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Tax</span>
            <ConfidencePill
              score={receipt.confidence.tax}
              edited={edited.has("tax")}
              missing={false}
            />
          </div>
          <input
            id={`tax-${receipt.id}`}
            name={`tax-${receipt.id}`}
            type="number"
            step="any"
            value={receipt.tax ?? ""}
            placeholder="None shown"
            onChange={(e) => {
              const val = e.target.value === "" ? null : Number(e.target.value);
              onUpdate(receipt.id, "tax", Number.isFinite(val) ? val : null);
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Tip / Gratuity</span>
            {edited.has("tip") && (
              <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                <CheckCircle2 className="h-2.5 w-2.5" />
                Edited
              </span>
            )}
          </div>
          <input
            id={`tip-${receipt.id}`}
            name={`tip-${receipt.id}`}
            type="number"
            step="any"
            value={receipt.tip ?? ""}
            placeholder="None shown"
            onChange={(e) => {
              const val = e.target.value === "" ? null : Number(e.target.value);
              onUpdate(receipt.id, "tip", Number.isFinite(val) ? val : null);
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Category</span>
            <ConfidencePill
              score={receipt.confidence.category}
              edited={edited.has("category")}
              missing={false}
            />
          </div>
          <select
            id={`category-${receipt.id}`}
            name={`category-${receipt.id}`}
            value={receipt.category}
            onChange={(e) => onUpdate(receipt.id, "category", e.target.value as Category)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <div className="mb-1 text-[11px] font-medium text-slate-500">Paid By</div>
          <select
            id={`paidby-${receipt.id}`}
            name={`paidby-${receipt.id}`}
            value={people.includes(receipt.paidBy) ? receipt.paidBy : people[0] || "Me"}
            onChange={(e) => onUpdate(receipt.id, "paidBy", e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {people.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end">
          {receipt.lineItems.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowItems((s) => !s)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <span>{receipt.lineItems.length} line items</span>
              {showItems ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          ) : (
            <div className="w-full rounded-lg border border-dashed border-slate-200 px-2.5 py-1.5 text-center text-xs text-slate-600">
              No line items
            </div>
          )}
        </div>
      </div>

      {/* Expandable line items */}
      {showItems && receipt.lineItems.length > 0 && (
        <div className="mt-3 rounded-lg bg-slate-50 p-3">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Extracted Line Items
          </div>
          <ul className="divide-y divide-slate-200 text-xs">
            {receipt.lineItems.map((item, i) => (
              <li key={i} className="flex items-center justify-between py-1">
                <span className="text-slate-700">{item.description}</span>
                <span className="font-mono text-slate-900">
                  {item.amount !== null && receipt.currency
                    ? formatMoney(item.amount, receipt.currency)
                    : item.amount ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CopyMinus,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { InsightsPanels } from "@/components/InsightsPanels";
import { ReceiptCard } from "@/components/ReceiptCard";
import {
  buildCsv,
  computeFlags,
  computeSummary,
  formatMoney,
  formatRate,
  getDuplicateCopyIds,
} from "@/lib/audit";
import { prepareReceiptUpload } from "@/lib/client-image";
import {
  clearAllPreviews,
  deletePreview,
  loadAllPreviews,
  savePreview,
} from "@/lib/preview-store";
import {
  CATEGORIES,
  TARGET_CURRENCIES,
  type FxConversion,
  type PolicyConfig,
  type Receipt,
} from "@/lib/types";

const STORAGE_KEY = "receiptlens_state_v1";

const SAMPLE_FILES = [
  { url: "/samples/01-tokyo-ramen-jp.png", name: "01-tokyo-ramen-jp.png", type: "image/png" },
  { url: "/samples/02-paris-hotel-fr.pdf", name: "02-paris-hotel-fr.pdf", type: "application/pdf" },
  { url: "/samples/03-jakarta-dinner-id.png", name: "03-jakarta-dinner-id.png", type: "image/png" },
  { url: "/samples/04-coffee-mismatch-us.png", name: "04-coffee-mismatch-us.png", type: "image/png" },
  { url: "/samples/05-blurry-cropped.png", name: "05-blurry-cropped.png", type: "image/png" },
];

const DEFAULT_POLICY: PolicyConfig = {
  enabled: true,
  maxMealAmount: 50,
  maxSingleExpense: 500,
  blockAlcohol: true,
};

function readAsDataUrl(file: File): Promise<string | undefined> {
  if (file.size > 3 * 1024 * 1024) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

export default function HomePage() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [targetCurrency, setTargetCurrency] = useState<string>("USD");
  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);
  const [people, setPeople] = useState<string[]>(["Alice", "Bob"]);
  const [processing, setProcessing] = useState<{ done: number; total: number; current: string } | null>(null);
  const [failedUploads, setFailedUploads] = useState<{ file: File; error: string }[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fxLoadingIds, setFxLoadingIds] = useState<Set<string>>(new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<Receipt | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [switchingCurrency, setSwitchingCurrency] = useState(false);
  const [excludeDuplicates, setExcludeDuplicates] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "flagged">("all");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fxTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const nextCounterRef = useRef<number>(1);
  const hydratedRef = useRef<boolean>(false);
  const policyAnchorRef = useRef<{
    currency: string;
    maxMealAmount: number | null;
    maxSingleExpense: number | null;
  }>({
    currency: "USD",
    maxMealAmount: DEFAULT_POLICY.maxMealAmount,
    maxSingleExpense: DEFAULT_POLICY.maxSingleExpense,
  });

  // Hydrate from localStorage + re-attach persisted IndexedDB previews
  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            receipts?: Receipt[];
            targetCurrency?: string;
            policy?: PolicyConfig;
            people?: string[];
            excludeDuplicates?: boolean;
          };
          if (Array.isArray(parsed.receipts)) {
            const previews = await loadAllPreviews();
            if (!active) return;
            const withPreviews = parsed.receipts.map((r) => ({
              ...r,
              previewDataUrl: previews.get(r.id) ?? r.previewDataUrl,
            }));
            setReceipts(withPreviews);
            const maxNum = parsed.receipts.reduce((max, r) => {
              const n = Number(r.id.replace(/\D/g, ""));
              return Number.isFinite(n) && n > max ? n : max;
            }, 0);
            nextCounterRef.current = maxNum + 1;
          }
          if (parsed.targetCurrency) setTargetCurrency(parsed.targetCurrency);
          if (parsed.policy) {
            setPolicy(parsed.policy);
            policyAnchorRef.current = {
              currency: parsed.targetCurrency || "USD",
              maxMealAmount: parsed.policy.maxMealAmount,
              maxSingleExpense: parsed.policy.maxSingleExpense,
            };
          }
          if (Array.isArray(parsed.people) && parsed.people.length > 0) setPeople(parsed.people);
          if (typeof parsed.excludeDuplicates === "boolean") {
            setExcludeDuplicates(parsed.excludeDuplicates);
          }
        }
      } catch {
        // Ignore corrupt storage
      }
      if (active) hydratedRef.current = true;
    }
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Persist metadata to localStorage (binary previews live in IndexedDB)
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      const slimReceipts = receipts.map(({ previewDataUrl: _omit, ...rest }) => rest);
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          receipts: slimReceipts,
          targetCurrency,
          policy,
          people,
          excludeDuplicates,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [receipts, targetCurrency, policy, people, excludeDuplicates]);

  // Close preview modal on Escape key
  useEffect(() => {
    if (!previewReceipt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewReceipt(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewReceipt]);

  const flagsById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeFlags>>();
    for (const r of receipts) {
      map.set(r.id, computeFlags(r, receipts, policy));
    }
    return map;
  }, [receipts, policy]);

  const duplicateCopyIds = useMemo(() => getDuplicateCopyIds(receipts), [receipts]);

  const summary = useMemo(
    () => computeSummary(receipts, policy, excludeDuplicates),
    [receipts, policy, excludeDuplicates]
  );

  const visibleReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receipts.filter((r) => {
      if (filterMode === "flagged" && (flagsById.get(r.id)?.length ?? 0) === 0) return false;
      if (filterCategory !== "ALL" && r.category !== filterCategory) return false;
      if (q) {
        const hay = `${r.id} ${r.merchant ?? ""} ${r.fileName} ${r.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [receipts, flagsById, filterMode, filterCategory, searchQuery]);

  const processFiles = useCallback(
    async (files: File[], isRetry = false) => {
      if (files.length === 0) return;
      setActionError(null);
      if (!isRetry) setFailedUploads([]);
      setProcessing({ done: 0, total: files.length, current: files[0].name });

      const errors: { file: File; error: string }[] = [];
      let completed = 0;

      // Process with concurrency limit of 2 to respect free-tier Gemini RPM
      const queue = [...files];
      const worker = async () => {
        while (queue.length > 0) {
          const file = queue.shift();
          if (!file) break;
          setProcessing({ done: completed, total: files.length, current: file.name });

          try {
            const { uploadFile, originalHash } = await prepareReceiptUpload(file);
            const previewDataUrl = await readAsDataUrl(uploadFile);
            const fd = new FormData();
            fd.append("file", uploadFile);
            fd.append("targetCurrency", targetCurrency);
            if (originalHash) fd.append("clientFileHash", originalHash);

            const res = await fetch("/api/extract", { method: "POST", body: fd });
            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || `HTTP ${res.status}`);
            }

            const id = `R-${String(nextCounterRef.current++).padStart(3, "0")}`;
            if (previewDataUrl) {
              void savePreview(id, previewDataUrl);
            }
            const newReceipt: Receipt = {
              id,
              fileName: file.name,
              mimeType: data.mimeType,
              fileHash: data.fileHash,
              previewDataUrl,
              merchant: data.merchant,
              date: data.date,
              total: data.total,
              subtotal: data.subtotal,
              tax: data.tax,
              tip: data.tip ?? null,
              currency: data.currency,
              category: data.category,
              language: data.language,
              containsAlcohol: Boolean(data.containsAlcohol),
              lineItems: data.lineItems ?? [],
              confidence: data.confidence,
              isUnreadable: Boolean(data.isUnreadable),
              unreadableReason: data.unreadableReason ?? null,
              fx: data.fx ?? null,
              paidBy: people[0] || "Alice",
              userEditedFields: [],
            };

            setReceipts((prev) => [...prev, newReceipt]);
          } catch (err) {
            errors.push({
              file,
              error: err instanceof Error ? err.message : "Extraction failed",
            });
          } finally {
            completed++;
            setProcessing({ done: completed, total: files.length, current: file.name });
          }
        }
      };

      await Promise.all([worker(), worker()]);
      setProcessing(null);
      if (isRetry) {
        const retriedFiles = new Set(files);
        setFailedUploads((prev) => [
          ...prev.filter((item) => !retriedFiles.has(item.file)),
          ...errors,
        ]);
      } else if (errors.length > 0) {
        setFailedUploads(errors);
      }
    },
    [targetCurrency, people]
  );

  async function handleLoadSamples() {
    if (processing) return;
    setActionError(null);
    setFailedUploads([]);
    try {
      const files = await Promise.all(
        SAMPLE_FILES.map(async (s) => {
          const res = await fetch(s.url);
          if (!res.ok) throw new Error(`Missing sample ${s.name}`);
          const blob = await res.blob();
          return new File([blob], s.name, { type: s.type });
        })
      );
      await processFiles(files);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load sample receipts");
    }
  }

  async function reconvertReceipts(items: Receipt[], newTarget: string) {
    if (items.length === 0) return;
    const ids = items.map((r) => r.id);
    setFxLoadingIds((prev) => new Set([...prev, ...ids]));
    try {
      const res = await fetch("/api/fx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetCurrency: newTarget,
          items: items.map((r) => ({
            id: r.id,
            date: r.date,
            currency: r.currency,
            total: r.total,
            tax: r.tax,
          })),
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { conversions: Record<string, FxConversion | null> };
      setReceipts((prev) =>
        prev.map((r) =>
          r.id in data.conversions ? { ...r, fx: data.conversions[r.id] } : r
        )
      );
    } finally {
      setFxLoadingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }
  }

  function handlePolicyChange(nextPolicy: PolicyConfig) {
    setPolicy(nextPolicy);
    policyAnchorRef.current = {
      currency: targetCurrency,
      maxMealAmount: nextPolicy.maxMealAmount,
      maxSingleExpense: nextPolicy.maxSingleExpense,
    };
  }

  async function handleCurrencyChange(newTarget: string) {
    if (newTarget === targetCurrency) return;
    setSwitchingCurrency(true);

    const anchor = policyAnchorRef.current;
    const needsPolicyFx =
      (anchor.maxMealAmount !== null || anchor.maxSingleExpense !== null) &&
      newTarget !== anchor.currency;

    const fxItems = receipts.map((r) => ({
      id: r.id,
      date: r.date,
      currency: r.currency,
      total: r.total,
      tax: r.tax,
    }));
    if (needsPolicyFx) {
      fxItems.push({
        id: "__policy__",
        date: null,
        currency: anchor.currency,
        total: 1,
        tax: null,
      });
    }

    try {
      let conversions: Record<string, FxConversion | null> = {};
      if (fxItems.length > 0) {
        const res = await fetch("/api/fx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetCurrency: newTarget, items: fxItems }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            conversions: Record<string, FxConversion | null>;
          };
          conversions = data.conversions;
        }
      }

      // Commit currency, converted receipts, and scaled policy caps atomically to prevent stale-figure flash
      setTargetCurrency(newTarget);
      if (receipts.length > 0) {
        setReceipts((prev) =>
          prev.map((r) => (r.id in conversions ? { ...r, fx: conversions[r.id] } : r))
        );
      }

      if (anchor.maxMealAmount !== null || anchor.maxSingleExpense !== null) {
        if (newTarget === anchor.currency) {
          setPolicy((p) => ({
            ...p,
            maxMealAmount: anchor.maxMealAmount,
            maxSingleExpense: anchor.maxSingleExpense,
          }));
        } else {
          const rate = conversions.__policy__?.rate;
          if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
            const zeroDec = newTarget === "JPY" || newTarget === "IDR";
            const scaleAmt = (val: number | null) =>
              val === null
                ? null
                : zeroDec
                  ? Math.round(val * rate)
                  : Math.round(val * rate * 100) / 100;
            setPolicy((p) => ({
              ...p,
              maxMealAmount: scaleAmt(anchor.maxMealAmount),
              maxSingleExpense: scaleAmt(anchor.maxSingleExpense),
            }));
          }
        }
      }
    } catch {
      setTargetCurrency(newTarget);
    } finally {
      setSwitchingCurrency(false);
    }
  }

  function handleUpdateReceipt(id: string, field: keyof Receipt, value: unknown) {
    let updatedReceipt: Receipt | null = null;
    setReceipts((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const editedFields = r.userEditedFields.includes(field)
          ? r.userEditedFields
          : [...r.userEditedFields, field];
        const next: Receipt = {
          ...r,
          [field]: value,
          userEditedFields: editedFields,
          // If user manually fills unreadable fields, clear isUnreadable once core fields exist
          isUnreadable:
            r.isUnreadable &&
            Boolean(field === "merchant" ? value : r.merchant) &&
            Boolean(field === "date" ? value : r.date) &&
            (field === "total" ? value !== null : r.total !== null) &&
            Boolean(field === "currency" ? value : r.currency)
              ? false
              : r.isUnreadable,
        };
        updatedReceipt = next;
        return next;
      })
    );

    if (field === "date" || field === "currency" || field === "total" || field === "tax") {
      const existingTimer = fxTimersRef.current.get(id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        if (updatedReceipt) {
          reconvertReceipts([updatedReceipt], targetCurrency);
        }
      }, 350);
      fxTimersRef.current.set(id, timer);
    }
  }

  function handleAddManualReceipt() {
    const id = `R-${String(nextCounterRef.current++).padStart(3, "0")}`;
    const today = new Date().toISOString().slice(0, 10);
    const manual: Receipt = {
      id,
      fileName: "manual-entry",
      mimeType: "text/plain",
      fileHash: "",
      merchant: "",
      date: today,
      total: null,
      subtotal: null,
      tax: null,
      tip: null,
      currency: targetCurrency,
      category: "Other",
      language: null,
      containsAlcohol: false,
      lineItems: [],
      confidence: {
        merchant: 1,
        date: 1,
        total: 1,
        currency: 1,
        tax: 1,
        category: 1,
      },
      isUnreadable: false,
      unreadableReason: null,
      fx: null,
      paidBy: people[0] || "Alice",
      userEditedFields: ["date", "currency"],
    };
    setReceipts((prev) => [manual, ...prev]);
    setFilterMode("all");
    setFilterCategory("ALL");
    setSearchQuery("");
  }

  function handleDeleteReceipt(id: string) {
    setReceipts((prev) => prev.filter((r) => r.id !== id));
    void deletePreview(id);
  }

  function handleRemoveDuplicates() {
    if (duplicateCopyIds.size === 0) return;
    for (const dupId of duplicateCopyIds) {
      void deletePreview(dupId);
    }
    setReceipts((prev) => prev.filter((r) => !duplicateCopyIds.has(r.id)));
  }

  function handleExportCsv() {
    const csv = buildCsv(receipts, targetCurrency, policy, excludeDuplicates);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `receiptlens-expense-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportPdf() {
    if (receipts.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      const res = await fetch("/api/export/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receipts: receipts.map(({ previewDataUrl: _omit, ...rest }) => rest),
          targetCurrency,
          policy,
          excludeDuplicates,
        }),
      });
      if (!res.ok) throw new Error("PDF export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receiptlens-expense-report-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to export PDF");
    } finally {
      setExportingPdf(false);
    }
  }

  function handleJumpToReceipt(id: string) {
    setHighlightedId(id);
    const el = document.getElementById(`receipt-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setHighlightedId((curr) => (curr === id ? null : curr)), 2500);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Navbar */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 print:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <ReceiptText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">ReceiptLens</h1>
            <p className="text-xs text-slate-500">
              AI receipt extraction · Historical FX rates · Audited expense report
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600">
            <span>{switchingCurrency ? "Converting..." : "Report Currency"}</span>
            <select
              id="report-currency"
              name="reportCurrency"
              disabled={switchingCurrency}
              value={targetCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value)}
              className="font-mono text-sm font-bold text-slate-900 focus:outline-none disabled:opacity-50"
            >
              {TARGET_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={Boolean(processing)}
            onClick={handleLoadSamples}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            Load 5 Samples
          </button>

          <button
            type="button"
            disabled={receipts.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            disabled={receipts.length === 0 || exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingPdf ? "Exporting..." : "Export PDF"}
          </button>

          <button
            type="button"
            disabled={receipts.length === 0}
            onClick={() => window.print()}
            aria-label="Print full Unicode report"
            title="Print report (supports full CJK / Arabic / Unicode fonts)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Print</span>
          </button>

          {receipts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setReceipts([]);
                nextCounterRef.current = 1;
                void clearAllPreviews();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
              title="Clear all receipts"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </header>

      {/* Main Interactive App (hidden when printing) */}
      <main className="space-y-6 print:hidden">
        {/* Upload Dropzone */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = Array.from(e.dataTransfer.files);
            processFiles(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
            isDragging
              ? "border-slate-900 bg-slate-100"
              : "border-slate-300 bg-white hover:border-slate-400"
          }`}
        >
          <input
            ref={fileInputRef}
            id="receipt-file-input"
            name="receiptFiles"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              e.target.value = "";
              processFiles(selected);
            }}
          />
          {processing ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="h-7 w-7 animate-spin text-slate-900" />
              <div className="text-sm font-semibold text-slate-900">
                Extracting receipt {Math.min(processing.done + 1, processing.total)} of{" "}
                {processing.total}...
              </div>
              <div className="text-xs text-slate-500">{processing.current}</div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <Upload className="h-7 w-7 text-slate-400" />
              <div className="text-sm font-semibold text-slate-800">
                Drop receipts here or click to upload batch
              </div>
              <div className="text-xs text-slate-500">
                Supports JPG, PNG, WebP, and PDF in any language · Historical rates via Frankfurter API
              </div>
            </div>
          )}
        </section>

        {actionError && (
          <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {actionError}
            </span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-rose-600 hover:text-rose-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {failedUploads.length > 0 && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="h-4 w-4" />
                {failedUploads.length} receipt{failedUploads.length === 1 ? "" : "s"} failed to process:
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(processing)}
                  onClick={() => processFiles(failedUploads.map((f) => f.file), true)}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry All
                </button>
                <button
                  type="button"
                  onClick={() => setFailedUploads([])}
                  className="rounded-md border border-rose-300 bg-white px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <ul className="space-y-1.5">
              {failedUploads.map((item, i) => (
                <li
                  key={`${item.file.name}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5"
                >
                  <span className="truncate">
                    <strong>{item.file.name}:</strong> {item.error}
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(processing)}
                    onClick={() => processFiles([item.file], true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* KPI Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Total Spend ({targetCurrency})
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {formatMoney(summary.totalConverted, targetCurrency)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Tax included/shown: {formatMoney(summary.totalTaxConverted, targetCurrency)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Receipts Processed</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{summary.receiptCount}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {summary.convertedCount} converted to {targetCurrency}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Flagged for Review</div>
            <div
              className={`mt-1 text-2xl font-bold ${
                summary.flaggedCount > 0 ? "text-amber-600" : "text-emerald-600"
              }`}
            >
              {summary.flaggedCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {summary.duplicateCount} duplicate warning{summary.duplicateCount === 1 ? "" : "s"}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Top Category</div>
            <div className="mt-1 truncate text-2xl font-bold text-slate-900">
              {summary.byCategory[0]?.category ?? "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {summary.byCategory[0]
                ? formatMoney(summary.byCategory[0].amount, targetCurrency)
                : "Upload receipts to see"}
            </div>
          </div>
        </section>

        {/* Q&A, Charts/Policy, Split Costs */}
        <InsightsPanels
          receipts={receipts}
          targetCurrency={targetCurrency}
          summary={summary}
          policy={policy}
          people={people}
          excludeDuplicates={excludeDuplicates}
          onPolicyChange={handlePolicyChange}
          onPeopleChange={setPeople}
          onUpdateReceipt={handleUpdateReceipt}
          onJumpToReceipt={handleJumpToReceipt}
        />

        {/* Duplicate Action Banner */}
        {duplicateCopyIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-medium">
              <CopyMinus className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {duplicateCopyIds.size} duplicate cop{duplicateCopyIds.size === 1 ? "y" : "ies"}{" "}
                detected in batch.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  id="exclude-duplicates"
                  name="excludeDuplicates"
                  type="checkbox"
                  checked={excludeDuplicates}
                  onChange={(e) => setExcludeDuplicates(e.target.checked)}
                  className="rounded border-amber-400"
                />
                Exclude duplicates from total
              </label>
              <button
                type="button"
                onClick={handleRemoveDuplicates}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove {duplicateCopyIds.size} Duplicate{duplicateCopyIds.size === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        )}

        {/* Receipt Review List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold text-slate-900">
                Receipts & Human Review ({visibleReceipts.length}
                {visibleReceipts.length !== receipts.length ? ` of ${receipts.length}` : ""})
              </h2>
              <button
                type="button"
                onClick={handleAddManualReceipt}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Manual
              </button>
            </div>
            {receipts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      filterMode === "all"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    All ({receipts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode("flagged")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      filterMode === "flagged"
                        ? "bg-amber-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Flagged ({summary.flaggedCount})
                  </button>
                </div>

                <select
                  id="filter-category"
                  name="filterCategory"
                  aria-label="Filter by category"
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    id="receipt-search"
                    name="receiptSearch"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search merchant..."
                    className="w-44 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {receipts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No receipts uploaded yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload your own receipts above or click <strong>Load 5 Samples</strong> to test
                Japanese, French PDF, Indonesian, math-mismatch, and blurry receipts.
              </p>
            </div>
          ) : visibleReceipts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              No receipts match the current filter.{" "}
              <button
                type="button"
                onClick={() => {
                  setFilterMode("all");
                  setFilterCategory("ALL");
                  setSearchQuery("");
                }}
                className="font-semibold text-slate-900 underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleReceipts.map((receipt) => (
                <ReceiptCard
                  key={receipt.id}
                  receipt={receipt}
                  flags={flagsById.get(receipt.id) ?? []}
                  people={people}
                  highlighted={highlightedId === receipt.id}
                  fxLoading={fxLoadingIds.has(receipt.id)}
                  excludedAsDuplicate={excludeDuplicates && duplicateCopyIds.has(receipt.id)}
                  onUpdate={handleUpdateReceipt}
                  onDelete={handleDeleteReceipt}
                  onPreview={setPreviewReceipt}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Printable Executive PDF Report */}
      <section className="hidden print:block">
        <div className="mb-4 flex items-end justify-between border-b-2 border-slate-900 pb-3">
          <div>
            <h1 className="text-2xl font-bold">ReceiptLens Expense Report</h1>
            <p className="text-xs text-slate-600">
              Generated {new Date().toISOString().slice(0, 10)} · Reporting Currency:{" "}
              {targetCurrency}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase text-slate-500">Total Reimbursable</div>
            <div className="text-2xl font-bold">
              {formatMoney(summary.totalConverted, targetCurrency)}
            </div>
          </div>
        </div>

        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100">
              <th className="p-2">ID</th>
              <th className="p-2">Date</th>
              <th className="p-2">Merchant</th>
              <th className="p-2">Category</th>
              <th className="p-2 text-right">Original</th>
              <th className="p-2 text-right">FX Rate (Date)</th>
              <th className="p-2 text-right">Converted ({targetCurrency})</th>
              <th className="p-2">Flags</th>
            </tr>
          </thead>
          <tbody>
            {receipts.map((r) => {
              const rFlags = flagsById.get(r.id) ?? [];
              return (
                <tr key={r.id} className="border-b border-slate-200">
                  <td className="p-2 font-mono">{r.id}</td>
                  <td className="p-2">{r.date ?? "—"}</td>
                  <td className="p-2 font-medium">{r.merchant ?? r.fileName}</td>
                  <td className="p-2">{r.category}</td>
                  <td className="p-2 text-right font-mono">
                    {r.total !== null && r.currency ? formatMoney(r.total, r.currency) : "—"}
                  </td>
                  <td className="p-2 text-right font-mono">
                    {r.fx ? `${formatRate(r.fx.rate)} (${r.fx.rateDate})` : "—"}
                  </td>
                  <td className="p-2 text-right font-mono font-semibold">
                    {r.fx ? formatMoney(r.fx.convertedTotal, targetCurrency) : "—"}
                  </td>
                  <td className="p-2 text-[10px]">
                    {rFlags.length > 0 ? rFlags.map((f) => f.code).join(", ") : "OK"}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-slate-900 font-bold">
              <td className="p-2" colSpan={6}>
                TOTAL ({receipts.length} receipts)
              </td>
              <td className="p-2 text-right font-mono">
                {formatMoney(summary.totalConverted, targetCurrency)}
              </td>
              <td className="p-2">{summary.flaggedCount} flagged</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Receipt Preview Modal */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 print:hidden"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="text-sm font-semibold text-slate-900">
                {previewReceipt.id} · {previewReceipt.fileName}
              </div>
              <div className="flex items-center gap-2">
                {previewReceipt.previewDataUrl && (
                  <a
                    href={previewReceipt.previewDataUrl}
                    download={previewReceipt.fileName}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-slate-100 p-4 text-center">
              {previewReceipt.mimeType === "application/pdf" ? (
                <iframe
                  src={previewReceipt.previewDataUrl}
                  title={previewReceipt.fileName}
                  className="h-[72vh] w-full rounded bg-white"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewReceipt.previewDataUrl}
                  alt={previewReceipt.fileName}
                  className="mx-auto max-h-[75vh] rounded shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import type { PolicyConfig, Receipt, ReceiptFlag } from "./types";

function normalizeMerchant(name: string | null): string {
  return (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function formatRate(rate: number): string {
  return rate < 0.01 ? rate.toFixed(6) : rate.toFixed(4);
}

export function formatMoney(amount: number | null, currency: string): string {
  if (amount === null || !Number.isFinite(amount)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits:
        currency === "JPY" || currency === "IDR" || currency === "KRW" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function computeFlags(
  receipt: Receipt,
  allReceipts: Receipt[],
  policy: PolicyConfig
): ReceiptFlag[] {
  const flags: ReceiptFlag[] = [];

  if (receipt.isUnreadable) {
    flags.push({
      code: "unreadable",
      severity: "error",
      message: receipt.unreadableReason
        ? `Unreadable receipt: ${receipt.unreadableReason}`
        : "Receipt is blurry, cropped, or unreadable — review manually",
    });
  }

  const missing: string[] = [];
  if (!receipt.merchant?.trim()) missing.push("merchant");
  if (!receipt.date?.trim()) missing.push("date");
  if (receipt.total === null || !Number.isFinite(receipt.total)) missing.push("total");
  if (!receipt.currency?.trim()) missing.push("currency");
  if (missing.length > 0) {
    flags.push({
      code: "missing_fields",
      severity: "error",
      message: `Missing required fields: ${missing.join(", ")}`,
    });
  }

  // Exact file duplicate or same merchant + date + total + currency
  const exactDup = allReceipts.find(
    (other) => other.id !== receipt.id && other.fileHash && other.fileHash === receipt.fileHash
  );
  if (exactDup) {
    flags.push({
      code: "duplicate",
      severity: "warning",
      message: `Exact file duplicate of ${exactDup.id} (${exactDup.fileName})`,
    });
  } else if (receipt.merchant && receipt.date && receipt.total !== null && receipt.currency) {
    const norm = normalizeMerchant(receipt.merchant);
    const contentDup = allReceipts.find(
      (other) =>
        other.id !== receipt.id &&
        normalizeMerchant(other.merchant) === norm &&
        other.date === receipt.date &&
        other.currency === receipt.currency &&
        other.total !== null &&
        Math.abs(other.total - receipt.total!) < 0.01
    );
    if (contentDup) {
      flags.push({
        code: "duplicate",
        severity: "warning",
        message: `Possible duplicate of ${contentDup.id} (same merchant, date & total)`,
      });
    }
  }

  // Line-item sum check (supports tax-inclusive, tax-exclusive, and separate tip/gratuity)
  if (receipt.total !== null && receipt.lineItems.length > 0) {
    const validAmounts = receipt.lineItems
      .map((item) => item.amount)
      .filter((a): a is number => typeof a === "number" && Number.isFinite(a));

    if (validAmounts.length === receipt.lineItems.length) {
      const itemsSum = validAmounts.reduce((sum, a) => sum + a, 0);
      const taxVal = receipt.tax ?? 0;
      const tipVal = receipt.tip ?? 0;
      const tolerance = Math.max(0.02, Math.abs(receipt.total) * 0.01);
      const candidates = [
        itemsSum,
        itemsSum + taxVal,
        itemsSum + tipVal,
        itemsSum + taxVal + tipVal,
      ];
      const matchesAny = candidates.some((c) => Math.abs(c - receipt.total!) <= tolerance);

      if (!matchesAny) {
        const cur = receipt.currency ?? "";
        const extras: string[] = [];
        if (taxVal) extras.push(`tax ${taxVal.toFixed(2)}`);
        if (tipVal) extras.push(`tip ${tipVal.toFixed(2)}`);
        const fullSum = itemsSum + taxVal + tipVal;
        const extraLabel =
          extras.length > 0 ? ` (+ ${extras.join(" + ")} = ${fullSum.toFixed(2)})` : "";
        flags.push({
          code: "total_mismatch",
          severity: "warning",
          message: `Line items sum to ${itemsSum.toFixed(2)}${extraLabel}, but receipt total is ${receipt.total.toFixed(2)} ${cur}`.trim(),
        });
      }
    }
  }

  // Low confidence check on unedited non-null critical fields
  const edited = new Set(receipt.userEditedFields);
  const lowConfFields: string[] = [];
  if (receipt.merchant && !edited.has("merchant") && receipt.confidence.merchant < 0.7) {
    lowConfFields.push("merchant");
  }
  if (receipt.date && !edited.has("date") && receipt.confidence.date < 0.7) {
    lowConfFields.push("date");
  }
  if (receipt.total !== null && !edited.has("total") && receipt.confidence.total < 0.7) {
    lowConfFields.push("total");
  }
  if (receipt.currency && !edited.has("currency") && receipt.confidence.currency < 0.7) {
    lowConfFields.push("currency");
  }
  if (lowConfFields.length > 0) {
    flags.push({
      code: "low_confidence",
      severity: "warning",
      message: `Low AI confidence on: ${lowConfFields.join(", ")} — please verify`,
    });
  }

  if (receipt.total !== null && receipt.currency && !receipt.fx) {
    flags.push({
      code: "fx_unavailable",
      severity: "warning",
      message: `Exchange rate unavailable for ${receipt.currency}`,
    });
  }

  if (policy.enabled) {
    if (policy.blockAlcohol && receipt.containsAlcohol) {
      flags.push({
        code: "policy_violation",
        severity: "warning",
        message: "Policy violation: alcohol item detected on receipt",
      });
    }
    const converted = receipt.fx?.convertedTotal ?? null;
    if (
      converted !== null &&
      policy.maxMealAmount !== null &&
      policy.maxMealAmount > 0 &&
      receipt.category === "Meals" &&
      converted > policy.maxMealAmount
    ) {
      flags.push({
        code: "policy_violation",
        severity: "warning",
        message: `Policy violation: meal (${formatMoney(converted, receipt.fx!.targetCurrency)}) exceeds limit (${formatMoney(policy.maxMealAmount, receipt.fx!.targetCurrency)})`,
      });
    }
    if (
      converted !== null &&
      policy.maxSingleExpense !== null &&
      policy.maxSingleExpense > 0 &&
      converted > policy.maxSingleExpense
    ) {
      flags.push({
        code: "policy_violation",
        severity: "warning",
        message: `Policy violation: expense (${formatMoney(converted, receipt.fx!.targetCurrency)}) exceeds single-receipt cap (${formatMoney(policy.maxSingleExpense, receipt.fx!.targetCurrency)})`,
      });
    }
  }

  return flags;
}

export function getIsoWeek(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export interface SummaryStats {
  totalConverted: number;
  totalTaxConverted: number;
  receiptCount: number;
  convertedCount: number;
  flaggedCount: number;
  duplicateCount: number;
  byCategory: { category: string; amount: number; count: number }[];
  byWeek: { week: string; amount: number; count: number }[];
}

export function getDuplicateCopyIds(receipts: Receipt[]): Set<string> {
  const seenHashes = new Set<string>();
  const seenContent = new Set<string>();
  const duplicateCopies = new Set<string>();

  for (const r of receipts) {
    let isDupCopy = false;
    if (r.fileHash) {
      if (seenHashes.has(r.fileHash)) {
        isDupCopy = true;
      } else {
        seenHashes.add(r.fileHash);
      }
    }
    if (!isDupCopy && r.merchant && r.date && r.total !== null && r.currency) {
      const key = `${normalizeMerchant(r.merchant)}|${r.date}|${r.currency}|${r.total.toFixed(2)}`;
      if (seenContent.has(key)) {
        isDupCopy = true;
      } else {
        seenContent.add(key);
      }
    }
    if (isDupCopy) {
      duplicateCopies.add(r.id);
    }
  }
  return duplicateCopies;
}

export function computeSummary(
  receipts: Receipt[],
  policy: PolicyConfig,
  excludeDuplicates = false
): SummaryStats {
  let totalConverted = 0;
  let totalTaxConverted = 0;
  let convertedCount = 0;
  let flaggedCount = 0;
  let duplicateCount = 0;

  const duplicateCopyIds = excludeDuplicates ? getDuplicateCopyIds(receipts) : new Set<string>();
  const catMap = new Map<string, { amount: number; count: number }>();
  const weekMap = new Map<string, { amount: number; count: number }>();

  for (const r of receipts) {
    const flags = computeFlags(r, receipts, policy);
    if (flags.length > 0) flaggedCount++;
    if (flags.some((f) => f.code === "duplicate")) duplicateCount++;

    if (r.fx && !duplicateCopyIds.has(r.id)) {
      convertedCount++;
      totalConverted += r.fx.convertedTotal;
      if (r.fx.convertedTax !== null) {
        totalTaxConverted += r.fx.convertedTax;
      }

      const catEntry = catMap.get(r.category) ?? { amount: 0, count: 0 };
      catEntry.amount += r.fx.convertedTotal;
      catEntry.count += 1;
      catMap.set(r.category, catEntry);

      const weekKey = r.date ? getIsoWeek(r.date) : "No date";
      const weekEntry = weekMap.get(weekKey) ?? { amount: 0, count: 0 };
      weekEntry.amount += r.fx.convertedTotal;
      weekEntry.count += 1;
      weekMap.set(weekKey, weekEntry);
    }
  }

  return {
    totalConverted: Math.round(totalConverted * 100) / 100,
    totalTaxConverted: Math.round(totalTaxConverted * 100) / 100,
    receiptCount: receipts.length,
    convertedCount,
    flaggedCount,
    duplicateCount,
    byCategory: [...catMap.entries()]
      .map(([category, v]) => ({
        category,
        amount: Math.round(v.amount * 100) / 100,
        count: v.count,
      }))
      .sort((a, b) => b.amount - a.amount),
    byWeek: [...weekMap.entries()]
      .map(([week, v]) => ({
        week,
        amount: Math.round(v.amount * 100) / 100,
        count: v.count,
      }))
      .sort((a, b) => a.week.localeCompare(b.week)),
  };
}

export interface SplitSettlement {
  from: string;
  to: string;
  amount: number;
}

export interface SplitResult {
  totalSplit: number;
  perPersonShare: number;
  balances: { person: string; paid: number; share: number; net: number }[];
  settlements: SplitSettlement[];
}

export function computeSplits(
  receipts: Receipt[],
  people: string[],
  excludeDuplicates = false
): SplitResult {
  const cleanPeople = [...new Set(people.map((p) => p.trim()).filter(Boolean))];
  if (cleanPeople.length === 0) {
    return { totalSplit: 0, perPersonShare: 0, balances: [], settlements: [] };
  }

  const duplicateCopyIds = excludeDuplicates ? getDuplicateCopyIds(receipts) : new Set<string>();
  const paidMap = new Map<string, number>(cleanPeople.map((p) => [p, 0]));
  const shareMap = new Map<string, number>(cleanPeople.map((p) => [p, 0]));
  let totalSplit = 0;

  for (const r of receipts) {
    if (!r.fx || duplicateCopyIds.has(r.id)) continue;
    const payer = cleanPeople.includes(r.paidBy) ? r.paidBy : cleanPeople[0];
    paidMap.set(payer, (paidMap.get(payer) ?? 0) + r.fx.convertedTotal);
    totalSplit += r.fx.convertedTotal;

    const customParticipants =
      Array.isArray(r.splitAmong) && r.splitAmong.length > 0
        ? r.splitAmong.filter((p) => cleanPeople.includes(p))
        : [];
    const participants = customParticipants.length > 0 ? customParticipants : cleanPeople;
    const slice = r.fx.convertedTotal / participants.length;
    for (const member of participants) {
      shareMap.set(member, (shareMap.get(member) ?? 0) + slice);
    }
  }

  const perPersonShare = totalSplit / cleanPeople.length;
  const balances = cleanPeople.map((person) => {
    const paid = paidMap.get(person) ?? 0;
    const share = shareMap.get(person) ?? 0;
    return {
      person,
      paid: Math.round(paid * 100) / 100,
      share: Math.round(share * 100) / 100,
      net: Math.round((paid - share) * 100) / 100,
    };
  });

  const debtors = balances
    .filter((b) => b.net < -0.01)
    .map((b) => ({ person: b.person, amount: -b.net }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = balances
    .filter((b) => b.net > 0.01)
    .map((b) => ({ person: b.person, amount: b.net }))
    .sort((a, b) => b.amount - a.amount);

  const settlements: SplitSettlement[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const transfer = Math.min(debtors[i].amount, creditors[j].amount);
    if (transfer > 0.01) {
      settlements.push({
        from: debtors[i].person,
        to: creditors[j].person,
        amount: Math.round(transfer * 100) / 100,
      });
    }
    debtors[i].amount -= transfer;
    creditors[j].amount -= transfer;
    if (debtors[i].amount <= 0.01) i++;
    if (creditors[j].amount <= 0.01) j++;
  }

  return {
    totalSplit: Math.round(totalSplit * 100) / 100,
    perPersonShare: Math.round(perPersonShare * 100) / 100,
    balances,
    settlements,
  };
}

function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(
  receipts: Receipt[],
  targetCurrency: string,
  policy: PolicyConfig,
  excludeDuplicates = false
): string {
  const duplicateCopyIds = excludeDuplicates ? getDuplicateCopyIds(receipts) : new Set<string>();
  const headers = [
    "Receipt ID",
    "File Name",
    "Merchant",
    "Date",
    "Category",
    "Language",
    "Original Total",
    "Original Currency",
    "Original Tax",
    "FX Rate",
    "FX Rate Date",
    "FX Source",
    `Converted Total (${targetCurrency})`,
    `Converted Tax (${targetCurrency})`,
    "Paid By",
    "Included in Total",
    "Flags",
  ];

  const rows = receipts.map((r) => {
    const excluded = duplicateCopyIds.has(r.id);
    const flags = computeFlags(r, receipts, policy)
      .map((f) => `${f.code}: ${f.message}`)
      .join(" | ");
    return [
      r.id,
      r.fileName,
      r.merchant,
      r.date,
      r.category,
      r.language,
      r.total,
      r.currency,
      r.tax,
      r.fx?.rate ?? "",
      r.fx?.rateDate ?? "",
      r.fx?.source ?? "",
      r.fx?.convertedTotal ?? "",
      r.fx?.convertedTax ?? "",
      r.paidBy,
      excluded ? "No (duplicate)" : "Yes",
      flags,
    ]
      .map(csvCell)
      .join(",");
  });

  const summary = computeSummary(receipts, policy, excludeDuplicates);
  const totalRow = [
    "TOTAL",
    `${receipts.length} receipts${excludeDuplicates && duplicateCopyIds.size > 0 ? ` (${duplicateCopyIds.size} duplicate excluded)` : ""}`,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    summary.totalConverted,
    summary.totalTaxConverted,
    "",
    "",
    `${summary.flaggedCount} flagged`,
  ]
    .map(csvCell)
    .join(",");

  return [headers.map(csvCell).join(","), ...rows, totalRow].join("\r\n");
}

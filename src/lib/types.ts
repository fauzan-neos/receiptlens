export const CATEGORIES = [
  "Meals",
  "Travel",
  "Lodging",
  "Transport",
  "Supplies",
  "Software",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const TARGET_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "IDR",
  "JPY",
  "SGD",
  "AUD",
  "CAD",
  "MYR",
] as const;

export interface LineItem {
  description: string;
  amount: number | null;
}

export interface FieldConfidence {
  merchant: number;
  date: number;
  total: number;
  currency: number;
  tax: number;
  category: number;
}

export type ReceiptFlagCode =
  | "unreadable"
  | "missing_fields"
  | "duplicate"
  | "total_mismatch"
  | "low_confidence"
  | "fx_unavailable"
  | "policy_violation";

export interface ReceiptFlag {
  code: ReceiptFlagCode;
  severity: "error" | "warning";
  message: string;
}

export interface FxConversion {
  targetCurrency: string;
  rate: number;
  rateDate: string;
  convertedTotal: number;
  convertedTax: number | null;
  source: string;
  note?: string;
}

export interface ReceiptExtraction {
  merchant: string | null;
  date: string | null;
  total: number | null;
  subtotal: number | null;
  tax: number | null;
  tip?: number | null;
  currency: string | null;
  category: Category;
  language: string | null;
  containsAlcohol: boolean;
  lineItems: LineItem[];
  confidence: FieldConfidence;
  isUnreadable: boolean;
  unreadableReason: string | null;
}

export interface Receipt extends ReceiptExtraction {
  id: string;
  fileName: string;
  mimeType: string;
  fileHash: string;
  previewDataUrl?: string;
  fx: FxConversion | null;
  paidBy: string;
  splitAmong?: string[];
  userEditedFields: string[];
}

export interface PolicyConfig {
  enabled: boolean;
  maxMealAmount: number | null;
  maxSingleExpense: number | null;
  blockAlcohol: boolean;
}

export interface QABreakdownItem {
  receiptId: string;
  label: string;
  amount: string;
}

export interface QAResponse {
  answer: string;
  citedReceiptIds: string[];
  breakdown: QABreakdownItem[];
  verifiedCitedTotal?: number | null;
}

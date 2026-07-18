export type Kind = "Sale" | "Expense";

export const RECEIPT_PROMPT = `You are analyzing a receipt or invoice image for a small business's bookkeeping. Return ONLY a JSON object with no markdown, no explanation, and no code fences. Use this exact shape:

{
  "kind": "Sale" | "Expense",
  "merchant": "string",
  "date": "YYYY-MM-DD",
  "amount": 0,
  "vat": 0
}

Classifying "kind" is the MOST important field. Read the document type and layout carefully — do not assume a receipt is an expense just because it lists purchased items.

Choose "Sale" (money the business EARNED / income it issued to a customer). Strong signals:
- Titles such as "Sales Invoice", "Cash Sales Invoice", "Charge Invoice", "Official Receipt", "Service Invoice", "Billing Statement", "Statement of Account".
- Presence of a customer-facing field: "Sold To", "Bill To", "Customer", "Customer's Name", "Customer TIN", "Received From".
- Formal invoices/official receipts issued BY a business TO a client.

Choose "Expense" (money the business PAID for a purchase or cost). Strong signals:
- Retail / point-of-sale / thermal receipts from shops, restaurants, gas stations, groceries, or suppliers.
- Itemized purchase lists with wording like "Thank you for your purchase", "Change", "Cash Tendered", cashier/terminal numbers.
- No customer field naming a buyer.

Tie-breaker: if the document is a formal invoice or official receipt that names a customer, classify it as "Sale"; otherwise classify it as "Expense".

Other fields:
- merchant: for a Sale use the customer name (fall back to the issuing business name if no customer is shown); for an Expense use the store/supplier name.
- date: the receipt date in YYYY-MM-DD format.
- amount: total gross amount as a number, with no currency symbols or thousands separators.
- vat: the VAT / tax amount as a number, or 0 if none is shown.`;

export interface AnalysisResult {
  kind: Kind;
  merchant: string;
  date: string; // YYYY-MM-DD
  amount: number;
  vat: number;
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toISODate(value: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  if (typeof value !== "string" || !value.trim()) return today;

  // Try common separators
  const text = value.trim();
  const isoMatch = text.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
  if (isoMatch) {
    const [_, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  const dmyMatch = text.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if (dmyMatch) {
    const [_, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  const mdyMatch = text.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if (mdyMatch) {
    // Ambiguous with dmy, but we already handled dmy; treat as MM/DD/YYYY
    const [_, m, d, y] = mdyMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  const ts = Date.parse(text);
  if (!Number.isNaN(ts)) {
    return new Date(ts).toISOString().slice(0, 10);
  }

  return today;
}

export function normalize(raw: unknown): AnalysisResult {
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};

  let kind: Kind = "Expense";
  const rawKind = typeof obj?.kind === "string" ? obj.kind.toLowerCase() : "";
  if (rawKind === "sale" || rawKind === "income" || rawKind === "revenue") kind = "Sale";
  if (rawKind === "expense" || rawKind === "expenses" || rawKind === "purchase" || rawKind === "cost") kind = "Expense";

  const merchant = typeof obj?.merchant === "string" ? obj.merchant : "";
  const date = toISODate(obj?.date);
  const amount = Math.max(0, toNumber(obj?.amount));
  const vat = Math.max(0, toNumber(obj?.vat));

  return { kind, merchant, date, amount, vat };
}

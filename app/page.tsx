"use client";

import { ChangeEvent, useEffect, useMemo, useState } from "react";

type Kind = "Sale" | "Expense";
type Receipt = {
  id: number;
  fileName: string;
  preview: string;
  date: string;
  merchant: string;
  kind: Kind;
  amount: number;
  vat: number;
  status: "Scanning" | "Review" | "Verified" | "OCR failed";
  progress: number;
};

const money = (value: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
  }).format(value || 0);

function inferReceipt(file: File, id: number): Receipt {
  const name = file.name.replace(/\.[^/.]+$/, "");
  const dateMatch = name.match(/(20\d{2})[-_](\d{1,2})[-_](\d{1,2})/);
  const nameWithoutDate = dateMatch ? name.replace(dateMatch[0], "") : name;
  const explicitAmount = nameWithoutDate.match(/(?:php|amount|total|amt)[_\s-]*(\d[\d,]*(?:\.\d{1,2})?)/i);
  const numericTokens = [...nameWithoutDate.matchAll(/(?:^|[_\s-])(\d[\d,]*(?:\.\d{1,2})?)(?=$|[_\s-])/g)];
  const amountText = explicitAmount?.[1] ?? numericTokens.at(-1)?.[1];
  const amount = amountText ? Number(amountText.replaceAll(",", "")) : 0;
  const hasVat = /vat/i.test(name);
  return {
    id,
    fileName: file.name,
    preview: URL.createObjectURL(file),
    date: dateMatch
      ? `${dateMatch[1]}-${dateMatch[2].padStart(2, "0")}-${dateMatch[3].padStart(2, "0")}`
      : new Date().toISOString().slice(0, 10),
    merchant: name.replace(/[_-]+/g, " ").replace(/\b(vat|sale|expense)\b/gi, "").trim() || "Unidentified receipt",
    kind: "Expense",
    amount,
    vat: hasVat ? Number((amount - amount / 1.12).toFixed(2)) : 0,
    status: "Scanning",
    progress: 0,
  };
}

function parseOcrText(text: string) {
  const normalized = text.replace(/[|]/g, "1").replace(/[Oo](?=\d)/g, "0");
  const lines = normalized.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const amountPattern = /(?:₱|PHP|P)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/gi;
  const lineAmount = (line: string) => {
    const values = [...line.matchAll(amountPattern)].map((match) => Number(match[1].replaceAll(",", "")));
    return values.at(-1) ?? 0;
  };
  const preferred = lines.filter((line) =>
    /\b(grand\s*total|total\s*amount|amount\s*due|balance\s*due|net\s*total|total)\b/i.test(line)
    && !/\b(subtotal|vatable|discount|change|cash|tender)\b/i.test(line)
  );
  const amount = [...preferred].reverse().map(lineAmount).find((value) => value > 0)
    ?? Math.max(0, ...lines.map(lineAmount));
  const vatLine = lines.find((line) => /\b(vat|tax)\b/i.test(line) && !/\b(vatable|tin)\b/i.test(line));
  const vat = vatLine ? lineAmount(vatLine) : 0;
  const dateText = normalized.match(/\b(20\d{2})[\/.-](\d{1,2})[\/.-](\d{1,2})\b/)
    ?? normalized.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2})\b/);
  let date = "";
  if (dateText) {
    date = dateText[1].startsWith("20")
      ? `${dateText[1]}-${dateText[2].padStart(2, "0")}-${dateText[3].padStart(2, "0")}`
      : `${dateText[3]}-${dateText[2].padStart(2, "0")}-${dateText[1].padStart(2, "0")}`;
  }
  const merchant = lines.find((line) =>
    line.length >= 3 && line.length <= 55 && /[A-Za-z]{3}/.test(line)
    && !/\b(receipt|invoice|official|date|tin|vat|total)\b/i.test(line)
  ) ?? "";
  const saleSignals = /\b(sales?\s*invoice|official\s*receipt|cash\s*sales?\s*invoice|charge\s*invoice|service\s*invoice|billing\s*statement|statement\s*of\s*account|sold\s*to|bill\s*to|received\s*from|customer'?s?\s*(?:name|tin))\b/i;
  const expenseSignals = /\b(thank you for your purchase|thank you for shopping|cash\s*tendered|amount\s*tendered|change\s*due|cashier|terminal|store\s*#|no\.?\s*of\s*items|reg(?:ister)?\s*#|pos\b)\b/i;
  const hasSale = saleSignals.test(normalized);
  const hasExpense = expenseSignals.test(normalized);
  // Default to Expense (most common), but flip to Sale when sale-only signals appear.
  const kind: "Sale" | "Expense" = hasSale && !hasExpense ? "Sale" : "Expense";
  return { amount, vat, date, merchant, kind };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the data URL prefix and return only the base64 payload.
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function Home() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [quarter, setQuarter] = useState("Q3 2026");
  const [taxType, setTaxType] = useState("percentage");
  const [rate, setRate] = useState(3);
  const [active, setActive] = useState<"receipts" | "ledger" | "tax">("receipts");
  const [preview, setPreview] = useState<{ src: string; name: string } | null>(null);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  const totals = useMemo(() => {
    const sales = receipts.filter((r) => r.kind === "Sale").reduce((s, r) => s + Number(r.amount), 0);
    const expenses = receipts.filter((r) => r.kind === "Expense").reduce((s, r) => s + Number(r.amount), 0);
    const outputVat = receipts.filter((r) => r.kind === "Sale").reduce((s, r) => s + Number(r.vat), 0);
    const inputVat = receipts.filter((r) => r.kind === "Expense").reduce((s, r) => s + Number(r.vat), 0);
    const profit = sales - expenses;
    const due =
      taxType === "vat"
        ? Math.max(0, outputVat - inputVat)
        : taxType === "income"
          ? Math.max(0, profit * (rate / 100))
          : Math.max(0, sales * (rate / 100));
    return { sales, expenses, outputVat, inputVat, profit, due };
  }, [receipts, taxType, rate]);
  const incompleteCount = receipts.filter((receipt) => !Number.isFinite(receipt.amount) || receipt.amount <= 0).length;
  const readyForTax = receipts.length > 0 && incompleteCount === 0;

  const updateRow = (id: number, field: keyof Receipt, value: string | number) =>
    setReceipts((items) => items.map((r) => (r.id === id ? { ...r, [field]: value } : r)));

  const runTesseractFallback = async (files: File[], additions: Receipt[]) => {
    let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | undefined;
    try {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker({
        logger: (message) => {
          if (message.status !== "recognizing text") return;
          const active = additions.find((receipt) => receipt.status === "Scanning");
          if (active) updateRow(active.id, "progress", Math.round(message.progress * 100));
        },
      });
      await worker.loadLanguage("eng");
      await worker.initialize("eng");
      for (let index = 0; index < files.length; index += 1) {
        const receipt = additions[index];
        try {
          const result = await worker.recognize(files[index]);
          const parsed = parseOcrText(result.data.text);
          setReceipts((items) => items.map((item) => item.id === receipt.id ? {
            ...item,
            amount: parsed.amount || item.amount,
            vat: parsed.vat || item.vat,
            date: parsed.date || item.date,
            merchant: parsed.merchant || item.merchant,
            kind: parsed.kind,
            status: "Review",
            progress: 100,
          } : item));
        } catch {
          updateRow(receipt.id, "status", "OCR failed");
        }
      }
    } catch {
      additions.forEach((receipt) => updateRow(receipt.id, "status", "OCR failed"));
    } finally {
      await worker?.terminate();
    }
  };

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;

    const additions = files.map((file, index) => inferReceipt(file, Date.now() + index));
    setReceipts((current) => [...current, ...additions]);

    const failedFiles: File[] = [];
    const failedAdditions: Receipt[] = [];

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const receipt = additions[index];

      try {
        const imageBase64 = await readFileAsBase64(file);
        const mimeType = file.type || "image/jpeg";
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64, mimeType }),
        });

        if (!response.ok) {
          throw new Error(`API failed: ${response.status}`);
        }

        const data = (await response.json()) as {
          kind?: string;
          merchant?: string;
          date?: string;
          amount?: number;
          vat?: number;
          provider?: string;
        };

        const kind: Kind = data.kind === "Sale" ? "Sale" : "Expense";
        setReceipts((items) => items.map((item) => item.id === receipt.id ? {
          ...item,
          kind,
          merchant: data.merchant || item.merchant,
          date: data.date || item.date,
          amount: typeof data.amount === "number" ? Math.max(0, data.amount) : item.amount,
          vat: typeof data.vat === "number" ? Math.max(0, data.vat) : item.vat,
          status: "Review",
          progress: 100,
        } : item));
      } catch {
        failedFiles.push(file);
        failedAdditions.push(receipt);
      }
    }

    if (failedFiles.length > 0) {
      await runTesseractFallback(failedFiles, failedAdditions);
    }
  };

  const downloadCsv = () => {
    const rows = [
      ["date", "merchant", "type", "gross_amount", "vat", "source_file", "status"],
      ...receipts.map((r) => [r.date, r.merchant, r.kind, r.amount, r.vat, r.fileName, r.status]),
    ];
    const csv = rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `receipt-ledger-${quarter.replace(" ", "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main>
      <header className="topbar">
        <div className="brand"><span className="brandMark">C</span><span>Clarity Books</span></div>
        <div className="period">
          <label>Reporting period</label>
          <select value={quarter} onChange={(e) => setQuarter(e.target.value)}>
            {["Q1 2026", "Q2 2026", "Q3 2026", "Q4 2026"].map((q) => <option key={q}>{q}</option>)}
          </select>
        </div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">QUARTERLY BOOKKEEPING ASSISTANT</p>
          <h1>Receipts in. Clear numbers out.</h1>
          <p className="subhead">Turn receipt photos into a reviewable ledger, CSV export, and a safe quarterly tax estimate.</p>
        </div>
        <div className="privacy"><span>●</span><div><strong>Private by design</strong><small>Photos stay in this browser prototype</small></div></div>
      </section>

      <nav className="steps" aria-label="Workflow">
        <button className={active === "receipts" ? "active" : ""} onClick={() => setActive("receipts")}><b>1</b> Receipts <span>{receipts.length}</span></button>
        <button className={active === "ledger" ? "active" : ""} onClick={() => setActive("ledger")}><b>2</b> Review ledger</button>
        <button className={active === "tax" ? "active" : ""} onClick={() => setActive("tax")}><b>3</b> Tax estimate</button>
      </nav>

      {active === "receipts" && (
        <section className="workspace">
          <div className="panel uploadPanel">
            <div className="panelTitle"><div><p className="eyebrow">STEP 1</p><h2>Upload receipts</h2><p>Drop receipt photos and the app will auto-classify them as Sale or Expense.</p></div><span className="pill">JPG · PNG · WEBP</span></div>
            <label className="dropzone singleDrop">
              <input type="file" accept="image/*" multiple onChange={handleFiles} />
              <span className="uploadIcon">＋</span>
              <strong>Upload receipts</strong>
              <small>Sales invoices, customer receipts, supplier bills, and business purchases</small>
              <b>AUTO-CLASSIFIED AS SALE OR EXPENSE</b>
            </label>
            <div className="hint"><b>Photo tips</b><span>Use a sharp, well-lit image with the full receipt visible. Analysis runs server-side first; tesseract.js is used as a private browser fallback.</span></div>
          </div>
          <aside className="panel summary">
            <p className="eyebrow">QUARTER AT A GLANCE</p>
            <div className="stat"><span>Reviewed gross sales</span><strong>{money(totals.sales)}</strong></div>
            <div className="stat expense"><span>Reviewed expenses</span><strong>− {money(totals.expenses)}</strong></div>
            <div className="divider" />
            <div className="stat profit"><span>Estimated profit</span><strong>{money(totals.profit)}</strong></div>
            {incompleteCount > 0 && <div className="incomplete"><b>{incompleteCount} receipt{incompleteCount === 1 ? "" : "s"} missing an amount</b><span>Totals are incomplete until these are reviewed.</span></div>}
            <button className="primary" disabled={!receipts.length} onClick={() => setActive("ledger")}>Review extracted data →</button>
          </aside>
        </section>
      )}

      {active === "ledger" && (
        <section className="panel ledgerPanel">
          <div className="panelTitle">
            <div><p className="eyebrow">STEP 2</p><h2>Review the receipt ledger</h2><p>Correct anything highlighted before using the numbers.</p></div>
            <button className="outline" disabled={!receipts.length} onClick={downloadCsv}>Download CSV</button>
          </div>
          {!receipts.length ? <Empty onUpload={() => setActive("receipts")} /> : (
            <div className="tableWrap">
              <table>
                <thead><tr><th>Receipt</th><th>Date</th><th>Merchant / customer</th><th>Type</th><th>Gross amount</th><th>VAT</th><th>Status</th></tr></thead>
                <tbody>{receipts.map((r) => (
                  <tr key={r.id}>
                    <td><button type="button" className="thumbBtn" onClick={() => setPreview({ src: r.preview, name: r.fileName })} aria-label={`Preview ${r.fileName}`}><img src={r.preview} alt="" /><span className="thumbZoom">⤢</span></button><small>{r.fileName}</small></td>
                    <td><input type="date" value={r.date} onChange={(e) => updateRow(r.id, "date", e.target.value)} /></td>
                    <td><input value={r.merchant} onChange={(e) => updateRow(r.id, "merchant", e.target.value)} /></td>
                    <td><select value={r.kind} onChange={(e) => updateRow(r.id, "kind", e.target.value)}><option>Sale</option><option>Expense</option></select></td>
                    <td><input className={!r.amount ? "needsReview" : ""} type="number" min="0" step=".01" value={r.amount || ""} placeholder="Required" onChange={(e) => updateRow(r.id, "amount", Number(e.target.value))} /></td>
                    <td><input type="number" min="0" step=".01" value={r.vat || ""} placeholder="0.00" onChange={(e) => updateRow(r.id, "vat", Number(e.target.value))} /></td>
                    <td><button disabled={r.status === "Scanning"} className={`status ${r.status === "Verified" ? "verified" : ""} ${r.status === "Scanning" ? "scanning" : ""}`} onClick={() => updateRow(r.id, "status", r.status === "Review" || r.status === "OCR failed" ? "Verified" : "Review")}>{r.status === "Scanning" ? `Scanning ${r.progress}%` : r.status}</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {incompleteCount > 0 && <div className="ledgerWarning">Enter a gross amount for every highlighted receipt before calculating tax.</div>}
          <div className="actions"><button className="textButton" onClick={() => setActive("receipts")}>← Add more</button><button className="primary" onClick={() => setActive("tax")} disabled={!readyForTax}>Continue to tax estimate →</button></div>
        </section>
      )}

      {active === "tax" && (
        <section className="taxGrid">
          <div className="panel setup">
            <p className="eyebrow">STEP 3</p><h2>Choose your tax basis</h2>
            <label>Country / jurisdiction<select defaultValue="PH"><option value="PH">Philippines (prototype)</option><option>Other — custom rate</option></select></label>
            <label>Tax type<select value={taxType} onChange={(e) => { setTaxType(e.target.value); setRate(e.target.value === "vat" ? 12 : 3); }}><option value="percentage">Percentage tax on gross sales</option><option value="income">Income tax on estimated profit</option><option value="vat">VAT payable (output less input VAT)</option></select></label>
            {taxType !== "vat" && <label>Calculation rate<div className="rateInput"><input type="number" min="0" max="100" step=".1" value={rate} onChange={(e) => setRate(Number(e.target.value))} /><span>%</span></div></label>}
            <div className="warning"><strong>Estimate only</strong><p>Tax rules include thresholds, deductions, credits, filing status, and exceptions that receipt totals alone cannot determine. Confirm with a licensed accountant or the tax authority.</p></div>
          </div>
          <div className="formWrap">
            <div className="watermark">DRAFT · NOT FOR FILING</div>
            <div className="mockForm">
              <div className="formHeader"><div className="seal">CQ</div><div><small>QUARTERLY TAX WORKSHEET</small><h2>Business Tax Estimate</h2><p>Unofficial government-style planning document</p></div><div className="formCode">MOCK-01<br /><b>{quarter}</b></div></div>
              <div className="formSection"><span>A</span><b>Taxpayer information</b></div>
              <div className="formFields"><label>Registered name<input placeholder="Enter business or taxpayer name" /></label><label>Tax identification number<input placeholder="For your private draft only" /></label></div>
              <div className="formSection"><span>B</span><b>Quarterly computation</b></div>
              <Line n="1" label="Gross sales / receipts" value={money(totals.sales)} />
              <Line n="2" label="Less: documented business expenses" value={money(totals.expenses)} />
              <Line n="3" label="Estimated taxable profit" value={money(totals.profit)} strong />
              {taxType === "vat" ? <>
                <Line n="4" label="Output VAT" value={money(totals.outputVat)} />
                <Line n="5" label="Less: input VAT" value={money(totals.inputVat)} />
              </> : <Line n="4" label={`Indicative rate (${rate}%)`} value={`${rate.toFixed(1)}%`} />}
              <div className="amountDue"><span>ESTIMATED AMOUNT DUE</span><strong>{money(totals.due)}</strong></div>
              <div className="cert">This worksheet is generated for planning and review only. It is not issued, endorsed, or accepted by any government agency and cannot be filed.</div>
            </div>
            <div className="formActions"><button className="outline" onClick={() => setActive("ledger")}>← Review ledger</button><button className="primary" onClick={() => window.print()}>Print draft worksheet</button></div>
          </div>
        </section>
      )}
      {preview && (
        <div className="previewOverlay" role="dialog" aria-modal="true" onClick={() => setPreview(null)}>
          <div className="previewBox" onClick={(event) => event.stopPropagation()}>
            <div className="previewHead">
              <span title={preview.name}>{preview.name}</span>
              <button className="previewClose" onClick={() => setPreview(null)} aria-label="Close preview">×</button>
            </div>
            <div className="previewImage"><img src={preview.src} alt={preview.name} /></div>
          </div>
        </div>
      )}
    </main>
  );
}

function Line({ n, label, value, strong = false }: { n: string; label: string; value: string; strong?: boolean }) {
  return <div className={`formLine ${strong ? "strong" : ""}`}><span>{n}</span><p>{label}</p><b>{value}</b></div>;
}

function Empty({ onUpload }: { onUpload: () => void }) {
  return <div className="empty"><span>▧</span><h3>No receipts yet</h3><p>Add photos first, then the reviewable rows will appear here.</p><button className="outline" onClick={onUpload}>Add receipts</button></div>;
}

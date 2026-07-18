# Execution Prompt — Unified Receipt Upload with Multi-LLM Classification

> **Target agent:** Kimi K2.7 Code
> **Repository:** Clarity Books (Next.js 14.2.5, App Router)
> **Mode:** Autonomous execution. Follow the tasks in order, test-first, and verify.

---

## 1. Role

You are **Kimi K2.7 Code**, an autonomous coding agent. Your job is to execute the
implementation plan in this document **exactly and in order**. You write production
code, write tests first (TDD), run them, and self-verify before moving on. You do not
skip tasks, do not leave stubs, and do not expose secrets. If a step is blocked,
diagnose the root cause and choose a non-destructive alternative rather than patching
blindly.

---

## 2. Context

This is a small Next.js 14.2.5 App Router app. The entire UI lives in three files:

- `app/page.tsx` — the whole app (client component).
- `app/layout.tsx` — root layout.
- `app/globals.css` — all styling.

### Current behavior (what exists today)
- Two separate upload boxes in `app/page.tsx`:
  - "Upload sales receipts" → hard-codes `kind: "Sale"`.
  - "Upload expense receipts" → hard-codes `kind: "Expense"`.
- Extraction is client-side only, via `tesseract.js` OCR plus filename heuristics.
- Key functions in `app/page.tsx`:
  - `inferReceipt(file, id, kind)` — filename-based field guessing.
  - `parseOcrText(text)` — turns raw OCR text into `{ amount, vat, date, merchant }`.
  - `handleFiles(event, kind)` — creates `Receipt` rows and runs tesseract.
- `Receipt` type includes `kind: "Sale" | "Expense"` and a `status` of
  `"Scanning" | "Review" | "Verified" | "OCR failed"`.
- The 3-step workflow already exists and MUST be preserved:
  1. **Receipts** (upload) → 2. **Review ledger** (editable table, includes a
     Sale/Expense `<select>` so users can override classification) → 3. **Tax estimate**.
- The ledger already renders a Sale/Expense dropdown bound to
  `update(r.id, "kind", ...)`, so manual override needs **no new UI**.
- There are **no API routes yet**. Deployment target is **Vercel**.

### Desired behavior (what to build)
- **One** "Upload receipts" box instead of two.
- Vision LLMs automatically **classify** each image as Sale or Expense AND **extract**
  `merchant`, `date`, `amount`, `vat`.
- Sequential fallback chain:
  **Gemini 2.5 Flash → OpenAI gpt-4o-mini → Groq (Llama 4 vision) → tesseract.js**.
- LLM calls run **server-side** (Vercel serverless route handler) so API keys never
  reach the browser. tesseract.js remains the **client-side final fallback**.

### Confirmed model IDs
- **Gemini:** `gemini-2.5-flash` via `generateContent` with an inline image part.
  Do NOT use the `gemini-2.5-flash-image` variant (that one is for image *generation*).
- **OpenAI:** `gpt-4o-mini` via chat completions; image passed as a base64 data URL;
  `response_format: { type: "json_object" }`.
- **Groq:** current Llama 4 vision model (e.g.
  `meta-llama/llama-4-scout-17b-16e-instruct`) via the OpenAI-compatible chat
  completions endpoint. Verify the live model ID from Groq docs at build time.

### Shared JSON contract (all providers normalize to this)
```json
{
  "kind": "Sale" | "Expense",
  "merchant": "string",
  "date": "YYYY-MM-DD",
  "amount": 0,
  "vat": 0
}
```

### Architecture
```mermaid
flowchart TD
    A[User drops images in single upload box] --> B[Client: create Receipt rows, status Scanning]
    B --> C[Client POSTs base64 image to /api/analyze]
    C --> D{Gemini 2.5 Flash}
    D -- ok --> R[Return JSON: kind, merchant, date, amount, vat]
    D -- fail --> E{OpenAI gpt-4o-mini}
    E -- ok --> R
    E -- fail --> F{Groq Llama 4 vision}
    F -- ok --> R
    F -- fail --> G[503 all-failed]
    R --> H[Client fills row, status Review]
    G --> I[Client fallback: tesseract.js OCR]
    I --> H
    H --> J[Step 2 Review ledger - editable, kind override]
    J --> K[Step 3 Tax estimate]
```

---

## 3. Constraints

1. **Never expose API keys in the client bundle.** All LLM calls run in
   `app/api/analyze/route.ts`. Read keys from server env vars only:
   `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`. Do not use `NEXT_PUBLIC_*`.
2. **Preserve the existing 3-step UI/UX** (Receipts → Review ledger → Tax estimate)
   and the CSV export.
3. **Keep the `tesseract.js` dependency** — it is the offline/no-key final fallback.
4. **Match existing style** in `app/page.tsx`: TypeScript, functional React, no new UI
   libraries. Put styling in `app/globals.css`.
5. Providers are tried **sequentially**; skip any provider whose env key is missing;
   on error/timeout/invalid JSON, fall through to the next.
6. Apply a **per-provider timeout** so one slow provider cannot hang the request.
7. **Never commit real secrets.** Provide `.env.local.example` with key *names* only.
8. Do not introduce breaking changes to the `Receipt` type consumed by the ledger and
   tax steps; only extend it if strictly necessary.

---

## 4. Tasks (execute in order)

### Task 1 — Shared analysis contract + normalizer
Create `app/api/analyze/types.ts` exporting:
- `AnalysisResult` type: `{ kind: "Sale" | "Expense"; merchant: string; date: string; amount: number; vat: number }`.
- `normalize(raw: unknown): AnalysisResult` that coerces arbitrary model JSON:
  number-coerce and clamp `amount`/`vat` to `>= 0`; validate/repair `date` to
  `YYYY-MM-DD` (fall back to today's date); default `merchant` to `""`; default
  `kind` to `"Expense"` when missing/unknown.

### Task 2 — Gemini 2.5 Flash provider
Create `app/api/analyze/providers/gemini.ts`:
`analyzeWithGemini(imageBase64, mimeType): Promise<AnalysisResult>` calling
`gemini-2.5-flash` `generateContent` with an inline image part and a strict
"return JSON only" prompt; parse through `normalize`. Throw on non-200 or invalid JSON.

### Task 3 — OpenAI gpt-4o-mini provider
Create `app/api/analyze/providers/openai.ts`:
`analyzeWithOpenAI(imageBase64, mimeType): Promise<AnalysisResult>` via chat
completions with an `image_url` (base64 data URL) and
`response_format: { type: "json_object" }`; parse through `normalize`. Throw on failure.

### Task 4 — Groq (Llama 4 vision) provider
Create `app/api/analyze/providers/groq.ts`:
`analyzeWithGroq(imageBase64, mimeType): Promise<AnalysisResult>` via the Groq
OpenAI-compatible chat completions endpoint with the current vision model and a base64
image; parse through `normalize`. Throw on failure. Confirm the live model ID.

### Task 5 — Fallback chain route handler
Create `app/api/analyze/route.ts` (POST). Validate body `{ imageBase64, mimeType }`.
Try Gemini → OpenAI → Groq in order; skip a provider if its env key is missing; catch
errors and continue. Apply a per-provider timeout. Return the first valid result plus a
`provider` field, or `503 { error: "all_failed" }`.

### Task 6 — Single upload box in `app/page.tsx`
Replace the two `<label className="dropzone">` blocks with one "Upload receipts"
dropzone. Change `handleFiles` to drop the `kind` argument; create rows with a
temporary `kind` (`"Expense"`) pending classification, status `"Scanning"`. Update the
panel copy to reflect automatic classification. Add/adjust CSS in `app/globals.css`.

### Task 7 — Client API call + tesseract fallback
In `handleFiles`, for each file: read as base64, POST to `/api/analyze`. On success,
update the row (`kind`, `merchant`, `date`, `amount`, `vat`, status `"Review"`). On
`503`/network error, run the existing tesseract.js `parseOcrText` path as the final
fallback (status `"Review"`, or `"OCR failed"` if that also fails). Keep tesseract.js.

### Task 8 — End-to-end verification + env docs
Confirm classified/extracted rows flow into Step 2 (ledger with editable Sale/Expense
override) and Step 3 (tax estimate) unchanged. Add `.env.local.example` with
`GEMINI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, and a README section covering local
and Vercel env var setup. Run `npm run build`.

---

## 5. TDD (write tests first, then code, then make them pass)

Use the project's standard tooling. If no test runner exists, set up **Vitest** with a
minimal config and a `"test"` script in `package.json`.

- **Task 1:** Unit tests for `normalize` — well-formed input, partial input (missing
  fields), and garbage input (non-JSON-shaped object). Assert clamping, date repair,
  and `kind` defaulting.
- **Task 2:** Mock `fetch`; assert a sample Gemini payload produces a valid
  `AnalysisResult`; assert the error path throws.
- **Task 3:** Mock `fetch`; assert success normalization and error-path throw for OpenAI.
- **Task 4:** Mock `fetch`; assert success normalization and error-path throw for Groq.
- **Task 5:** Integration test with all providers mocked:
  (a) first provider succeeds; (b) first fails → second succeeds; (c) first + second
  fail → third succeeds; (d) all fail → `503 { error: "all_failed" }`;
  (e) missing env key → provider skipped.
- **Task 6:** Render test asserting exactly **one** file input renders.
- **Task 7:** Tests/mocks for three paths — working API fills row; forced API failure
  falls back to tesseract; both fail → `"OCR failed"`.

Write the test for each task **before** its implementation. Run the test, watch it fail,
implement, then make it pass.

---

## 6. Verification

Per task, provide a concrete demo:

- **Task 1:** Normalizer tests green; show malformed model output coerced into a valid
  `AnalysisResult`.
- **Task 2:** With `GEMINI_API_KEY` set, a sample receipt returns a valid result.
- **Task 3:** With `OPENAI_API_KEY` set, a sample receipt returns a valid result.
- **Task 4:** With `GROQ_API_KEY` set, a sample receipt returns a valid result.
- **Task 5:** POST a base64 receipt to `/api/analyze` → JSON back; simulate a provider
  outage → chain falls through; all down → 503.
- **Task 6:** App shows a single upload box; dropping files creates "Scanning" rows.
- **Task 7:** Sales receipt auto-tagged "Sale"; expense receipt auto-tagged "Expense";
  API killed → tesseract still fills the row.
- **Task 8:** Full walkthrough: upload mixed receipts → Review ledger (override works)
  → Tax estimate → CSV export reflects correct types. `npm run build` passes.

### Definition of Done
- One upload box; automatic Sale/Expense classification + field extraction via the
  Gemini → OpenAI → Groq → tesseract chain.
- API keys never reach the client.
- Existing ledger, tax-estimate steps, and CSV export work unchanged.
- `npm run build` succeeds; all provider/normalizer/route/UI tests pass.

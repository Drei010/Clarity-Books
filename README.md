# Codex

A small Next.js app using the App Router.

## Prerequisites

- Node.js 18 or newer
- npm

## Install dependencies

This project currently includes `package-lock.json` but no `package.json` in the repository root.

If you already have `package.json`, run:

```bash
npm install
```

If you do not have `package.json`, run:

```bash
npm init -y
npm install next react react-dom
npm install --save-dev typescript @types/react @types/node
```

Then add these scripts to `package.json`:

```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "start": "next start"
}
```

## Run the app locally

Start the development server:

```bash
npm run dev
```

Open your browser to:

```text
http://localhost:3000
```

## Build for production

```bash
npm run build
npm start
```

## Environment variables

The app uses server-side LLM providers to classify and extract receipt data. Copy `.env.local.example` to `.env.local` and add your keys:

```bash
cp .env.local.example .env.local
```

| Variable | Provider | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Google Gemini | `gemini-2.5-flash` vision analysis |
| `OPENAI_API_KEY` | OpenAI | `gpt-4o-mini` vision analysis |
| `GROQ_API_KEY` | Groq | Llama 4 vision analysis |

API keys are read only on the server and never reach the browser.

### Deploying to Vercel

Add the same environment variables in your Vercel project settings under **Settings → Environment Variables**.

## Notes

- The app uses `page.tsx`, `layout.tsx`, and `globals.css` in the project root.
- Receipt images are analyzed server-side by a chain of vision LLMs (Gemini → OpenAI → Groq). If all providers fail, the app falls back to client-side tesseract.js OCR.
- If `npm run dev` fails, ensure `package.json` includes the Next.js scripts above and that dependencies are installed.

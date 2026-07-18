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

## Notes

- The app uses `page.tsx`, `layout.tsx`, and `globals.css` in the project root.
- If `npm run dev` fails, ensure `package.json` includes the Next.js scripts above and that dependencies are installed.

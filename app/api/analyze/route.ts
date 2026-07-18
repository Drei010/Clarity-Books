import { NextRequest, NextResponse } from "next/server";
import { AnalysisResult } from "./types";
import { analyzeWithGemini } from "./providers/gemini";
import { analyzeWithOpenAI } from "./providers/openai";
import { analyzeWithGroq } from "./providers/groq";

const PROVIDER_TIMEOUT_MS = 25000;

interface AnalyzeRequest {
  imageBase64?: string;
  mimeType?: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("provider timeout")), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

export async function POST(request: NextRequest) {
  let body: AnalyzeRequest;
  try {
    body = (await request.json()) as AnalyzeRequest;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const { imageBase64, mimeType } = body;
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return NextResponse.json({ error: "missing_imageBase64" }, { status: 400 });
  }
  if (!mimeType || typeof mimeType !== "string") {
    return NextResponse.json({ error: "missing_mimeType" }, { status: 400 });
  }

  const providers: Array<{ name: string; fn: () => Promise<AnalysisResult> }> = [
    {
      name: "gemini",
      fn: () => analyzeWithGemini(imageBase64, mimeType),
    },
    {
      name: "openai",
      fn: () => analyzeWithOpenAI(imageBase64, mimeType),
    },
    {
      name: "groq",
      fn: () => analyzeWithGroq(imageBase64, mimeType),
    },
  ];

  for (const provider of providers) {
    try {
      const result = await withTimeout(provider.fn(), PROVIDER_TIMEOUT_MS);
      return NextResponse.json({ ...result, provider: provider.name });
    } catch {
      // Continue to next provider
    }
  }

  return NextResponse.json({ error: "all_failed" }, { status: 503 });
}

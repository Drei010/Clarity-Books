import { NextRequest, NextResponse } from "next/server";
import { matchResponse, faqList } from "../../../lib/chatbot-responses";
import { getAIResponse } from "../../../lib/ai-providers";

interface ChatRequest {
  message?: string;
}

const FALLBACK_MESSAGE =
  "I can only help with tax estimates right now. Try asking about percentage tax calculation.";

function isFaqMatch(input: string): boolean {
  const normalized = input.toLowerCase().trim();
  return faqList.some((faq) =>
    faq.keywords.some((keyword) => normalized.includes(keyword))
  );
}

export async function POST(request: NextRequest) {
  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const { message } = body;
  if (!message || typeof message !== "string" || !message.trim()) {
    return NextResponse.json({ error: "missing_message" }, { status: 400 });
  }

  const trimmed = message.trim();

  if (isFaqMatch(trimmed)) {
    const answer = matchResponse(trimmed);
    return NextResponse.json({ answer, source: "faq" });
  }

  try {
    const { text, provider } = await getAIResponse(trimmed);
    return NextResponse.json({ answer: text, source: "ai", provider });
  } catch {
    return NextResponse.json({ answer: FALLBACK_MESSAGE, source: "fallback" });
  }
}

import { AnalysisResult, normalize, RECEIPT_PROMPT } from "../types";

const API_KEY = process.env.GROQ_API_KEY;
const MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";

const PROMPT = RECEIPT_PROMPT;

export async function analyzeWithGroq(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  if (!API_KEY) {
    throw new Error("GROQ_API_KEY not configured");
  }

  const dataUrl = `data:${mimeType};base64,${imageBase64}`;

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: "You are a receipt parsing assistant." },
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      max_tokens: 1024,
    }),
  });

  if (!response.ok) {
    throw new Error(`Groq request failed: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (data.error) {
    throw new Error(`Groq error: ${data.error.message ?? "unknown"}`);
  }

  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Groq returned no content");
  }

  // Groq/Llama may wrap JSON in markdown fences; strip them.
  const cleaned = text.replace(/```json\s?/g, "").replace(/```\s?/g, "").trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error("Groq returned invalid JSON");
  }

  return normalize(parsed);
}

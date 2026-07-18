import { AnalysisResult, normalize, RECEIPT_PROMPT } from "../types";

const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = "gpt-4o-mini";

const PROMPT = RECEIPT_PROMPT;

export async function analyzeWithOpenAI(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  if (!API_KEY) {
    throw new Error("OPENAI_API_KEY not configured");
  }

  const dataUrl = `data:${mimeType};base64,${imageBase64}`;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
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
      response_format: { type: "json_object" },
      max_tokens: 1024,
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI request failed: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (data.error) {
    throw new Error(`OpenAI error: ${data.error.message ?? "unknown"}`);
  }

  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("OpenAI returned no content");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("OpenAI returned invalid JSON");
  }

  return normalize(parsed);
}

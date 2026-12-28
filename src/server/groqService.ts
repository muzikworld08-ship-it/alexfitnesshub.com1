import fetch from "node-fetch";

export interface GroqChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export async function callGroqAiChat(options: {
  systemInstruction: string;
  userMessage: string;
  history?: Array<{ role: string; message?: string; content?: string }>;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ ok: boolean; reply?: string; model?: string; error?: string }> {
  const apiKey = process.env.GROQ_API_KEY?.trim() || "";
  if (!apiKey) {
    return { ok: false, error: "GROQ_API_KEY is not configured on the server." };
  }

  const messages: GroqChatMessage[] = [
    { role: "system", content: options.systemInstruction }
  ];

  if (Array.isArray(options.history)) {
    for (const h of options.history.slice(-8)) {
      const role = h.role === "user" ? "user" : "assistant";
      const content = String(h.message || h.content || "").trim();
      if (content) {
        messages.push({ role, content });
      }
    }
  }

  messages.push({ role: "user", content: options.userMessage });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), Math.max(5000, options.timeoutMs || 35000));

  try {
    const bodyPayload: Record<string, any> = {
      model: GROQ_MODEL,
      messages,
      max_tokens: Math.max(1500, options.maxTokens || 2500),
      temperature: typeof options.temperature === "number" ? options.temperature : 0.6,
    };
    if (options.jsonMode) {
      bodyPayload.response_format = { type: "json_object" };
    }

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal as any,
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data?.error?.message || data?.message || `Groq HTTP error ${response.status}`;
      return { ok: false, model: GROQ_MODEL, error: errMsg };
    }

    const reply = data?.choices?.[0]?.message?.content?.trim() || "";
    if (!reply) {
      return { ok: false, model: GROQ_MODEL, error: "Groq returned an empty response." };
    }

    return { ok: true, reply, model: String(data?.model || GROQ_MODEL) };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return { ok: false, model: GROQ_MODEL, error: "Groq request timed out." };
    }
    return { ok: false, model: GROQ_MODEL, error: err?.message || "Groq network request failed." };
  } finally {
    clearTimeout(timeoutId);
  }
}

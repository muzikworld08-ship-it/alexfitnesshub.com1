import fetch from "node-fetch";

export interface GroqChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function callGroqAiChat(options: {
  systemInstruction: string;
  userMessage: string;
  history?: Array<{ role: string; message?: string; content?: string }>;
  maxTokens?: number;
  temperature?: number;
}): Promise<{ ok: boolean; reply?: string; error?: string }> {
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

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages,
        max_tokens: Math.max(1500, options.maxTokens || 1500),
        temperature: options.temperature || 0.7
      })
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data?.error?.message || data?.message || `Groq HTTP error ${response.status}`;
      return { ok: false, error: errMsg };
    }

    const reply = data?.choices?.[0]?.message?.content?.trim() || "";
    if (!reply) {
      return { ok: false, error: "Groq returned an empty response." };
    }

    return { ok: true, reply };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Groq network request failed." };
  }
}

// Using native global fetch

export interface GroqChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GROQ_FALLBACK_MODEL = "llama-3.3-70b-versatile";
export const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

/**
 * Reads GROQ_API_KEY dynamically (after dotenv.config()) and strips accidental surrounding quotes.
 */
export function getGroqApiKey(): string {
  const raw = String(process.env.GROQ_API_KEY || "").trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length > 1) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length > 1)
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

export function getGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

export function isGroqConfigured(): boolean {
  return Boolean(getGroqApiKey());
}

export function getGroqDiagnostic(): {
  configured: boolean;
  model: string;
  fallbackModel: string;
  message: string;
} {
  const configured = isGroqConfigured();
  const model = getGroqModel();
  return {
    configured,
    model,
    fallbackModel: DEFAULT_GROQ_FALLBACK_MODEL,
    message: configured
      ? `Groq is configured (model: ${model}).`
      : "GROQ_API_KEY is missing in server environment variables. Add it in Settings → Secrets (or your host's environment settings) and restart the server.",
  };
}

/**
 * Safely extracts and parses a JSON object from an LLM reply,
 * handling markdown ```json fences or stray leading/trailing commentary.
 */
export function extractJsonFromAiReply(raw: string): { ok: boolean; data?: any; error?: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, error: "AI returned an empty response." };
  }

  // 1. Direct parse
  try {
    return { ok: true, data: JSON.parse(trimmed) };
  } catch {
    // continue
  }

  // 2. Strip ```json ... ``` fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return { ok: true, data: JSON.parse(fenceMatch[1].trim()) };
    } catch {
      // continue
    }
  }

  // 3. Slice outermost { ... }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return { ok: true, data: JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) };
    } catch {
      // continue
    }
  }

  return { ok: false, error: "Groq returned malformed JSON that could not be parsed." };
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGroqAiChat(options: {
  systemInstruction: string;
  userMessage: string;
  history?: Array<{ role: string; message?: string; content?: string }>;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
  reasoningEffort?: "low" | "medium" | "high";
  timeoutMs?: number;
  maxRetries?: number;
  model?: string;
}): Promise<{ ok: boolean; reply?: string; model?: string; status?: number; attempts?: number; error?: string }> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: "GROQ_API_KEY is not configured on the server. Add GROQ_API_KEY in Settings → Secrets (or your hosting environment) and restart the server.",
    };
  }

  let activeModel = options.model?.trim() || getGroqModel();
  let triedFallbackModel = false;
  const maxRetries = Math.max(1, Math.min(4, Math.round(options.maxRetries ?? 3)));
  const timeoutMs = Math.max(5000, Math.min(90000, options.timeoutMs || 35000));

  const messages: GroqChatMessage[] = [
    { role: "system", content: options.systemInstruction },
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

  const bodyPayload: Record<string, any> = {
    model: activeModel,
    messages,
    max_tokens: Math.max(1200, Math.min(8192, options.maxTokens || 3500)),
    temperature: typeof options.temperature === "number" ? options.temperature : 0.45,
  };
  if (options.jsonMode) {
    bodyPayload.response_format = { type: "json_object" };
  }
  if (activeModel.toLowerCase().includes("gpt-oss")) {
    bodyPayload.reasoning_effort = options.reasoningEffort || "low";
  }

  let lastError = "Groq request failed.";
  let lastStatus: number | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal as any,
      });

      lastStatus = response.status;
      const data: any = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errMsg = data?.error?.message || data?.message || `Groq HTTP error ${response.status}`;
        lastError = errMsg;

        if (response.status === 401) {
          return {
            ok: false,
            model: activeModel,
            status: 401,
            attempts: attempt,
            error: "Groq rejected GROQ_API_KEY (HTTP 401). Check that the key in your server secrets is valid and has no extra spaces.",
          };
        }

        // If reasoning_effort is unsupported by the model, strip and retry
        if (
          response.status === 400 &&
          bodyPayload.reasoning_effort &&
          /reasoning_effort|reasoning/i.test(errMsg)
        ) {
          delete bodyPayload.reasoning_effort;
          continue;
        }

        // If response_format json_object is rejected by a specific model, retry once without strict response_format
        if (
          response.status === 400 &&
          bodyPayload.response_format &&
          /response_format|json_object|json mode/i.test(errMsg)
        ) {
          delete bodyPayload.response_format;
          continue;
        }

        // If configured model is unavailable/decommissioned, retry once with fallback model
        if (
          !triedFallbackModel &&
          activeModel !== DEFAULT_GROQ_FALLBACK_MODEL &&
          (response.status === 404 ||
            (response.status === 400 &&
              /model_not_found|model_decommissioned|does not exist|not found|decommissioned/i.test(errMsg)))
        ) {
          triedFallbackModel = true;
          activeModel = DEFAULT_GROQ_FALLBACK_MODEL;
          bodyPayload.model = activeModel;
          delete bodyPayload.reasoning_effort;
          continue;
        }

        if (isRetryableHttpStatus(response.status) && attempt < maxRetries) {
          const retryAfterRaw = Number(response.headers.get("retry-after"));
          const backoffMs =
            Number.isFinite(retryAfterRaw) && retryAfterRaw > 0
              ? Math.min(6000, retryAfterRaw * 1000)
              : Math.min(5000, 600 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250));
          await sleep(backoffMs);
          continue;
        }

        return { ok: false, model: activeModel, status: response.status, attempts: attempt, error: errMsg };
      }

      const reply = String(data?.choices?.[0]?.message?.content || "").trim();
      if (!reply) {
        lastError = "Groq returned an empty response.";
        if (attempt < maxRetries) {
          // If reasoning model consumed budget before answering, lower reasoning effort
          if (bodyPayload.reasoning_effort && bodyPayload.reasoning_effort !== "low") {
            bodyPayload.reasoning_effort = "low";
          }
          await sleep(400 * attempt);
          continue;
        }
        return { ok: false, model: activeModel, status: response.status, attempts: attempt, error: lastError };
      }

      return {
        ok: true,
        reply,
        model: String(data?.model || activeModel),
        status: response.status,
        attempts: attempt,
      };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        lastError = `Groq request timed out after ${Math.round(timeoutMs / 1000)}s.`;
      } else {
        lastError = err?.message || "Groq network request failed.";
      }
      if (attempt < maxRetries) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return { ok: false, model: activeModel, status: lastStatus, attempts: maxRetries, error: lastError };
}

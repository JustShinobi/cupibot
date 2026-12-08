import { describe, expect, it, vi } from "vitest";
import {
  AiConsultationError,
  AiContentBlockedError,
  formatAiFailure,
  isAiContentBlockedError,
} from "../src/infrastructure/ai/ai-error.js";
import {
  GeminiClient,
  normalizeGeminiModelName,
  parseInlineImage,
} from "../src/infrastructure/ai/providers/gemini-client.js";
import {
  inferSupportedThinkingLevels,
  listGeminiModels,
  resolveGeminiGenerationConfig,
} from "../src/infrastructure/ai/providers/gemini-models.js";
import { GeminiRuntimeManager } from "../src/infrastructure/ai/providers/gemini-runtime-manager.js";

describe("Gemini model discovery and generationConfig rules", () => {
  it("normalizes models/ prefix and detects inline image MIME types", () => {
    expect(normalizeGeminiModelName("models/gemini-4-hydrogen")).toBe("gemini-4-hydrogen");
    expect(parseInlineImage("/9j/4AAQSkZJRg==")).toEqual({
      mimeType: "image/jpeg",
      data: "/9j/4AAQSkZJRg==",
    });
    expect(parseInlineImage("iVBORw0KGgoAAAANSUhEUgAA")).toEqual({
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAA",
    });
    expect(parseInlineImage("data:image/webp;base64,abc123")).toEqual({
      mimeType: "image/webp",
      data: "abc123",
    });
  });

  it("lists generateContent models from Google API, filters non-chat models, and infers thinking levels", async () => {
    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          models: [
            {
              name: "models/gemini-3.5-flash-lite",
              displayName: "Gemini 3.5 Flash-Lite",
              supportedGenerationMethods: ["generateContent"],
              thinking: true,
            },
            {
              name: "models/gemini-4-hydrogen",
              displayName: "Gemini 4 Hydrogen",
              supportedGenerationMethods: ["generateContent"],
              thinking: true,
            },
            {
              name: "models/gemini-4-carbon",
              displayName: "Gemini 4 Carbon",
              supportedGenerationMethods: ["generateContent"],
              thinking: true,
            },
            {
              name: "models/gemini-3.8-flash-tts",
              displayName: "Gemini 3.8 Flash TTS",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-embedding-2",
              displayName: "Gemini Embedding 2",
              supportedGenerationMethods: ["embedContent"],
            },
          ],
        }),
        { status: 200 },
      ));

    const models = await listGeminiModels({
      apiKey: "valid-google-api-key",
      fetchImpl: fetchMock,
    });

    expect(models.map((m) => m.id)).toEqual([
      "gemini-4-carbon",
      "gemini-4-hydrogen",
      "gemini-3.5-flash-lite",
    ]);
    expect(inferSupportedThinkingLevels("gemini-4-hydrogen")).toEqual([
      "default",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
    expect(inferSupportedThinkingLevels("gemini-4-carbon")).toEqual([
      "default",
      "low",
      "medium",
      "high",
    ]);
    expect(inferSupportedThinkingLevels("gemini-3.5-flash-lite")).toEqual([
      "default",
      "minimal",
      "low",
      "medium",
      "high",
    ]);
  });

  it("builds compliant generationConfig across Gemini 4, Gemini 3.5, Gemini 2.5 Pro, and 2.5 Flash", () => {
    const g4Low = resolveGeminiGenerationConfig("gemini-4-hydrogen", 10, 0.1, "low");
    expect(g4Low).toEqual({
      thinkingConfig: { thinkingLevel: "LOW" },
      maxOutputTokens: 8_202,
    });
    expect("temperature" in g4Low).toBe(false);

    const g4ClampMinimal = resolveGeminiGenerationConfig("gemini-4-hydrogen", 10, 0.1, "minimal");
    expect(g4ClampMinimal.thinkingConfig).toEqual({ thinkingLevel: "LOW" });

    const g35Minimal = resolveGeminiGenerationConfig("gemini-3.5-flash-lite", 10, 0.1, "minimal");
    expect(g35Minimal).toEqual({
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      maxOutputTokens: 8_202,
    });

    const g25Pro = resolveGeminiGenerationConfig("gemini-2.5-pro", 10, 0.1, "default");
    expect(g25Pro).toEqual({
      temperature: 0.1,
      maxOutputTokens: 8_202,
    });
    expect("thinkingConfig" in g25Pro).toBe(false);

    const g25ProMinimalClamp = resolveGeminiGenerationConfig("gemini-2.5-pro", 10, 0.1, "minimal");
    expect(g25ProMinimalClamp).toEqual({
      temperature: 0.1,
      thinkingConfig: { thinkingBudget: 1_024 },
      maxOutputTokens: 1_280,
    });

    const g25Flash = resolveGeminiGenerationConfig("gemini-2.5-flash", 10, 0.1, "default");
    expect(g25Flash).toEqual({
      temperature: 0.1,
      thinkingConfig: { thinkingBudget: 0 },
      maxOutputTokens: 64,
    });

    expect(inferSupportedThinkingLevels("gemini-2.0-flash")).toEqual(["default"]);
    expect(inferSupportedThinkingLevels("gemma-3-27b-it")).toEqual(["default"]);
    const nonThinking = resolveGeminiGenerationConfig("gemma-3-27b-it", 10, 0.2, "low");
    expect(nonThinking).toEqual({
      temperature: 0.2,
      maxOutputTokens: 64,
    });
    expect("thinkingConfig" in nonThinking).toBe(false);
  });

  it("extracts and humanizes HTTP 400 API key not valid error on listGeminiModels", async () => {
    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 400, message: "API key not valid. Please pass a valid API key." },
        }),
        { status: 400 },
      ));

    let err: unknown;
    try {
      await listGeminiModels({ apiKey: "invalid-key-123", fetchImpl: fetchMock });
    } catch (e) {
      err = e;
    }

    expect(formatAiFailure(err, "pt-BR").message).toContain("GEMINI_API_KEY ausente ou inválida");
    expect(formatAiFailure(err, "es").message).toContain("GEMINI_API_KEY ausente o inválida");
  });
});

describe("GeminiClient", () => {
  it("sends multimodal Gemini 4 request via x-goog-api-key header with thinkingLevel and without temperature", async () => {
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    const fetchMock: typeof fetch = vi.fn(async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;

      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { text: "ignored thought", thought: true },
                  { text: "8:strong match attractive smile" },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = new GeminiClient({
      apiKey: "secret-gemini-key-12345",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/",
      thinkingLevel: "low",
      fetchImpl: fetchMock,
    });

    const output = await client.generate({
      context: "attractiveness scoring",
      model: "models/gemini-4-hydrogen",
      prompt: "Score:",
      images: ["/9j/4AAQSkZJRg=="],
      temperature: 0.1,
      maxOutputTokens: 10,
      timeoutMs: 5_000,
    });

    expect(output).toBe("8:strong match attractive smile");
    expect(capturedUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
    );
    expect(capturedUrl).not.toContain("secret-gemini-key-12345");
    expect(capturedHeaders["x-goog-api-key"]).toBe("secret-gemini-key-12345");
    expect(capturedBody.generationConfig).toEqual({
      thinkingConfig: { thinkingLevel: "LOW" },
      maxOutputTokens: 8_202,
    });
  });

  it("fails fast when model is empty and humanizes Gemini network/model errors accurately", async () => {
    const client = new GeminiClient({
      apiKey: "key-1234567",
      fetchImpl: vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    });

    await expect(
      client.generate({
        context: "swipe",
        model: "",
        prompt: "hi",
        temperature: 0.1,
        maxOutputTokens: 10,
        timeoutMs: 1_000,
      }),
    ).rejects.toThrow(/gemini model is not selected/);

    let netErr: unknown;
    try {
      await client.generate({
        context: "swipe",
        model: "gemini-4-hydrogen",
        prompt: "hi",
        temperature: 0.1,
        maxOutputTokens: 10,
        timeoutMs: 1_000,
      });
    } catch (e) {
      netErr = e;
    }

    expect(formatAiFailure(netErr, "pt-BR").message).toContain("API do Gemini");
    expect(formatAiFailure(netErr, "pt-BR").message).not.toContain("Ollama");
  });

  it("retries on HTTP 429 using Retry-After and succeeds", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = vi.fn(async () => {
      calls++;

      if (calls === 1) {
        return new Response(
          JSON.stringify({ error: { message: "Quota exceeded" } }),
          { status: 429, headers: { "Retry-After": "0.01" } },
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "FEMALE" }] }, finishReason: "STOP" }],
        }),
        { status: 200 },
      );
    });

    const client = new GeminiClient({
      apiKey: "key-test-retry",
      maxRateLimitRetries: 2,
      retryBaseDelayMs: 10,
      fetchImpl: fetchMock,
    });

    const text = await client.generate({
      context: "gender check",
      model: "gemini-4-hydrogen",
      prompt: "FEMALE or MALE",
      temperature: 0.1,
      maxOutputTokens: 10,
      timeoutMs: 5_000,
    });

    expect(text).toBe("FEMALE");
    expect(calls).toBe(2);
  });

  it("throws AiContentBlockedError when response is blocked by SAFETY and redacts API key on 401", async () => {
    const secret = "AIzaSySuperSecretKey999";
    const safetyClient = new GeminiClient({
      apiKey: secret,
      fetchImpl: vi.fn(async () =>
        new Response(
          JSON.stringify({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }),
          { status: 200 },
        )),
    });

    let caught: unknown;
    try {
      await safetyClient.generate({
        context: "body type check",
        model: "gemini-4-hydrogen",
        prompt: "PASS or FAIL",
        temperature: 0.1,
        maxOutputTokens: 5,
        timeoutMs: 5_000,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AiContentBlockedError);
    expect(isAiContentBlockedError(caught)).toBe(true);

    const authClient = new GeminiClient({
      apiKey: secret,
      fetchImpl: vi.fn(async () =>
        new Response(
          JSON.stringify({ error: { message: `Invalid key ${secret} supplied` } }),
          { status: 401 },
        )),
    });

    await expect(
      authClient.generate({
        context: "chat reply",
        model: "gemini-4-hydrogen",
        prompt: "hi",
        temperature: 0.7,
        maxOutputTokens: 50,
        timeoutMs: 5_000,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(AiConsultationError);
      expect((err as Error).message).not.toContain(secret);
      expect((err as Error).message).toContain("[REDACTED]");

      return true;
    });
  });
});

describe("GeminiRuntimeManager", () => {
  it("fails fast when key or model is missing and verifies chosen models", async () => {
    const missingKeyManager = new GeminiRuntimeManager({ apiKey: "" });
    await expect(missingKeyManager.startServer()).rejects.toThrow(/GEMINI_API_KEY/);

    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(JSON.stringify({ name: "models/gemini-4-hydrogen" }), { status: 200 }));
    const manager = new GeminiRuntimeManager({
      apiKey: "valid-key-123456",
      fetchImpl: fetchMock,
    });

    await expect(manager.ensureReady([""])).rejects.toThrow(/gemini model is not selected/);
    await manager.ensureReady(["gemini-4-hydrogen", "models/gemini-4-hydrogen"]);
    await manager.activate("gemini-4-hydrogen");
    await manager.releaseModels();
    await manager.shutdown();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

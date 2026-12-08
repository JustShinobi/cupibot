import { describe, expect, it, vi } from "vitest";
import {
  AiConsultationError,
  AiContentBlockedError,
  isAiContentBlockedError,
} from "../src/infrastructure/ai/ai-error.js";
import {
  GeminiClient,
  normalizeGeminiModelName,
  parseInlineImage,
} from "../src/infrastructure/ai/providers/gemini-client.js";
import { GeminiRuntimeManager } from "../src/infrastructure/ai/providers/gemini-runtime-manager.js";

describe("GeminiClient helpers", () => {
  it("normalizes models/ prefix", () => {
    expect(normalizeGeminiModelName("models/gemini-2.5-flash")).toBe("gemini-2.5-flash");
    expect(normalizeGeminiModelName("gemini-2.5-pro")).toBe("gemini-2.5-pro");
  });

  it("detects inline image MIME types from raw base64 and data URLs", () => {
    expect(parseInlineImage("/9j/4AAQSkZJRg==")).toEqual({
      mimeType: "image/jpeg",
      data: "/9j/4AAQSkZJRg==",
    });
    expect(parseInlineImage("iVBORw0KGgoAAAANSUhEUgAA")).toEqual({
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAA",
    });
    expect(parseInlineImage("UklGRh4AAABXRUJQ")).toEqual({
      mimeType: "image/webp",
      data: "UklGRh4AAABXRUJQ",
    });
    expect(parseInlineImage("data:image/png;base64,abc123")).toEqual({
      mimeType: "image/png",
      data: "abc123",
    });
  });
});

describe("GeminiClient", () => {
  it("sends multimodal request via x-goog-api-key header with thinkingBudget=0 for 2.5 models", async () => {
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
      fetchImpl: fetchMock,
    });

    const output = await client.generate({
      context: "attractiveness scoring",
      model: "models/gemini-2.5-flash",
      prompt: "Score:",
      images: ["/9j/4AAQSkZJRg=="],
      temperature: 0.1,
      maxOutputTokens: 10,
      timeoutMs: 5_000,
    });

    expect(output).toBe("8:strong match attractive smile");
    expect(capturedUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    );
    expect(capturedUrl).not.toContain("secret-gemini-key-12345");
    expect(capturedHeaders["x-goog-api-key"]).toBe("secret-gemini-key-12345");
    expect(capturedBody).toMatchObject({
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 16,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });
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
      model: "gemini-2.5-flash",
      prompt: "FEMALE or MALE",
      temperature: 0.1,
      maxOutputTokens: 10,
      timeoutMs: 5_000,
    });

    expect(text).toBe("FEMALE");
    expect(calls).toBe(2);
  });

  it("throws AiContentBlockedError when response or prompt is blocked by SAFETY", async () => {
    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ finishReason: "SAFETY", content: { parts: [] } }],
        }),
        { status: 200 },
      ));

    const client = new GeminiClient({
      apiKey: "key-safety-test",
      fetchImpl: fetchMock,
    });

    let caught: unknown;

    try {
      await client.generate({
        context: "body type check",
        model: "gemini-2.5-flash",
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
  });

  it("redacts API key if echoed in upstream error message", async () => {
    const secret = "AIzaSySuperSecretKey999";
    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: { message: `Invalid key ${secret} supplied` } }),
        { status: 401 },
      ));

    const client = new GeminiClient({
      apiKey: secret,
      fetchImpl: fetchMock,
    });

    await expect(
      client.generate({
        context: "chat reply",
        model: "gemini-2.5-flash",
        prompt: "hi",
        temperature: 0.7,
        maxOutputTokens: 50,
        timeoutMs: 5_000,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(AiConsultationError);
      const msg = (err as Error).message;
      expect(msg).not.toContain(secret);
      expect(msg).toContain("[REDACTED]");

      return true;
    });
  });
});

describe("GeminiRuntimeManager", () => {
  it("fails fast when GEMINI_API_KEY is empty and verifies models when configured", async () => {
    const missingKeyManager = new GeminiRuntimeManager({ apiKey: "" });
    await expect(missingKeyManager.startServer()).rejects.toThrow(/GEMINI_API_KEY/);

    const fetchMock: typeof fetch = vi.fn(async () =>
      new Response(JSON.stringify({ name: "models/gemini-2.5-flash" }), { status: 200 }));
    const manager = new GeminiRuntimeManager({
      apiKey: "valid-key-123456",
      fetchImpl: fetchMock,
    });

    await manager.ensureReady(["gemini-2.5-flash", "models/gemini-2.5-flash"]);
    await manager.activate("gemini-2.5-flash");
    await manager.releaseModels();
    await manager.shutdown();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

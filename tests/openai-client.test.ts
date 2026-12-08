import { describe, expect, it, vi } from "vitest";
import { loadAppConfig, type ResolvedAppConfig } from "../src/config/app-config.js";
import { AiContentBlockedError } from "../src/infrastructure/ai/ai-error.js";
import { OpenAiClient } from "../src/infrastructure/ai/providers/openai-client.js";
import { isLocalOpenAiEndpoint, listOpenAiModels } from "../src/infrastructure/ai/providers/openai-models.js";
import { OpenAiRuntimeManager } from "../src/infrastructure/ai/providers/openai-runtime-manager.js";
import { createAiClient, createAiRuntimeManager } from "../src/infrastructure/ai/providers/provider-factory.js";

describe("OpenAI-Compatible Provider", () => {
  it("formats multimodal image_url payloads and retries on HTTP 429", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      calls++;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { message: "rate limit" } }), {
          status: 429,
          headers: { "retry-after": "0.01" },
        });
      }
      const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(parsedBody.model).toBe("gpt-4o-mini");
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: "8:great style" } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = new OpenAiClient({
      apiKey: "sk-test-secret-key",
      baseUrl: "https://api.openai.com/v1",
      maxRateLimitRetries: 2,
      retryBaseDelayMs: 10,
      fetchImpl: fetchMock,
    });

    const out = await client.generate({
      context: "scoring",
      model: "gpt-4o-mini",
      prompt: "score profile",
      images: ["iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB"],
      temperature: 0.1,
      maxOutputTokens: 60,
      timeoutMs: 5_000,
    });

    expect(out).toBe("8:great style");
    expect(calls).toBe(2);
  });

  it("maps content_filter / refusal to AiContentBlockedError and supports localhost without API key", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: "content_filter", message: { refusal: "blocked" } }],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const localClient = new OpenAiClient({
      apiKey: "",
      baseUrl: "http://127.0.0.1:1234/v1",
      fetchImpl: fetchMock,
    });

    await expect(
      localClient.generate({
        context: "vision",
        model: "llava-local",
        prompt: "check",
        temperature: 0.1,
        maxOutputTokens: 20,
        timeoutMs: 2_000,
      }),
    ).rejects.toBeInstanceOf(AiContentBlockedError);
  });

  it("discovers chat-capable models and wires through provider-factory", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: "gpt-4o-mini" },
            { id: "text-embedding-3-small" },
            { id: "whisper-1" },
            { id: "gpt-4.1" },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const models = await listOpenAiModels({
      apiKey: "sk-test-123456",
      fetchImpl: fetchMock,
    });
    expect(models.map((m) => m.id)).toEqual(["gpt-4.1", "gpt-4o-mini"]);

    const base = loadAppConfig();
    const cfg: ResolvedAppConfig = {
      ...base,
      ai: { provider: "openai", swipeModel: "gpt-4o-mini", chatModel: "gpt-4o-mini" },
      openai: { ...base.openai, apiKey: "sk-test-123456", swipeModel: "gpt-4o-mini", chatModel: "gpt-4o-mini" },
    };

    expect(createAiClient(cfg).provider).toBe("openai");
    const runtime = createAiRuntimeManager(cfg);
    expect(runtime).toBeInstanceOf(OpenAiRuntimeManager);
    expect(runtime.requiresLocalBootstrap).toBe(false);
    expect(isLocalOpenAiEndpoint("http://127.0.0.1:1234/v1")).toBe(true);
    expect(isLocalOpenAiEndpoint("http://[::1]:1234/v1")).toBe(true);
    expect(isLocalOpenAiEndpoint("https://api.openai.com/v1")).toBe(false);
    await expect(runtime.ensureReady(["gpt-4o-mini"])).resolves.toBeUndefined();
  });
});

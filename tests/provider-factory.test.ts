import { describe, expect, it, vi } from "vitest";
import { ChatSession } from "../src/application/chat-session.js";
import { SwipeSession } from "../src/application/swipe-session.js";
import { StatsTracker } from "../src/application/stats-tracker.js";
import { loadAiConfig } from "../src/config/ai-config.js";
import {
  buildChatConfig,
  buildChatSessionConfig,
  buildSessionConfig,
  loadAppConfig,
  type ResolvedAppConfig,
} from "../src/config/app-config.js";
import type { AiClientPort, ChatPagePort, MatchHandlerPort, SwipePagePort } from "../src/domain/types.js";
import { AiConsultationError, AiContentBlockedError } from "../src/infrastructure/ai/ai-error.js";
import { ChatGenerator } from "../src/infrastructure/ai/chat-generator.js";
import { ConversationAnalyzer } from "../src/infrastructure/ai/conversation-analyzer.js";
import { ProfileClassifier } from "../src/infrastructure/ai/profile-classifier.js";
import { OllamaClient } from "../src/infrastructure/ai/providers/ollama-client.js";
import {
  createAiClient,
  createAiRuntimeManager,
} from "../src/infrastructure/ai/providers/provider-factory.js";
import { getDataDir, setDataDir } from "../src/config/data-dir.js";
import { createTempDir, removeTempDir } from "./helpers/temp-dir.js";

describe("provider-factory", () => {
  it("creates Ollama client and runtime manager when AI_PROVIDER is ollama", () => {
    const base = loadAppConfig();
    const config: ResolvedAppConfig = {
      ...base,
      ai: { provider: "ollama", swipeModel: "llava:7b", chatModel: "qwen2.5:7b" },
    };

    const client = createAiClient(config);
    const runtime = createAiRuntimeManager(config);

    expect(client.provider).toBe("ollama");
    expect(runtime.provider).toBe("ollama");
    expect(runtime.requiresLocalBootstrap).toBe(true);
  });

  it("creates Gemini client and runtime manager when AI_PROVIDER is gemini", () => {
    const base = loadAppConfig();
    const config: ResolvedAppConfig = {
      ...base,
      ai: {
        provider: "gemini",
        swipeModel: "gemini-2.5-flash",
        chatModel: "gemini-2.5-flash",
      },
      gemini: {
        ...base.gemini,
        apiKey: "test-key",
      },
    };

    const client = createAiClient(config);
    const runtime = createAiRuntimeManager(config);

    expect(client.provider).toBe("gemini");
    expect(runtime.provider).toBe("gemini");
    expect(runtime.requiresLocalBootstrap).toBe(false);
  });
});

describe("ChatGenerator & ProfileClassifier over AiClientPort", () => {
  it("uses dynamic personaName instead of hardcoded Kevin when retrying rejected replies", async () => {
    const prompts: string[] = [];
    const aiConfig = loadAiConfig();
    aiConfig.chat.personaName = "Mateus";

    const fakeClient: AiClientPort = {
      provider: "gemini",
      generate: vi.fn(async (req) => {
        prompts.push(req.prompt);

        if (prompts.length === 1) {
          return "Qué interesante! 😊";
        }

        return "ah legal demais isso jaja";
      }),
    };

    const generator = new ChatGenerator(fakeClient, "gemini-2.5-flash", aiConfig);
    const reply = await generator.generateReply(
      {
        name: "Julia",
        platformId: "123",
        messages: [{ sender: "them", content: "viajo bastante", timestamp: new Date() }],
      },
      [],
    );

    expect(reply.message).toBe("ah legal demais isso jaja");
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("Mateus");
    expect(prompts[1]).not.toContain("Kevin");
  });

  it("classifies profile end-to-end through an external AiClientPort", async () => {
    const aiConfig = loadAiConfig();
    const responses = ["FEMALE", "PASS", "9:strong visual match"];
    let idx = 0;

    const fakeClient: AiClientPort = {
      provider: "gemini",
      generate: vi.fn(async () => responses[idx++] ?? "8:good"),
    };

    const classifier = new ProfileClassifier(fakeClient, "gemini-2.5-flash", aiConfig);
    const result = await classifier.classify({
      name: "Camila",
      age: "25",
      bio: "arquitetura",
      raw: "Camila 25 arquitetura",
      photos: ["base64photo1"],
    });

    expect(result).toEqual({ approved: true });
  });

  it("continues swipe session using ON_EXTRACT_FAILURE when a single profile hits AiContentBlockedError", async () => {
    const app = loadAppConfig();
    const sessionConfig = {
      ...buildSessionConfig(app, "tinder", 8),
      maxSwipes: 1,
      swipeCooldownMs: 0,
      restBreakMaxMs: 0,
      postLikeMatchCheckMs: 0,
      onExtractFailure: "pass" as const,
    };
    const stats = new StatsTracker();
    const progressEvents: number[] = [];
    stats.setProgressCallback((p) => progressEvents.push(p.current));

    const swipePage: SwipePagePort = {
      navigate: vi.fn(async () => {}),
      isOnSwipeScreen: vi.fn(async () => true),
      clickLike: vi.fn(async () => {}),
      clickPass: vi.fn(async () => {}),
      hasPopup: vi.fn(async () => false),
      hasMatchPopup: vi.fn(async () => false),
      sendMatchMessage: vi.fn(async () => false),
      dismissPopup: vi.fn(async () => {}),
      hasOutOfLikes: vi.fn(async () => false),
      extractProfileInfo: vi.fn(async () => ({
        name: "Bia",
        age: "24",
        bio: "",
        raw: "Bia 24",
        photos: ["photo1"],
      })),
      simulateProfileBrowsing: vi.fn(async () => {}),
      simulateIdleBehavior: vi.fn(async () => {}),
    };

    const matchHandler: MatchHandlerPort = {
      handlePopups: vi.fn(async () => false),
    };

    const session = new SwipeSession(
      swipePage,
      {
        swipeDelay: () => 0,
        batchPause: () => 0,
        nextBatchSize: () => 10,
        viewingDelay: () => 0,
        restBreakDuration: () => 0,
      },
      matchHandler,
      stats,
      sessionConfig,
      {
        classify: vi.fn(async () => {
          throw new AiContentBlockedError("attractiveness scoring", "SAFETY");
        }),
        personalizeOpener: vi.fn(async (_p, b) => b),
      },
      null,
    );

    const outcome = await session.run();

    expect(outcome.reason).toBe("completed");
    expect(swipePage.clickPass).toHaveBeenCalledTimes(1);
    expect(stats.summary().errors).toBe(1);
    expect(progressEvents).toEqual([1]);
  });

  it("sends generate request via OllamaClient and handles errors", async () => {
    let bodySent: Record<string, unknown> = {};
    const fetchOk: typeof fetch = vi.fn(async (_url, init) => {
      bodySent = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;

      return new Response(JSON.stringify({ response: "FEMALE" }), { status: 200 });
    });

    const client = new OllamaClient({ baseUrl: "http://127.0.0.1:11434/", fetchImpl: fetchOk });
    const res = await client.generate({
      context: "gender check",
      model: "llava:7b",
      prompt: "gender?",
      images: ["img1"],
      temperature: 0.1,
      maxOutputTokens: 10,
      timeoutMs: 5_000,
    });

    expect(res).toBe("FEMALE");
    expect(bodySent.images).toEqual(["img1"]);

    const fetchErr: typeof fetch = vi.fn(async () => new Response("fail", { status: 500 }));
    const failing = new OllamaClient({ baseUrl: "http://127.0.0.1:11434", fetchImpl: fetchErr });
    await expect(
      failing.generate({
        context: "test",
        model: "llava:7b",
        prompt: "hi",
        temperature: 0.1,
        maxOutputTokens: 5,
        timeoutMs: 5_000,
      }),
    ).rejects.toThrow(/ollama responded with status 500/);
  });

  it("generates and persists analysis report via ConversationAnalyzer over AiClientPort", async () => {
    const originalDir = getDataDir();
    const tempDir = createTempDir("cupibot-analyzer-");

    try {
      setDataDir(tempDir);
      const fakeClient: AiClientPort = {
        provider: "gemini",
        generate: vi.fn(async () => "## Resumo executivo\nBom desempenho"),
      };
      const analyzer = new ConversationAnalyzer(fakeClient, "gemini-2.5-flash", {
        systemPrompt: "Metrics: {metricsJson}\nSamples: {conversationSamples}",
        temperature: 0.4,
        timeoutMs: 10_000,
        maxConversationSamples: 5,
      });

      const report = await analyzer.generateReport([], [], []);

      expect(report.reportMarkdown).toContain("Resumo executivo");
    } finally {
      setDataDir(originalDir);
      removeTempDir(tempDir);
    }
  });

  it("does not amplify HTTP 429 across photo budgets and falls back on blocked bio in personalizeOpener", async () => {
    const aiConfig = loadAiConfig();
    let calls429 = 0;
    const rateLimitedClient: AiClientPort = {
      provider: "gemini",
      generate: vi.fn(async () => {
        calls429++;
        throw new AiConsultationError("gender check", "gemini responded with status 429");
      }),
    };

    const classifier429 = new ProfileClassifier(rateLimitedClient, "gemini-4-hydrogen", aiConfig);
    await expect(
      classifier429.classify({
        name: "Ana",
        age: "23",
        bio: "praia",
        raw: "Ana 23",
        photos: ["p1", "p2", "p3", "p4"],
      }),
    ).rejects.toThrow(/status 429/);
    expect(calls429).toBe(1);

    const blockedOpenerClient: AiClientPort = {
      provider: "gemini",
      generate: vi.fn(async () => {
        throw new AiContentBlockedError("opener personalization", "SAFETY", "prompt");
      }),
    };
    const classifierOpener = new ProfileClassifier(blockedOpenerClient, "gemini-4-hydrogen", aiConfig);
    const opener = await classifierOpener.personalizeOpener(
      { name: "Sofia", age: "25", bio: "bio longa valida", raw: "Sofia 25", photos: [] },
      "Hola, todo bien?",
    );
    expect(opener).toBe("Hola, todo bien?");
  });

  it("skips a single safety-blocked conversation in ChatSession without aborting the cycle", async () => {
    const app = loadAppConfig();
    const aiConfig = loadAiConfig();
    const chatPage: ChatPagePort = {
      navigateToMessages: vi.fn(async () => {}),
      getConversationPreviews: vi.fn(async () => [
        { name: "BlockedChat", platformId: "b1", index: 0 },
        { name: "CleanChat", platformId: "c2", index: 1 },
      ]),
      getAllVisibleConversations: vi.fn(async () => []),
      scrollConversationList: vi.fn(async () => {}),
      openConversation: vi.fn(async () => {}),
      getOpenConversationName: vi.fn(async () => ""),
      readMessages: vi.fn(async () => [
        { sender: "them" as const, content: "oi tudo bem?", timestamp: new Date() },
      ]),
      typeMessage: vi.fn(async () => true),
      confirmSend: vi.fn(async () => true),
      sendMessage: vi.fn(async () => true),
      goBackToConversationList: vi.fn(async () => {}),
    };

    let call = 0;
    const session = new ChatSession(
      chatPage,
      {
        generateReply: vi.fn(async () => {
          call++;
          if (call === 1) {
            throw new AiContentBlockedError("chat reply generation", "SAFETY");
          }
          return { message: "tudo otimo e ai?", unknownQuestions: [] };
        }),
      },
      {
        load: (_id, name) => ({ name, platformId: _id, messages: [] }),
        save: () => {},
        merge: (id, name, msgs) => ({ name, platformId: id, messages: msgs }),
        listAll: () => [],
        exportHistorical: () => {},
      },
      { loadKnownContext: () => [], logUnknownQuestion: () => {} },
      { save: () => {}, loadAll: () => [], hasInstagram: () => false },
      { save: () => {}, loadAll: () => [], isUnmatched: () => false },
      { ...buildChatConfig(app), chatReplyAll: true, chatDryRun: false, chatSendDelayS: 0 },
      buildChatSessionConfig(aiConfig),
    );

    await expect(session.runCycle()).resolves.toBeUndefined();
    expect(chatPage.confirmSend).toHaveBeenCalledTimes(1);
  });
});

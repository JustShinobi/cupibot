import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatSession, isDuplicateReplyMessage } from "../src/application/chat-session.js";
import { SwipeSession } from "../src/application/swipe-session.js";
import { loadAiConfig } from "../src/config/ai-config.js";
import { getDataDir, setDataDir } from "../src/config/data-dir.js";
import type {
  AiClientPort,
  ChatGeneratorPort,
  ChatPagePort,
  ConversationStorePort,
  DelayCalculatorPort,
  MatchHandlerPort,
  PersonalContextStorePort,
  ProfileClassifierPort,
  StatsTrackerPort,
  SwipePagePort,
  UnmatchStorePort,
} from "../src/domain/types.js";
import { ChatGenerator } from "../src/infrastructure/ai/chat-generator.js";
import { InstagramStore } from "../src/infrastructure/storage/instagram-store.js";
import { PendingReplyStore } from "../src/infrastructure/storage/pending-reply-store.js";
import { ProfileSnapshotStore } from "../src/infrastructure/storage/profile-snapshot-store.js";
import { createTempDir, removeTempDir } from "./helpers/temp-dir.js";

describe("Chat Funnel, Copilot Queue, Duplicate Guard & Swipe Circuit Breakers", () => {
  let tempDir: string;
  let originalDataDir: string;

  beforeEach(() => {
    originalDataDir = getDataDir();
    tempDir = createTempDir("funnel-copilot-");
    setDataDir(tempDir);
  });

  afterEach(() => {
    setDataDir(originalDataDir);
    removeTempDir(tempDir);
  });

  it("does not falsely drop numeric/emoji replies or longer sentences sharing a short earlier word", () => {
    const history = [
      { sender: "me" as const, content: "claro", timestamp: new Date() },
      { sender: "them" as const, content: "que horas?", timestamp: new Date() },
    ];

    expect(isDuplicateReplyMessage("20h", history)).toBe(false);
    expect(isDuplicateReplyMessage("😂", history)).toBe(false);
    expect(isDuplicateReplyMessage("claro, bora combinar na sexta de noite!", history)).toBe(false);
    expect(isDuplicateReplyMessage("Claro!", history)).toBe(true);
  });

  it("captures Instagram & WhatsApp and sends ONE closing reply instead of ghosting", async () => {
    const igStore = new InstagramStore();
    const sentMessages: string[] = [];
    const generateCalls: Array<{ isClosing?: boolean }> = [];

    const chatPage: ChatPagePort = {
      navigateToMessages: vi.fn(async () => {}),
      getConversationPreviews: vi.fn(async () => [{ name: "Bia", platformId: "p1", index: 0 }]),
      getAllVisibleConversations: vi.fn(async () => []),
      scrollConversationList: vi.fn(async () => {}),
      openConversation: vi.fn(async () => {}),
      getOpenConversationName: vi.fn(async () => "Bia"),
      readMessages: vi.fn(async () => [
        { sender: "me" as const, content: "me passa seu whats?", timestamp: new Date() },
        { sender: "them" as const, content: "meu whats é +55 11 99888-7766", timestamp: new Date() },
      ]),
      typeMessage: vi.fn(async (msg: string) => {
        sentMessages.push(msg);
        return true;
      }),
      confirmSend: vi.fn(async () => true),
      sendMessage: vi.fn(async () => true),
      goBackToConversationList: vi.fn(async () => {}),
    };

    const generator: ChatGeneratorPort = {
      generateReply: vi.fn(async (_conv, _ctx, opts) => {
        generateCalls.push({ isClosing: opts?.isClosingContactReply });
        return { message: "boa, vou te chamar lá agora", unknownQuestions: [] };
      }),
    };

    const convStore: ConversationStorePort = {
      load: vi.fn(),
      save: vi.fn(),
      merge: vi.fn((_id, name, msgs) => ({ name, platformId: "p1", messages: msgs })),
      listAll: vi.fn(() => []),
      exportHistorical: vi.fn(),
    };
    const ctxStore: PersonalContextStorePort = {
      loadKnownContext: vi.fn(() => []),
      logUnknownQuestion: vi.fn(),
    };
    const unmatchStore: UnmatchStorePort = {
      save: vi.fn(),
      loadAll: vi.fn(() => []),
      isUnmatched: vi.fn(() => false),
    };

    const session = new ChatSession(
      chatPage,
      generator,
      convStore,
      ctxStore,
      igStore,
      unmatchStore,
      {
        chatDryRun: false,
        chatCopilot: false,
        chatReplyAll: true,
        chatModel: "test",
        chatSendDelayS: 0,
        chatMaxConversations: 5,
        chatCycleMinMin: 5,
        chatCycleMaxMin: 10,
        ollamaUrl: "http://localhost",
        headless: true,
      },
      {
        personaName: "Lucas",
        instagramHandle: "@lucas",
        selfHandles: new Set(["lucas"]),
        instagramAskPattern: /insta|whats/i,
        systemConversations: new Set(),
        systemMessagePatterns: [],
      },
    );

    // Cycle 1: captures WhatsApp AND sends the closing message
    await session.runCycle();
    const savedContacts = igStore.loadAll();
    expect(savedContacts).toHaveLength(1);
    expect(savedContacts[0]?.kind).toBe("whatsapp");
    expect(savedContacts[0]?.closingSent).toBe(true);
    expect(generateCalls).toEqual([{ isClosing: true }]);
    expect(sentMessages).toEqual(["boa, vou te chamar lá agora"]);

    // Cycle 2: closingSent is now true, so no further messages are generated
    await session.runCycle();
    expect(generateCalls).toHaveLength(1);
  });

  it("queues drafts in Copilot mode and sends edited approved draft on next cycle + injects match profile context", async () => {
    const pendingStore = new PendingReplyStore();
    const profileStore = new ProfileSnapshotStore();
    profileStore.save({
      name: "Clara",
      age: "24",
      bio: "fã de surf e fotografia analógica",
      visualHook: "câmera 35mm na praia",
      capturedAt: new Date().toISOString(),
    });

    const capturedPrompts: string[] = [];
    setDataDir(originalDataDir);
    const aiConfig = loadAiConfig();
    setDataDir(tempDir);
    aiConfig.chat.personaName = "Rafael";
    const fakeClient: AiClientPort = {
      provider: "gemini",
      generate: vi.fn(async (req) => {
        capturedPrompts.push(req.prompt);
        return "curte fotografar em filme mesmo? muito massa";
      }),
    };
    const realGenerator = new ChatGenerator(fakeClient, "gemini-2.5-flash", aiConfig);

    const typedMessages: string[] = [];
    const chatPage: ChatPagePort = {
      navigateToMessages: vi.fn(async () => {}),
      getConversationPreviews: vi.fn(async () => [{ name: "Clara", platformId: "c1", index: 0 }]),
      getAllVisibleConversations: vi.fn(async () => []),
      scrollConversationList: vi.fn(async () => {}),
      openConversation: vi.fn(async () => {}),
      getOpenConversationName: vi.fn(async () => "Clara"),
      readMessages: vi.fn(async () => [
        { sender: "them" as const, content: "oi tudo certo?", timestamp: new Date() },
      ]),
      typeMessage: vi.fn(async (msg: string) => {
        typedMessages.push(msg);
        return true;
      }),
      confirmSend: vi.fn(async () => true),
      sendMessage: vi.fn(async () => true),
      goBackToConversationList: vi.fn(async () => {}),
    };

    const convStore: ConversationStorePort = {
      load: vi.fn(),
      save: vi.fn(),
      merge: vi.fn((_id, name, msgs) => ({ name, platformId: "c1", messages: msgs })),
      listAll: vi.fn(() => []),
      exportHistorical: vi.fn(),
    };
    const ctxStore: PersonalContextStorePort = {
      loadKnownContext: vi.fn(() => []),
      logUnknownQuestion: vi.fn(),
    };
    const unmatchStore: UnmatchStorePort = {
      save: vi.fn(),
      loadAll: vi.fn(() => []),
      isUnmatched: vi.fn(() => false),
    };

    const session = new ChatSession(
      chatPage,
      realGenerator,
      convStore,
      ctxStore,
      new InstagramStore(),
      unmatchStore,
      {
        chatDryRun: false,
        chatCopilot: true,
        chatReplyAll: true,
        chatModel: "gemini-2.5-flash",
        chatSendDelayS: 0,
        chatMaxConversations: 5,
        chatCycleMinMin: 8,
        chatCycleMaxMin: 15,
        ollamaUrl: "http://localhost",
        headless: true,
      },
      {
        personaName: "Rafael",
        instagramHandle: "@rafa",
        selfHandles: new Set(["rafa"]),
        instagramAskPattern: /insta/i,
        systemConversations: new Set(),
        systemMessagePatterns: [],
      },
      pendingStore,
      profileStore,
    );

    // Cycle 1: queues draft in PendingReplyStore without sending
    await session.runCycle();
    expect(typedMessages).toHaveLength(0);
    expect(capturedPrompts[0]).toContain("fã de surf e fotografia analógica");
    expect(capturedPrompts[0]).toContain("câmera 35mm na praia");
    expect(capturedPrompts[0]).toContain("Rafael:");

    // Repeating cycle while pending for the SAME incoming message does NOT re-call LLM
    await session.runCycle();
    expect(capturedPrompts).toHaveLength(1);

    const drafts = pendingStore.loadActive();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.status).toBe("pending");

    // User edits & approves draft in UI
    pendingStore.approve(drafts[0]!.id, "fotografia analógica é demais, usa qual câmera?");

    // Cycle 3: delivers the approved draft without calling LLM again
    await session.runCycle();
    expect(typedMessages).toEqual(["fotografia analógica é demais, usa qual câmera?"]);
    expect(capturedPrompts).toHaveLength(1);
    expect(pendingStore.loadActive()).toHaveLength(0);
  });

  it("avoids homonym profile collisions and handles legacy empty-platformId Instagram entries + dismissed Copilot drafts", async () => {
    const profileStore = new ProfileSnapshotStore();
    profileStore.save({
      name: "Ana",
      age: "22",
      bio: "medicina",
      capturedAt: new Date().toISOString(),
    });
    profileStore.save({
      name: "Ana",
      age: "29",
      bio: "direito",
      capturedAt: new Date().toISOString(),
    });
    // Ambiguous homonym ("Ana" has 2 distinct snapshots) -> returns null rather than wrong bio
    expect(profileStore.findByName("Ana")).toBeNull();

    // Legacy InstagramStore entry with empty platformId matched by (platformId, name)
    const igStore = new InstagramStore();
    igStore.save({
      name: "Mariana",
      platformId: "",
      handle: "mari_ig",
      collectedAt: new Date().toISOString(),
      source: "them",
      closingSent: false,
    });
    expect(igStore.hasInstagram("tinder_999", "Mariana")).toBe(true);
    expect(igStore.needsClosingMessage("tinder_999", "Mariana")).toBe(true);
    igStore.markClosingSent("tinder_999", "Mariana");
    expect(igStore.needsClosingMessage("tinder_999", "Mariana")).toBe(false);

    // Dismissed Copilot draft is hidden from loadActive() and not regenerated for same message
    const pendingStore = new PendingReplyStore();
    const draft = pendingStore.upsertPending({
      platformId: "p9",
      name: "Lia",
      lastThemMessage: "oi!",
      draftMessage: "opa tudo bem?",
    });
    pendingStore.dismiss(draft.id);
    expect(pendingStore.loadActive()).toHaveLength(0);
    expect(pendingStore.findForConversation("p9", "Lia")?.status).toBe("dismissed");
  });

  it("stops SwipeSession on login_required block state and consecutive extract failures", async () => {
    const stats: StatsTrackerPort = {
      recordLike: vi.fn(),
      recordPass: vi.fn(),
      recordMatch: vi.fn(),
      recordMessageSent: vi.fn(),
      recordFiltered: vi.fn(),
      recordError: vi.fn(),
      finish: vi.fn(),
      summary: vi.fn(),
      printProgress: vi.fn(),
      printSummary: vi.fn(),
    };
    const delayCalc: DelayCalculatorPort = {
      swipeDelay: () => 0,
      batchPause: () => 0,
      nextBatchSize: () => 10,
      viewingDelay: () => 0,
      restBreakDuration: () => 0,
    };
    const matchHandler: MatchHandlerPort = { handlePopups: vi.fn(async () => false) };
    const classifier: ProfileClassifierPort = {
      classify: vi.fn(async () => ({ approved: true })),
      personalizeOpener: vi.fn(async () => "oi"),
    };

    const makePage = (overrides: Partial<SwipePagePort>): SwipePagePort => ({
      navigate: vi.fn(async () => {}),
      isOnSwipeScreen: vi.fn(async () => false),
      clickLike: vi.fn(async () => {}),
      clickPass: vi.fn(async () => {}),
      hasPopup: vi.fn(async () => false),
      hasMatchPopup: vi.fn(async () => false),
      sendMatchMessage: vi.fn(async () => false),
      dismissPopup: vi.fn(async () => {}),
      hasOutOfLikes: vi.fn(async () => false),
      extractProfileInfo: vi.fn(async () => null),
      simulateProfileBrowsing: vi.fn(async () => {}),
      simulateIdleBehavior: vi.fn(async () => {}),
      ...overrides,
    });

    const baseCfg = {
      maxSwipes: 10,
      minDelayMs: 0,
      maxDelayMs: 0,
      batchPauseMinMs: 0,
      batchPauseMaxMs: 0,
      batchSizeMin: 10,
      batchSizeMax: 10,
      headless: true,
      swipeCooldownMs: 0,
      viewingDelayMaxMs: 0,
      restBreakMinMs: 0,
      restBreakMaxMs: 0,
      chatBreakResumeMs: 0,
      swipeModel: "test",
      ollamaUrl: "http://localhost",
      minAttractivenessScore: 8,
      chatBreakInterval: 10,
      onExtractFailure: "pass" as const,
      maxConsecutiveExtractFailures: 3,
    };

    const loginBlockedPage = makePage({ detectBlockState: vi.fn(async () => "login_required") });
    const s1 = new SwipeSession(loginBlockedPage, delayCalc, matchHandler, stats, baseCfg, classifier, null);
    expect((await s1.run()).reason).toBe("login_required");
    expect(loginBlockedPage.clickPass).not.toHaveBeenCalled();

    const nullCardsPage = makePage({ detectBlockState: vi.fn(async () => null) });
    const s2 = new SwipeSession(nullCardsPage, delayCalc, matchHandler, stats, baseCfg, classifier, null);
    expect((await s2.run()).reason).toBe("extract_circuit_breaker");
    expect(nullCardsPage.clickPass).toHaveBeenCalledTimes(2);
  });
});

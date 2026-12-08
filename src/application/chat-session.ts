import type {
  ChatBreakPort,
  ChatConfig,
  ChatGeneratorPort,
  ChatMessage,
  ChatPagePort,
  ChatSessionConfig,
  ContactKind,
  ConversationPreview,
  ConversationStorePort,
  InstagramStorePort,
  PendingReplyStorePort,
  PersonalContextStorePort,
  ProfileSnapshotStorePort,
  UnmatchStorePort,
} from "../domain/types.js";
import { detectUnmatches } from "./unmatch-detector.js";
import { isAiConsultationError, isAiContentBlockedError } from "../infrastructure/ai/ai-error.js";

const INSTAGRAM_PATTERN =
  /(?:@([a-zA-Z0-9_.]{2,30})\b)|(?:instagram\.com\/([a-zA-Z0-9_.]{2,30}))|(?:(?:insta|ig)\s*(?:é|es|is|:)\s*@?([a-zA-Z0-9_.]{2,30}))/i;

const WHATSAPP_EXPLICIT_PATTERN =
  /(?:whats(?:app)?|wpp|zap|cel|número|numero|number)\s*(?:é|es|is|:|-)?\s*(\+?\d[\d\s().-]{7,18}\d)/i;

const PHONE_ONLY_PATTERN = /^\+?\d[\d\s().-]{7,18}\d$/;

const DEFAULT_MIN_CYCLE_FLOOR_MS = 30_000;

export interface ChatRunResult {
  reason: "aborted" | "completed";
  cyclesCompleted: number;
  repliesSent: number;
}

export function isDuplicateReplyMessage(newMessage: string, history: ChatMessage[]): boolean {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim();

  const newNorm = normalize(newMessage);
  const myHistory = history.filter((m) => m.sender === "me");

  if (!newNorm) {
    const rawTrimmed = newMessage.trim();
    return rawTrimmed.length > 0 && myHistory.some((m) => m.content.trim() === rawTrimmed);
  }

  const newTokens = new Set(newNorm.split(" ").filter(Boolean));

  return myHistory.some((m) => {
    const existingNorm = normalize(m.content);
    if (!existingNorm) {
      return false;
    }

    if (existingNorm === newNorm) {
      return true;
    }

    if (newNorm.length >= 24 && existingNorm.length >= 24 && newTokens.size >= 4) {
      const existingTokens = new Set(existingNorm.split(" ").filter(Boolean));
      let overlap = 0;
      for (const token of newTokens) {
        if (existingTokens.has(token)) {
          overlap++;
        }
      }
      const union = new Set([...newTokens, ...existingTokens]).size;
      if (union > 0 && overlap / union >= 0.88) {
        return true;
      }
    }

    return false;
  });
}

export class ChatSession implements ChatBreakPort {
  private aborted = false;
  private cyclesCompleted = 0;
  private totalRepliesSent = 0;

  constructor(
    private readonly chatPage: ChatPagePort,
    private readonly chatGenerator: ChatGeneratorPort,
    private readonly conversationStore: ConversationStorePort,
    private readonly contextStore: PersonalContextStorePort,
    private readonly instagramStore: InstagramStorePort,
    private readonly unmatchStore: UnmatchStorePort,
    private readonly config: ChatConfig,
    private readonly sessionConfig: ChatSessionConfig,
    private readonly pendingReplyStore: PendingReplyStorePort | null = null,
    private readonly profileSnapshotStore: ProfileSnapshotStorePort | null = null,
  ) {}

  abort(): void {
    this.aborted = true;
  }

  async run(): Promise<ChatRunResult> {
    console.log("[Chat] Starting chat session (loop mode)...");
    console.log(
      `[Chat] Mode: ${this.config.chatReplyAll ? "reply all" : "reply latest only"} | ` +
        `Dry run: ${this.config.chatDryRun ? "ON (read only)" : "OFF"} | ` +
        `Copilot: ${this.config.chatCopilot ? "ON (approval queue)" : "OFF"} | ` +
        `Model: ${this.config.chatModel} | ` +
        `Send delay: ${this.config.chatSendDelayS}s`,
    );

    let cycle = 1;

    while (!this.aborted) {
      console.log(`\n[Chat] ═══ Cycle ${cycle} started at ${new Date().toLocaleTimeString()} ═══`);

      await this.runCycle();
      this.cyclesCompleted++;
      cycle++;

      if (this.aborted) {
        break;
      }

      const range = Math.max(0, this.config.chatCycleMaxMin - this.config.chatCycleMinMin);
      const waitMinutes = this.config.chatCycleMinMin + Math.floor(Math.random() * (range + 1));
      const floorMs = this.config.minCycleFloorMs ?? DEFAULT_MIN_CYCLE_FLOOR_MS;
      const waitMs = waitMinutes > 0 ? waitMinutes * 60_000 : floorMs;
      const nextRun = new Date(Date.now() + waitMs);
      const waitLabel = waitMinutes > 0
        ? `${waitMinutes} min`
        : `${Math.round(waitMs / 1000)}s (safety floor)`;

      console.log(
        `[Chat] Next check in ${waitLabel} (at ${nextRun.toLocaleTimeString()}).`,
      );

      await this.sleepWithAbort(waitMs);
    }

    console.log("[Chat] Session stopped.");

    return {
      reason: this.aborted ? "aborted" : "completed",
      cyclesCompleted: this.cyclesCompleted,
      repliesSent: this.totalRepliesSent,
    };
  }

  async runCycle(): Promise<void> {
    try {
      await this.chatPage.navigateToMessages();
      await this.detectUnmatches();

      const previews = await this.waitForConversations();

      if (previews.length === 0) {
        console.log("[Chat] No conversations found.");
        return;
      }

      console.log(`[Chat] Found ${previews.length} conversations.`);

      const limit = Math.min(previews.length, this.config.chatMaxConversations);
      let repliesSent = 0;

      for (let i = 0; i < limit && !this.aborted; i++) {
        const preview = previews[i]!;

        try {
          await this.chatPage.openConversation(preview);
          const processed = await this.processConversation(preview, i + 1, limit);

          if (processed) {
            repliesSent++;
            this.totalRepliesSent++;

            if (!this.config.chatReplyAll && !this.config.chatDryRun && !this.config.chatCopilot) {
              console.log("[Chat] CHAT_REPLY_ALL=false, stopping.");
              break;
            }
          }
        } catch (error) {
          if (isAiContentBlockedError(error)) {
            console.warn(
              `[Chat] ${preview.name}: conversation skipped due to safety filter (${error.message})`,
            );
          } else if (isAiConsultationError(error)) {
            throw error;
          } else {
            console.error(
              `[Chat] ${preview.name}: ${error instanceof Error ? error.message : error}`,
            );
          }
        }

        await this.chatPage.goBackToConversationList();
      }

      console.log(`\n[Chat] Cycle complete. Replies sent/queued: ${repliesSent}`);
    } catch (error) {
      if (isAiConsultationError(error)) {
        throw error;
      }

      console.error(
        `[Chat] cycle: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async detectUnmatches(): Promise<void> {
    try {
      const visible = await this.chatPage.getAllVisibleConversations();

      detectUnmatches(visible, {
        conversationStore: this.conversationStore,
        unmatchStore: this.unmatchStore,
        instagramStore: this.instagramStore,
        systemConversations: this.sessionConfig.systemConversations,
      }, "[Chat]");
    } catch (error) {
      console.error(
        `[Chat] unmatch detection: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private isSystemConversation(name: string, messages: ChatMessage[]): boolean {
    if (this.sessionConfig.systemConversations.has(name.toLowerCase().trim())) {
      return true;
    }

    return messages.some((m) =>
      this.sessionConfig.systemMessagePatterns.some((pattern) => pattern.test(m.content)),
    );
  }

  private async processConversation(
    preview: ConversationPreview,
    current: number,
    total: number,
  ): Promise<boolean> {
    const { name, platformId } = preview;
    const freshMessages = await this.chatPage.readMessages();

    if (freshMessages.length === 0) {
      return false;
    }

    if (this.isSystemConversation(name, freshMessages)) {
      console.log(`[Chat] ── ${name} (${current}/${total}) - system/promo conversation, skipped`);
      return false;
    }

    const conversation = this.conversationStore.merge(platformId, name, freshMessages);
    const newlyCaptured = this.detectContact(platformId, name, conversation.messages);
    const lastMessage = conversation.messages[conversation.messages.length - 1]!;

    if (this.instagramStore.hasInstagram(platformId, name)) {
      const needsClosing =
        Boolean(newlyCaptured) || (this.instagramStore.needsClosingMessage?.(platformId, name) ?? false);

      if (!needsClosing || lastMessage.sender === "me") {
        console.log(`[Chat] ── ${name} (${current}/${total}) - contact already obtained, done`);
        return false;
      }
    }

    const existingDraft =
      this.pendingReplyStore?.findForConversation?.(platformId, name)
      ?? this.pendingReplyStore?.findApprovedForConversation(platformId, name)
      ?? null;

    if (lastMessage.sender === "me") {
      if (existingDraft && existingDraft.status !== "dismissed") {
        this.pendingReplyStore?.markSent(existingDraft.id);
      }
      console.log(`[Chat] ── ${name} (${current}/${total}) - already replied`);
      return false;
    }

    if (existingDraft && existingDraft.lastThemMessage === lastMessage.content) {
      if (existingDraft.status === "dismissed") {
        if (this.instagramStore.hasInstagram(platformId, name)) {
          this.instagramStore.markClosingSent?.(platformId, name);
        }
        console.log(`[Chat] ── ${name} (${current}/${total}) - draft dismissed by user, skipped`);
        return false;
      }

      if (existingDraft.status === "pending" && this.config.chatCopilot && !this.config.chatDryRun) {
        console.log(`[Chat] ── ${name} (${current}/${total}) - [COPILOT] draft already awaiting approval`);
        return false;
      }

      if (existingDraft.status === "approved" && !this.config.chatDryRun) {
        console.log(`\n[Chat] ── ${name} (${current}/${total}) [COPILOT APPROVED]`);
        const sentOk = await this.deliverTypedReply(
          name,
          platformId,
          existingDraft.draftMessage,
          conversation.messages,
        );
        if (sentOk) {
          this.pendingReplyStore?.markSent(existingDraft.id);
          if (this.instagramStore.hasInstagram(platformId, name)) {
            this.instagramStore.markClosingSent?.(platformId, name);
          }
        }
        return sentOk;
      }
    }

    const existingContact = this.instagramStore.getEntry?.(platformId, name);
    const isClosingContactReply = Boolean(
      newlyCaptured || (existingContact && existingContact.closingSent === false),
    );
    const capturedContact = newlyCaptured ?? (existingContact
      ? { kind: existingContact.kind ?? "instagram", handle: existingContact.handle }
      : undefined);

    const personalContext = this.contextStore.loadKnownContext();
    const matchProfile = this.profileSnapshotStore?.findByName(name) ?? null;
    const result = await this.chatGenerator.generateReply(
      conversation,
      personalContext,
      {
        matchProfile,
        isClosingContactReply,
        capturedContact,
      },
    );

    if (!result.message) {
      console.log(`[Chat] ── ${name} (${current}/${total}) - AI returned empty, skipped`);
      return false;
    }

    if (isDuplicateReplyMessage(result.message, conversation.messages)) {
      console.log(`[Chat] ── ${name} (${current}/${total}) - duplicate message detected, skipped`);
      return false;
    }

    for (const q of result.unknownQuestions) {
      this.contextStore.logUnknownQuestion(q, name);
    }

    console.log(`\n[Chat] ── ${name} (${current}/${total})`);
    console.log(`[Chat]    ${name}: ${lastMessage.content.substring(0, 120)}${lastMessage.content.length > 120 ? "..." : ""}`);
    console.log(`[Chat]    ${this.sessionConfig.personaName}: ${result.message}`);

    if (this.config.chatDryRun) {
      console.log("[Chat]    [DRY RUN] Not sent.");
      return true;
    }

    if (this.config.chatCopilot && this.pendingReplyStore) {
      this.pendingReplyStore.upsertPending({
        platformId,
        name,
        lastThemMessage: lastMessage.content,
        draftMessage: result.message,
      });
      console.log("[Chat]    [COPILOT] Draft queued for approval in Activity.");
      return true;
    }

    const sentOk = await this.deliverTypedReply(name, platformId, result.message, conversation.messages);
    if (sentOk) {
      if (existingDraft && existingDraft.status !== "dismissed") {
        this.pendingReplyStore?.markSent(existingDraft.id);
      }
      if (isClosingContactReply) {
        this.instagramStore.markClosingSent?.(platformId, name);
      }
    }
    return sentOk;
  }

  private async deliverTypedReply(
    name: string,
    platformId: string,
    replyText: string,
    existingMessages: ChatMessage[],
  ): Promise<boolean> {
    const typed = await this.chatPage.typeMessage(replyText);

    if (!typed) {
      console.log("[Chat]    Failed to type message.");
      return false;
    }

    if (this.config.chatSendDelayS > 0) {
      console.log(`[Chat]    Typed. Sending in ${this.config.chatSendDelayS}s...`);
      await this.countdown(this.config.chatSendDelayS);
    }

    if (this.aborted) {
      console.log("[Chat]    Aborted before sending.");
      return false;
    }

    const freshCheck = await this.chatPage.readMessages();
    const lastFresh = freshCheck[freshCheck.length - 1];

    if (lastFresh && lastFresh.sender === "me") {
      console.log("[Chat]    Stale state: last message is now ours, aborting send.");
      return false;
    }

    const sent = await this.chatPage.confirmSend();

    if (sent) {
      console.log("[Chat]    Sent.");
      const updatedMessages = [
        ...existingMessages,
        {
          sender: "me" as const,
          content: replyText,
          timestamp: new Date(),
        },
      ];
      this.conversationStore.save({ name, platformId, messages: updatedMessages });
      return true;
    }

    console.log("[Chat]    Failed to send.");
    return false;
  }

  private detectContact(
    platformId: string,
    name: string,
    messages: ChatMessage[],
  ): { kind: ContactKind; handle: string } | null {
    if (this.instagramStore.hasInstagram(platformId, name)) {
      return null;
    }

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i]!;
      if (msg.sender !== "them") {
        continue;
      }

      const explicitIg = this.extractExplicitHandle(msg.content);
      if (explicitIg) {
        this.saveCapturedContact(platformId, name, explicitIg, "instagram");
        return { kind: "instagram", handle: explicitIg };
      }

      const explicitWpp = this.extractExplicitWhatsApp(msg.content);
      if (explicitWpp) {
        this.saveCapturedContact(platformId, name, explicitWpp, "whatsapp");
        return { kind: "whatsapp", handle: explicitWpp };
      }

      const contextual = this.extractContextualContact(msg.content, messages, i);
      if (contextual) {
        this.saveCapturedContact(platformId, name, contextual.handle, contextual.kind);
        return contextual;
      }
    }

    return null;
  }

  private saveCapturedContact(
    platformId: string,
    name: string,
    handle: string,
    kind: ContactKind,
  ): void {
    this.instagramStore.save({
      name,
      platformId,
      handle,
      collectedAt: new Date().toISOString(),
      source: "them",
      kind,
      closingSent: false,
    });

    const display = kind === "whatsapp" ? handle : `@${handle}`;
    console.log(`[Chat]    ${kind === "whatsapp" ? "WhatsApp" : "Instagram"} captured: ${display} (from ${name})`);
  }

  private extractExplicitHandle(text: string): string | null {
    const match = INSTAGRAM_PATTERN.exec(text);
    if (!match) {
      return null;
    }

    const handle = (match[1] || match[2] || match[3] || "").trim();
    if (!handle || handle.length < 2) {
      return null;
    }

    if (this.sessionConfig.selfHandles.has(handle.toLowerCase())) {
      return null;
    }

    return handle;
  }

  private extractExplicitWhatsApp(text: string): string | null {
    const match = WHATSAPP_EXPLICIT_PATTERN.exec(text);
    if (!match?.[1]) {
      return null;
    }
    const digits = match[1].replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) {
      return null;
    }
    return match[1].trim();
  }

  private extractContextualContact(
    text: string,
    messages: ChatMessage[],
    currentIndex: number,
  ): { kind: ContactKind; handle: string } | null {
    const trimmed = text.trim();
    const precedingMyMessages = messages
      .slice(Math.max(0, currentIndex - 3), currentIndex)
      .filter((m) => m.sender === "me");

    const askedForContact = precedingMyMessages.some((m) =>
      this.sessionConfig.instagramAskPattern.test(m.content),
    );

    if (!askedForContact) {
      return null;
    }

    if (PHONE_ONLY_PATTERN.test(trimmed)) {
      const digits = trimmed.replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 15) {
        return { kind: "whatsapp", handle: trimmed };
      }
    }

    if (
      trimmed.length >= 3
      && trimmed.length <= 35
      && !trimmed.includes(" ")
      && /^[a-zA-Z0-9_.]+$/.test(trimmed)
      && !/^\d+$/.test(trimmed)
      && !this.sessionConfig.selfHandles.has(trimmed.toLowerCase())
    ) {
      return { kind: "instagram", handle: trimmed };
    }

    return null;
  }

  private async waitForConversations(): Promise<ConversationPreview[]> {
    const maxWaitMs = 5 * 60 * 1_000;
    const retryIntervalMs = 15_000;
    let elapsed = 0;

    while (!this.aborted && elapsed < maxWaitMs) {
      const previews = await this.chatPage.getConversationPreviews();
      if (previews.length > 0) {
        return previews;
      }

      const remaining = Math.round((maxWaitMs - elapsed) / 1_000);
      console.log(
        `[Chat] No conversations found. Retrying in ${retryIntervalMs / 1_000}s... (${remaining}s left)`,
      );

      await sleep(retryIntervalMs);
      elapsed += retryIntervalMs;
    }

    return [];
  }

  private async countdown(seconds: number): Promise<void> {
    const interval = Math.min(seconds, 10);
    for (let remaining = seconds; remaining > 0 && !this.aborted; remaining -= interval) {
      const wait = Math.min(interval, remaining);
      await sleep(wait * 1_000);
      if (remaining - wait > 0) {
        console.log(`[Chat]    ${remaining - wait}s remaining...`);
      }
    }
  }

  private async sleepWithAbort(ms: number): Promise<void> {
    const checkInterval = 30_000;
    let elapsed = 0;

    while (elapsed < ms && !this.aborted) {
      const wait = Math.min(checkInterval, ms - elapsed);
      await sleep(wait);
      elapsed += wait;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

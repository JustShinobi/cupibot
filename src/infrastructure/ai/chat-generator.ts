import type { AiConfigBundle } from "../../config/ai-config.js";
import { resolveAiLanguage } from "../../config/ai-config.js";
import { AiConsultationError } from "./ai-error.js";
import { validateChatMessage } from "./chat-message-validator.js";
import { parseChatResponse } from "./chat-response-parser.js";
import type {
  AiClientPort,
  ChatGenerateOptions,
  ChatGeneratorPort,
  ChatGeneratorResult,
  Conversation,
  PersonalContextEntry,
  ProfileSnapshot,
} from "../../domain/types.js";
import { OllamaClient } from "./providers/ollama-client.js";

function applyPersonaPlaceholders(template: string, personaName: string): string {
  const safePersona = personaName.trim() || "Alex";
  let output = template.replaceAll("{personaName}", safePersona);

  if (safePersona !== "Alex") {
    output = output
      .replace(/\bERES Alex\b/g, `ERES ${safePersona}`)
      .replace(/\bVOCÊ É Alex\b/g, `VOCÊ É ${safePersona}`)
      .replace(/\bYOU ARE Alex\b/g, `YOU ARE ${safePersona}`)
      .replace(/\nAlex:\s*$/, `\n${safePersona}:`);
  }

  return output;
}

export class ChatGenerator implements ChatGeneratorPort {
  private readonly client: AiClientPort;

  constructor(
    clientOrOllamaUrl: AiClientPort | string,
    private readonly model: string,
    private readonly aiConfig: AiConfigBundle,
  ) {
    this.client = typeof clientOrOllamaUrl === "string"
      ? new OllamaClient(clientOrOllamaUrl)
      : clientOrOllamaUrl;
  }

  async generateReply(
    conversation: Conversation,
    personalContext: PersonalContextEntry[],
    options?: ChatGenerateOptions,
  ): Promise<ChatGeneratorResult> {
    const { chat } = this.aiConfig;
    const knownContextBlock = this.buildContextBlock(personalContext, options?.matchProfile);
    const historyBlock = this.buildHistoryBlock(conversation);
    const phaseHint = options?.isClosingContactReply
      ? this.buildClosingContactHint(options.capturedContact)
      : this.buildPhaseHint(conversation);

    const promptTemplate = applyPersonaPlaceholders(chat.systemPrompt, chat.personaName);
    const prompt = promptTemplate
      .replace("{knownContext}", knownContextBlock)
      .replace("{history}", historyBlock)
      .replaceAll("{instagramHandle}", chat.instagramHandle)
      + phaseHint;

    const lastThemMessage = [...conversation.messages]
      .reverse()
      .find((m) => m.sender === "them")?.content ?? "";

    let currentPrompt = prompt;

    for (let attempt = 0; attempt <= chat.maxRetries; attempt++) {
      const raw = await this.query(currentPrompt);
      const { message, unknownQuestions } = parseChatResponse(
        raw,
        chat.personaName,
        chat.instagramHandle,
      );
      const violations = validateChatMessage(message, lastThemMessage, {
        bannedPhrases: chat.bannedPhrases,
        bannedEmojis: chat.bannedEmojis,
      });

      if (violations.length === 0) {
        return { message, unknownQuestions };
      }

      console.log(
        `[Chat] response rejected (attempt ${attempt + 1}/${chat.maxRetries + 1}): ${violations.join(", ")}`,
      );
      console.log(`[Chat] rejected message: "${message}"`);

      if (attempt === chat.maxRetries) {
        throw new AiConsultationError(
          "chat reply generation",
          `could not produce natural reply after ${chat.maxRetries + 1} attempts: ${violations.join(", ")}`,
        );
      }

      currentPrompt = `${prompt}\n\n${this.buildRetryFeedback(attempt + 1, violations, chat.personaName)}`;
    }

    return { message: "", unknownQuestions: [] };
  }

  private buildRetryFeedback(attempt: number, violations: string[], personaName: string): string {
    const lang = resolveAiLanguage();
    const list = violations.map((v) => `- ${v}`).join("\n");

    if (lang === "portugues") {
      return `REJEITADO (tentativa ${attempt}). Problemas detectados:\n${list}\nReescreva APENAS a mensagem de ${personaName} evitando esses problemas. Sem explicações.`;
    }

    if (lang === "english") {
      return `REJECTED (attempt ${attempt}). Detected issues:\n${list}\nRewrite ONLY ${personaName}'s message avoiding those issues. No explanations.`;
    }

    return `RECHAZADO (intento ${attempt}). Problemas detectados:\n${list}\nReescribe SOLO el mensaje de ${personaName} evitando esos problemas. Sin explicaciones.`;
  }

  private buildClosingContactHint(
    captured?: { kind: "instagram" | "whatsapp"; handle: string },
  ): string {
    const lang = resolveAiLanguage();
    const channel = captured?.kind === "whatsapp" ? "WhatsApp" : "Instagram";

    if (lang === "portugues") {
      return `\n\n(Interno: a pessoa acabou de passar o ${channel} (${captured?.handle ?? ""}). Envie UMA mensagem curta e natural confirmando que vai chamar por lá agora. Não faça novas perguntas longas.)`;
    }

    if (lang === "english") {
      return `\n\n(Internal: they just shared their ${channel} (${captured?.handle ?? ""}). Send ONE short, natural closing line confirming you'll message them there now. Do not ask new interview questions.)`;
    }

    return `\n\n(Interno: acaba de pasar su ${channel} (${captured?.handle ?? ""}). Envía UN mensaje corto y natural confirmando que le escribes por ahí ahora. No abras preguntas nuevas.)`;
  }

  private buildPhaseHint(conversation: Conversation): string {
    const { chat } = this.aiConfig;
    const theirMessages = conversation.messages.filter((m) => m.sender === "them");
    const totalExchanges = Math.min(
      conversation.messages.filter((m) => m.sender === "me").length,
      theirMessages.length,
    );

    if (totalExchanges >= 6) {
      return chat.phaseHints.instagram6;
    }

    if (totalExchanges >= 4) {
      return chat.phaseHints.rapport4;
    }

    return "";
  }

  private buildContextBlock(
    entries: PersonalContextEntry[],
    matchProfile?: ProfileSnapshot | null,
  ): string {
    const lang = resolveAiLanguage();
    const blocks: string[] = [];

    if (entries.length === 0) {
      blocks.push(
        lang === "portugues"
          ? "Fatos pessoais sobre você: (nenhum cadastrado ainda)"
          : lang === "english"
            ? "Additional personal Q&A: (none yet)"
            : "Datos personales sobre ti: (ninguno todavía)",
      );
    } else {
      const lines = entries.map((e) => `- P: ${e.question} → R: ${e.answer}`);
      const header = lang === "portugues"
        ? "Fatos pessoais sobre você (memória da persona):"
        : lang === "english"
          ? "Additional personal Q&A (from past conversations):"
          : "Datos personales sobre ti (memoria de la persona):";
      blocks.push(
        lang === "english"
          ? `${header}\n${entries.map((e) => `- Q: ${e.question} → A: ${e.answer}`).join("\n")}`
          : `${header}\n${lines.join("\n")}`,
      );
    }

    if (matchProfile && (matchProfile.age || matchProfile.bio || matchProfile.visualHook)) {
      const ageLabel = lang === "portugues" ? "Idade" : lang === "english" ? "Age" : "Edad";
      const photoLabel = lang === "portugues"
        ? "Detalhe das fotos"
        : lang === "english"
          ? "Photo detail"
          : "Detalle en fotos";
      const matchHeader = lang === "portugues"
        ? `Contexto do perfil de ${matchProfile.name}:`
        : lang === "english"
          ? `Match profile context (${matchProfile.name}):`
          : `Contexto del perfil de ${matchProfile.name}:`;
      const details: string[] = [];
      if (matchProfile.age) details.push(`${ageLabel}: ${matchProfile.age}`);
      if (matchProfile.bio) details.push(`Bio: ${matchProfile.bio}`);
      if (matchProfile.visualHook) details.push(`${photoLabel}: ${matchProfile.visualHook}`);
      blocks.push(`${matchHeader}\n- ${details.join("\n- ")}`);
    }

    return blocks.join("\n\n");
  }

  private buildHistoryBlock(conversation: Conversation): string {
    const { chat } = this.aiConfig;
    const personaName = chat.personaName;

    if (conversation.messages.length === 0) {
      const lang = resolveAiLanguage();
      if (lang === "portugues") {
        return "(Sem mensagens ainda - você está iniciando a conversa)";
      }
      if (lang === "english") {
        return "(No messages yet - you are starting the conversation)";
      }
      return "(Sin mensajes aún - estás iniciando la conversación)";
    }

    const recent = conversation.messages.slice(-chat.maxHistoryMessages);

    return recent
      .map((m) => {
        const label = m.sender === "me" ? personaName : conversation.name;
        return `${label}: ${m.content}`;
      })
      .join("\n");
  }

  private async query(prompt: string): Promise<string> {
    const { chat } = this.aiConfig;

    return this.client.generate({
      context: "chat reply generation",
      model: this.model,
      prompt,
      temperature: chat.temperature,
      maxOutputTokens: 120,
      timeoutMs: chat.timeoutMs,
    });
  }
}

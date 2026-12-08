import fs from "node:fs";
import path from "node:path";
import { resolveAiLanguage } from "../../../src/config/ai-config.js";
import { setDataDir } from "../../../src/config/data-dir.js";
import { reloadEnv } from "../../../src/config/env.js";
import { ConversationStore, parseHistoricalExport } from "../../../src/infrastructure/storage/conversation-store.js";
import { InstagramStore } from "../../../src/infrastructure/storage/instagram-store.js";
import { PendingReplyStore } from "../../../src/infrastructure/storage/pending-reply-store.js";
import { UnmatchStore } from "../../../src/infrastructure/storage/unmatch-store.js";
import type {
  AnalysisReportData,
  AnswerRuntimeQuestionInput,
  ApprovePendingReplyInput,
  ConversationListItem,
  PendingReplyEntry,
} from "../../shared/ipc.js";
import {
  assertPathInsideRoot,
  assertSafeFileName,
} from "../../shared/path-safety.js";
import { getCupiBotDataDir, resolveDataFile } from "../data-path.js";

const SAFE_LANG_DIR_RE = /^[a-z0-9_-]+$/i;

interface RuntimeQuestionRecord {
  question: string;
  answer: string;
  askedBy: string;
  askedAt?: string;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) {
    return fallback;
  }

  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

export class DataService {
  listConversations(): ConversationListItem[] {
    const messagesDir = resolveDataFile("messages");

    if (!fs.existsSync(messagesDir)) {
      return [];
    }

    const store = new ConversationStore(messagesDir);

    return store.listAll().map((entry) => {
      const conversation = store.load(entry.platformId, entry.name);
      const fileName = entry.platformId
        ? `${entry.name}_${entry.platformId}.jsonl`
        : `${entry.name}.jsonl`;

      return {
        fileName,
        name: entry.name,
        platformId: entry.platformId,
        messageCount: conversation.messages.length,
      };
    });
  }

  readConversation(fileName: string): unknown[] {
    const safeName = assertSafeFileName(fileName);
    const messagesDir = resolveDataFile("messages");
    const filePath = assertPathInsideRoot(messagesDir, path.join(messagesDir, safeName));

    if (!fs.existsSync(filePath)) {
      throw new Error(`conversation not found: ${fileName}`);
    }

    return fs.readFileSync(filePath, "utf-8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  }

  readHistorical(): unknown {
    const filePath = resolveDataFile("context", "historical.json");

    if (!fs.existsSync(filePath)) {
      return { version: 1, exportedAt: null, conversations: [] };
    }

    const raw = fs.readFileSync(filePath, "utf-8");
    const conversations = parseHistoricalExport(raw);

    return { conversations };
  }

  readInstagrams(): unknown[] {
    const store = new InstagramStore(resolveDataFile("context", "instagrams.json"));

    return store.loadAll();
  }

  readUnmatches(): unknown[] {
    const store = new UnmatchStore(resolveDataFile("context", "unmatches.json"));

    return store.loadAll();
  }

  readRuntimeContext(): unknown[] {
    const filePath = resolveDataFile("context", "runtime-context.json");
    const raw = readJsonFile<unknown>(filePath, []);

    return Array.isArray(raw) ? raw : [];
  }

  answerRuntimeQuestion(input: AnswerRuntimeQuestionInput): void {
    if (!input || typeof input !== "object") {
      throw new Error("invalid runtime question payload");
    }

    const targetQuestion = typeof input.question === "string" ? input.question.trim() : "";

    if (!targetQuestion) {
      throw new Error("question is required");
    }

    const answer = typeof input.answer === "string" ? input.answer.trim() : "";
    const runtimePath = resolveDataFile("context", "runtime-context.json");
    const rawList = readJsonFile<unknown[]>(runtimePath, []);
    const entries: RuntimeQuestionRecord[] = Array.isArray(rawList)
      ? rawList.map((item) => {
        const record = (item ?? {}) as Record<string, unknown>;

        return {
          question: String(record.question ?? ""),
          answer: String(record.answer ?? ""),
          askedBy: String(record.askedBy ?? ""),
          ...(typeof record.askedAt === "string" ? { askedAt: record.askedAt } : {}),
        };
      })
      : [];

    const normalizedTarget = targetQuestion.toLowerCase();
    let canonicalQuestion = targetQuestion;
    let matched = false;
    const updated = entries.map((entry) => {
      if (entry.question.trim().toLowerCase() === normalizedTarget) {
        matched = true;
        canonicalQuestion = entry.question.trim() || targetQuestion;

        return { ...entry, answer };
      }

      return entry;
    });

    if (!matched) {
      updated.push({
        question: targetQuestion,
        answer,
        askedBy: "user",
        askedAt: new Date().toISOString(),
      });
    }

    fs.mkdirSync(path.dirname(runtimePath), { recursive: true });
    fs.writeFileSync(runtimePath, `${JSON.stringify(updated, null, 2)}\n`, "utf-8");

    if (input.promoteToPersonalContext === true && answer) {
      setDataDir(getCupiBotDataDir());
      reloadEnv();
      const rawLang = resolveAiLanguage();
      const safeLang = SAFE_LANG_DIR_RE.test(rawLang) ? rawLang : "espanol";
      const personalPath = resolveDataFile("config", "ai", safeLang, "personal-context.json");
      const current = readJsonFile<{ entries?: Array<{ question: string; answer: string }> }>(
        personalPath,
        { entries: [] },
      );
      const personalEntries = Array.isArray(current.entries) ? [...current.entries] : [];
      const existingIndex = personalEntries.findIndex(
        (item) => String(item.question ?? "").trim().toLowerCase() === normalizedTarget,
      );

      if (existingIndex >= 0) {
        const preservedQ = personalEntries[existingIndex]?.question.trim() || canonicalQuestion;
        personalEntries[existingIndex] = { question: preservedQ, answer };
      } else {
        personalEntries.push({ question: canonicalQuestion, answer });
      }

      fs.mkdirSync(path.dirname(personalPath), { recursive: true });
      fs.writeFileSync(
        personalPath,
        `${JSON.stringify({ entries: personalEntries }, null, 2)}\n`,
        "utf-8",
      );
    }
  }

  deleteRuntimeQuestion(question: string): void {
    const normalizedTarget = String(question ?? "").trim().toLowerCase();

    if (!normalizedTarget) {
      return;
    }

    const runtimePath = resolveDataFile("context", "runtime-context.json");

    if (!fs.existsSync(runtimePath)) {
      return;
    }

    const rawList = readJsonFile<unknown[]>(runtimePath, []);

    if (!Array.isArray(rawList)) {
      return;
    }

    const filtered = rawList.filter((item) => {
      const record = (item ?? {}) as Record<string, unknown>;

      return String(record.question ?? "").trim().toLowerCase() !== normalizedTarget;
    });

    fs.writeFileSync(runtimePath, `${JSON.stringify(filtered, null, 2)}\n`, "utf-8");
  }

  readPendingReplies(): PendingReplyEntry[] {
    const store = new PendingReplyStore(resolveDataFile("context", "pending-replies.json"));
    return store.loadActive();
  }

  approvePendingReply(input: ApprovePendingReplyInput): PendingReplyEntry | null {
    const id = typeof input?.id === "string" ? input.id.trim() : "";
    if (!id) {
      throw new Error("pending reply id is required");
    }
    const edited = typeof input.editedMessage === "string" ? input.editedMessage : undefined;
    const store = new PendingReplyStore(resolveDataFile("context", "pending-replies.json"));
    return store.approve(id, edited);
  }

  dismissPendingReply(id: string): boolean {
    const cleanId = typeof id === "string" ? id.trim() : "";
    if (!cleanId) {
      return false;
    }
    const store = new PendingReplyStore(resolveDataFile("context", "pending-replies.json"));
    return store.dismiss(cleanId);
  }

  readAnalysisReport(): AnalysisReportData {
    const reportPath = resolveDataFile("context", "analysis-report.md");
    const metricsPath = resolveDataFile("context", "analysis-metrics.json");

    return {
      markdown: fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf-8") : null,
      metrics: fs.existsSync(metricsPath)
        ? JSON.parse(fs.readFileSync(metricsPath, "utf-8"))
        : null,
    };
  }
}

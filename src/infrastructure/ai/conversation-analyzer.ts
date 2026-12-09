import fs from "node:fs";
import path from "node:path";
import {
  computeAnalysisMetrics,
  formatConversationSample,
  pickConversationSamples,
} from "../../domain/analysis-metrics.js";
import type { AnalysisConfig } from "../../config/analysis-config.js";
import { resolveAiLanguage } from "../../config/ai-config.js";
import { resolveDataPath } from "../../config/data-dir.js";
import type {
  AiClientPort,
  Conversation,
  InstagramEntry,
  UnmatchEntry,
  AnalysisReport,
  ConversationAnalyzerPort,
} from "../../domain/types.js";
import { OllamaClient } from "./providers/ollama-client.js";

export type { AnalysisReport } from "../../domain/types.js";

export class ConversationAnalyzer implements ConversationAnalyzerPort {
  private readonly client: AiClientPort;

  constructor(
    clientOrOllamaUrl: AiClientPort | string,
    private readonly model: string,
    private readonly config: AnalysisConfig,
    private readonly personaName = "Me",
  ) {
    this.client = typeof clientOrOllamaUrl === "string"
      ? new OllamaClient(clientOrOllamaUrl)
      : clientOrOllamaUrl;
  }

  async generateReport(
    conversations: Conversation[],
    unmatches: UnmatchEntry[],
    instagrams: InstagramEntry[],
  ): Promise<AnalysisReport> {
    const metrics = computeAnalysisMetrics(conversations, unmatches, instagrams);
    const samples = pickConversationSamples(
      conversations,
      this.config.maxConversationSamples,
    );
    const recentUnmatches = unmatches.slice(-15);
    const aiLang = resolveAiLanguage();
    const emptyConversationsLabel = aiLang === "espanol"
      ? "(sin conversaciones con mensajes)"
      : aiLang === "english"
        ? "(no conversations with messages)"
        : "(sem conversas com mensagens)";

    const prompt = this.config.systemPrompt
      .replace("{metricsJson}", JSON.stringify(metrics, null, 2))
      .replace(
        "{conversationSamples}",
        samples.length > 0
          ? samples.map((c) => formatConversationSample(c, 8, this.personaName)).join("\n\n")
          : emptyConversationsLabel,
      )
      .replace("{unmatchesJson}", JSON.stringify(recentUnmatches, null, 2))
      .replace("{instagramsJson}", JSON.stringify(instagrams, null, 2));

    console.log("[Analysis] generating AI report...");

    const reportMarkdown = (await this.query(prompt)).trim();
    const generatedAt = new Date().toISOString();

    this.persistReport({
      generatedAt,
      metrics,
      reportMarkdown,
    });

    return { generatedAt, metrics, reportMarkdown };
  }

  private persistReport(report: AnalysisReport): void {
    const contextDir = resolveDataPath("context");
    const reportPath = path.join(contextDir, "analysis-report.md");
    const metricsPath = path.join(contextDir, "analysis-metrics.json");

    if (!fs.existsSync(contextDir)) {
      fs.mkdirSync(contextDir, { recursive: true });
    }

    const aiLang = resolveAiLanguage();
    const title = aiLang === "espanol"
      ? "Informe de análisis"
      : aiLang === "english"
        ? "Analysis report"
        : "Relatório de análise";
    const header = `# ${title} - ${report.generatedAt}\n\n`;
    fs.writeFileSync(reportPath, header + report.reportMarkdown, "utf-8");

    fs.writeFileSync(
      metricsPath,
      JSON.stringify(
        { generatedAt: report.generatedAt, metrics: report.metrics },
        null,
        2,
      ),
      "utf-8",
    );

    console.log(`[Analysis] report saved to ${reportPath}`);
    console.log(`[Analysis] metrics saved to ${metricsPath}`);
  }

  private async query(prompt: string): Promise<string> {
    return this.client.generate({
      context: "conversation analysis",
      model: this.model,
      prompt,
      temperature: this.config.temperature,
      maxOutputTokens: 2_500,
      timeoutMs: this.config.timeoutMs,
    });
  }
}

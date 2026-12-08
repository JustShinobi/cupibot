import type {
  AiConfigBundle,
  BeautyFilterConfig,
  GenderFilterConfig,
} from "../../config/ai-config.js";
import { isExcludedName } from "../../config/ai-config.js";
import { AiConsultationError, isAiContentBlockedError } from "./ai-error.js";
import { parseBodyTypeResponse } from "./body-response-parser.js";
import { evaluateGenderResponse } from "./gender-response-parser.js";
import { parseScoringResponse } from "./scoring-parser.js";
import { parseSinglePassVisionResponse } from "./vision-single-pass-parser.js";
import {
  descendingPhotoBudgets,
  selectVisionPhotos,
} from "./vision-photo-utils.js";
import type {
  AiClientPort,
  ClassifierResult,
  ProfileClassifierPort,
  ProfileInfo,
} from "../../domain/types.js";
import { OllamaClient } from "./providers/ollama-client.js";

const RETRY_DELAY_MS = 2_000;
const CONSULTATION_ATTEMPTS = 2;
const NON_RETRYABLE_ERROR_RE =
  /status (?:400|401|403|404|429)\b|GEMINI_API_KEY|OPENAI_API_KEY|gemini model is not selected|openai model is not selected|gemini network error|openai network error/i;

const SCORE_FORMAT_REMINDER =
  "\n\nREMINDER: Score photos/looks only. Ignore personality, bio, and interests. Never refuse to score. Reply with ONE line using format 7:short visual reason. SCORE must be an integer from 1 to 10.";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class ProfileClassifier implements ProfileClassifierPort {
  private readonly excludedNames: Set<string>;
  private readonly client: AiClientPort;

  constructor(
    clientOrOllamaUrl: AiClientPort | string,
    private readonly model: string,
    private readonly aiConfig: AiConfigBundle,
  ) {
    this.client = typeof clientOrOllamaUrl === "string"
      ? new OllamaClient(clientOrOllamaUrl)
      : clientOrOllamaUrl;
    this.excludedNames = new Set(aiConfig.excludedNames.names);
  }

  async classify(profile: ProfileInfo): Promise<ClassifierResult> {
    const detailed = await this.classifyDetailed(profile);
    return detailed.approved
      ? { approved: true }
      : { approved: false, rejectedBy: detailed.rejectedBy };
  }

  async classifyDetailed(profile: ProfileInfo): Promise<ClassifierResult> {
    const { genderFilter, beautyFilter } = this.aiConfig;
    const bioPreview = profile.bio
      ? profile.bio.substring(0, 80) + (profile.bio.length > 80 ? "..." : "")
      : "no bio";

    console.log(
      `[Profile] ── ${profile.name || "Unknown"}, ${profile.age || "?"} ── photos: ${profile.photos.length}`,
    );
    console.log(`[Profile]    bio: ${bioPreview}`);

    if (genderFilter.enabled && genderFilter.checkName) {
      if (isExcludedName(profile.name, this.excludedNames)) {
        console.log(`[Filter] ── SKIP (excluded name: ${profile.name})`);

        return { approved: false, rejectedBy: "name" };
      }
    }

    const hasPhotos = profile.photos.length > 0;
    const hasAnyText = Boolean(profile.name.trim() || profile.bio.trim());

    if (!hasPhotos && !hasAnyText) {
      console.log("[Filter] ── SKIP (empty profile card: no photos, name, or bio)");
      return { approved: false, rejectedBy: "text", reason: "empty profile card" };
    }

    const activeVisionSteps =
      (genderFilter.enabled && genderFilter.checkGender ? 1 : 0)
      + (genderFilter.enabled && genderFilter.checkBodyType ? 1 : 0)
      + (beautyFilter.enabled ? 1 : 0);

    if (
      hasPhotos
      && beautyFilter.singlePassVision !== false
      && activeVisionSteps >= 2
    ) {
      return this.classifySinglePassWithFallback(profile, genderFilter, beautyFilter);
    }

    if (hasPhotos && genderFilter.enabled) {
      if (genderFilter.checkGender) {
        const gender = await this.checkGender(profile.photos, genderFilter);

        if (gender.rejected) {
          console.log(`[Filter] ── SKIP (${gender.label} detected in photos)`);

          return { approved: false, rejectedBy: "gender" };
        }
      }

      if (genderFilter.checkBodyType) {
        const bodyType = await this.checkBodyType(profile, genderFilter);

        if (bodyType === "fail") {
          console.log("[Filter] ── SKIP (body type rejected)");

          return { approved: false, rejectedBy: "body" };
        }
      }
    }

    if (!hasPhotos && genderFilter.enabled && genderFilter.checkTextOnly) {
      return this.classifyTextOnly(profile, genderFilter);
    }

    if (!beautyFilter.enabled) {
      console.log("[AI] ── LIKE (beauty filter disabled)");

      return { approved: true };
    }

    return this.scoreAttractiveness(profile, beautyFilter);
  }

  async personalizeOpener(profile: ProfileInfo, baseOpener: string): Promise<string> {
    const hasMeaningfulBio = profile.bio
      && profile.bio.length > 3
      && /[a-zA-ZÀ-ÿ]{3,}/.test(profile.bio);

    if (!hasMeaningfulBio) {
      return baseOpener;
    }

    const prompt = this.aiConfig.openers.personalizePrompt
      .replace("{opener}", baseOpener)
      .replace("{name}", profile.name || "Unknown")
      .replace("{age}", profile.age || "?")
      .replace("{bio}", profile.bio);

    let result: string;

    try {
      result = await this.query(
        "opener personalization",
        prompt,
        [],
        80,
        this.aiConfig.genderFilter.temperature,
        this.aiConfig.genderFilter.timeoutMs,
      );
    } catch (error) {
      if (isAiContentBlockedError(error)) {
        console.warn(
          `[Opener] safety filter blocked bio personalization for ${profile.name || "Unknown"}, falling back to base opener`,
        );

        return baseOpener;
      }

      throw error;
    }
    const cleaned = result.trim();

    if (!cleaned || cleaned.length < 10) {
      return baseOpener;
    }

    if (this.containsBioFragment(cleaned, baseOpener, profile.bio)) {
      console.log(`[Opener] bio fragment detected, using base for ${profile.name || "Unknown"}`);

      return baseOpener;
    }

    console.log(`[Opener] personalized for ${profile.name || "Unknown"}`);

    return cleaned;
  }

  private async classifyTextOnly(
    profile: ProfileInfo,
    genderFilter: GenderFilterConfig,
  ): Promise<ClassifierResult> {
    const prompt = genderFilter.textOnlyPrompt
      .replace("{name}", profile.name || "Unknown")
      .replace("{age}", profile.age || "Unknown")
      .replace("{bio}", profile.bio || "No bio");

    const result = await this.query(
      "text-only classification",
      prompt,
      [],
      30,
      genderFilter.temperature,
      genderFilter.timeoutMs,
    );
    const cleaned = result.trim();
    const upper = cleaned.toUpperCase();
    const isSkip = upper.startsWith("SKIP")
      || upper.startsWith("DECISION:SKIP")
      || /^SKIP\b/i.test(cleaned);

    console.log(`[AI] ── ${isSkip ? "SKIP" : "LIKE"} (text-only: ${cleaned})`);

    return isSkip
      ? { approved: false, rejectedBy: "text" }
      : { approved: true };
  }

  private formatBeautyPrompt(
    profile: ProfileInfo,
    beautyFilter: BeautyFilterConfig,
  ): string {
    return beautyFilter.scoringPrompt
      .replace("{name}", profile.name || "Unknown")
      .replace("{age}", profile.age || "Unknown")
      .replace("{bio}", profile.bio || "No bio")
      .replace("{photoCount}", String(profile.photos.length))
      .replace(
        "{preferredTraits}",
        beautyFilter.preferredTraits?.trim()
          || "clear face photos, natural smile, well-groomed style, proportional build",
      )
      .replace(
        "{dealbreakers}",
        beautyFilter.dealbreakers?.trim()
          || "only blurry or hidden-face photos, meme-only profiles",
      )
      .replaceAll("{minScore}", String(beautyFilter.minScore));
  }

  private async classifySinglePassWithFallback(
    profile: ProfileInfo,
    genderFilter: GenderFilterConfig,
    beautyFilter: BeautyFilterConfig,
  ): Promise<ClassifierResult> {
    const sections: string[] = [
      "Evaluate ALL profile photos and return ONE single structured line combining all active checks.",
    ];

    if (genderFilter.enabled && genderFilter.checkGender) {
      sections.push("", "1) GENDER CHECK:", genderFilter.genderPrompt);
    }
    if (genderFilter.enabled && genderFilter.checkBodyType) {
      sections.push("", "2) BODY TYPE CHECK:", genderFilter.bodyTypePrompt);
    }
    if (beautyFilter.enabled) {
      sections.push("", "3) VISUAL ATTRACTIVENESS SCORE:", this.formatBeautyPrompt(profile, beautyFilter));
    }

    sections.push(
      "",
      "FINAL OUTPUT FORMAT (strict, ONE line only, pipe-separated):",
      "GENDER:<FEMALE|MALE|TRANS>|BODY:<PASS|FAIL>|SCORE:<1-10>|REASON:<max 6 lowercase words>|HOOK:<short visual detail from photo or none>",
    );

    const raw = await this.query(
      "single-pass profile vision",
      sections.join("\n"),
      profile.photos,
      120,
      beautyFilter.temperature,
      Math.max(genderFilter.timeoutMs, beautyFilter.timeoutMs),
    );
    const parsed = parseSinglePassVisionResponse(raw, genderFilter.rejectLabels);

    if (genderFilter.enabled && genderFilter.checkGender) {
      const gender = parsed.gender ?? (await this.checkGender(profile.photos, genderFilter));
      if (parsed.gender) {
        console.log(`[Filter]    gender AI (single-pass): ${gender.label}`);
      }
      if (gender.rejected) {
        console.log(`[Filter] ── SKIP (${gender.label} detected in photos)`);
        return { approved: false, rejectedBy: "gender" };
      }
    }

    if (genderFilter.enabled && genderFilter.checkBodyType) {
      const body = parsed.body ?? (await this.checkBodyType(profile, genderFilter));
      if (parsed.body) {
        console.log(`[Filter]    body AI (single-pass): ${body}`);
      }
      if (body === "fail") {
        console.log("[Filter] ── SKIP (body type rejected)");
        return { approved: false, rejectedBy: "body" };
      }
    }

    if (!beautyFilter.enabled) {
      console.log("[AI] ── LIKE (beauty filter disabled)");
      return { approved: true, visualHook: parsed.visualHook ?? undefined };
    }

    if (parsed.score !== null) {
      const reasonLabel = parsed.reason ?? "no reason";
      const approved = parsed.score >= beautyFilter.minScore;

      console.log(
        `[AI] ── ${approved ? "LIKE" : "SKIP"} ${parsed.score}/10 (${reasonLabel}) [min: ${beautyFilter.minScore}]`,
      );

      return approved
        ? {
          approved: true,
          score: parsed.score,
          reason: reasonLabel,
          visualHook: parsed.visualHook ?? undefined,
        }
        : {
          approved: false,
          rejectedBy: "score",
          score: parsed.score,
          reason: reasonLabel,
        };
    }

    return this.scoreAttractiveness(profile, beautyFilter);
  }

  private async scoreAttractiveness(
    profile: ProfileInfo,
    beautyFilter: BeautyFilterConfig,
  ): Promise<ClassifierResult> {
    const promptBase = this.formatBeautyPrompt(profile, beautyFilter);

    let lastResponse = "";

    for (let attempt = 0; attempt < CONSULTATION_ATTEMPTS; attempt++) {
      const prompt = attempt === 0
        ? promptBase
        : `${promptBase}${SCORE_FORMAT_REMINDER}`;

      const result = await this.query(
        "attractiveness scoring",
        prompt,
        profile.photos,
        60,
        beautyFilter.temperature,
        beautyFilter.timeoutMs,
      );
      const cleaned = result.trim();
      lastResponse = cleaned;
      const { score, reason } = parseScoringResponse(cleaned);

      if (score !== null) {
        const scoreLabel = `${score}/10`;
        const reasonLabel = reason ?? "no reason";
        const approved = score >= beautyFilter.minScore;

        console.log(
          `[AI] ── ${approved ? "LIKE" : "SKIP"} ${scoreLabel} (${reasonLabel}) [min: ${beautyFilter.minScore}]`,
        );

        return approved
          ? { approved: true, score, reason: reasonLabel }
          : { approved: false, rejectedBy: "score", score, reason: reasonLabel };
      }

      if (attempt < CONSULTATION_ATTEMPTS - 1) {
        console.log(
          `[AI] attractiveness scoring unparseable (attempt ${attempt + 1}/${CONSULTATION_ATTEMPTS}): ${cleaned}`,
        );
        console.log("[AI] retrying attractiveness scoring with format reminder...");
        await sleep(RETRY_DELAY_MS);
      }
    }

    throw new AiConsultationError(
      "attractiveness scoring",
      `unparseable response: ${lastResponse}`,
    );
  }

  private containsBioFragment(result: string, baseOpener: string, bio: string): boolean {
    const added = result.replace(baseOpener, "").trim();

    if (!added) {
      return false;
    }

    const bioLower = bio.toLowerCase();
    const words = added.toLowerCase().split(/\s+/);

    for (let len = 4; len <= words.length; len++) {
      for (let i = 0; i <= words.length - len; i++) {
        const fragment = words.slice(i, i + len).join(" ");

        if (bioLower.includes(fragment)) {
          return true;
        }
      }
    }

    return false;
  }

  private async checkBodyType(
    profile: ProfileInfo,
    genderFilter: GenderFilterConfig,
  ): Promise<"pass" | "fail"> {
    const prompt = [
      genderFilter.bodyTypePrompt,
      "",
      "Profile:",
      `Name: ${profile.name || "Unknown"}, Age: ${profile.age || "Unknown"}`,
      `Bio: ${profile.bio || "No bio"}`,
    ].join("\n");

    const result = await this.query(
      "body type check",
      prompt,
      profile.photos,
      5,
      genderFilter.temperature,
      genderFilter.timeoutMs,
    );
    const bodyType = parseBodyTypeResponse(result);

    console.log(`[Filter]    body AI: ${result.trim()} → ${bodyType}`);

    return bodyType;
  }

  private async checkGender(
    photos: string[],
    genderFilter: GenderFilterConfig,
  ): Promise<{ rejected: boolean; label: string }> {
    const result = await this.query(
      "gender check",
      genderFilter.genderPrompt,
      photos,
      10,
      genderFilter.temperature,
      genderFilter.timeoutMs,
    );
    const evaluated = evaluateGenderResponse(result, genderFilter.rejectLabels);

    console.log(`[Filter]    gender AI: ${result.trim()} → ${evaluated.label}`);

    return evaluated;
  }

  private async query(
    context: string,
    prompt: string,
    images: string[],
    numPredict: number,
    temperature: number,
    timeoutMs: number,
  ): Promise<string> {
    const photoBudgets = descendingPhotoBudgets(images.length);

    let lastError: unknown;

    for (let attempt = 0; attempt < photoBudgets.length; attempt++) {
      const photoCount = photoBudgets[attempt]!;
      const selectedImages = photoCount > 0
        ? selectVisionPhotos(images, photoCount)
        : [];

      try {
        return await this.queryOnce(
          context,
          prompt,
          selectedImages,
          numPredict,
          temperature,
          timeoutMs,
        );
      } catch (error) {
        lastError = error;

        if (
          error instanceof AiConsultationError
          && NON_RETRYABLE_ERROR_RE.test(error.message)
        ) {
          throw error;
        }

        if (isAiContentBlockedError(error) && error.blockSource === "prompt") {
          throw error;
        }

        if (attempt < photoBudgets.length - 1) {
          const nextCount = photoBudgets[attempt + 1]!;

          console.log(
            `[AI] ${context} failed with ${photoCount} photo(s), retrying with ${nextCount}...`,
          );
          await sleep(RETRY_DELAY_MS);
        }
      }
    }

    if (lastError instanceof AiConsultationError) {
      throw lastError;
    }

    throw new AiConsultationError(context, lastError);
  }

  private async queryOnce(
    context: string,
    prompt: string,
    images: string[],
    numPredict: number,
    temperature: number,
    timeoutMs: number,
  ): Promise<string> {
    return this.client.generate({
      context,
      model: this.model,
      prompt,
      images,
      maxOutputTokens: numPredict,
      temperature,
      timeoutMs,
    });
  }
}

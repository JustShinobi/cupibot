import type { ConfigJsonFile } from "../../../shared/ipc.js";
import type {
  ContextEntryDraft,
  PersonaDraft,
  VisualFiltersDraft,
} from "../components/PreferencesTabs";
import { parseEnvNumber, promptToText, textToPromptArray } from "./format";

export function findConfigPath(files: ConfigJsonFile[], suffix: string): string {
  return files.find((item) => item.relativePath.endsWith(suffix))?.relativePath ?? "";
}

export function mergeSelfHandles(existing: unknown, instagramHandle: string): string[] {
  const cleanHandle = instagramHandle.replace(/^@+/, "").trim();
  const prevList = Array.isArray(existing)
    ? existing.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];

  if (!cleanHandle) {
    return prevList;
  }

  const seen = new Set<string>([cleanHandle.toLowerCase()]);
  const result = [cleanHandle];

  for (const item of prevList) {
    const lower = item.toLowerCase();

    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(item);
    }
  }

  return result;
}

export function hydrateDraftsFromRawMap(
  files: ConfigJsonFile[],
  rawMap: Record<string, string>,
  envLookup: Map<string, string>,
  allocateId: () => number,
  preferJsonBooleans = false,
): {
  filtersDraft: VisualFiltersDraft;
  excludedNames: string[];
  personaDraft: PersonaDraft;
  contextEntries: ContextEntryDraft[];
} {
  const parseRequired = (suffix: string): Record<string, unknown> => {
    const relPath = findConfigPath(files, suffix);

    if (!relPath || !rawMap[relPath]) {
      return {};
    }

    return JSON.parse(rawMap[relPath]) as Record<string, unknown>;
  };

  const beauty = parseRequired("beauty-filter.json");
  const gender = parseRequired("gender-filter.json");
  const excluded = parseRequired("excluded-names.json");
  const chat = parseRequired("chat.json");
  const openers = parseRequired("openers.json");
  const analysis = parseRequired("analysis.json");
  const personal = parseRequired("personal-context.json");

  const beautyEnabled = preferJsonBooleans
    ? Boolean(beauty.enabled ?? true)
    : (envLookup.get("BEAUTY_FILTER_ENABLED") ?? String(beauty.enabled ?? true)) !== "false";
  const genderEnabled = preferJsonBooleans
    ? Boolean(gender.enabled ?? true)
    : (envLookup.get("GENDER_FILTER_ENABLED") ?? String(gender.enabled ?? true)) !== "false";

  const filtersDraft: VisualFiltersDraft = {
    beautyEnabled,
    minScore: parseEnvNumber(envLookup.get("BEAUTY_MIN_SCORE"), 8),
    beautyTemp: parseEnvNumber(String(beauty.temperature ?? ""), 0.1),
    scoringPrompt: promptToText(beauty.scoringPrompt),
    genderEnabled,
    checkName: Boolean(gender.checkName ?? true),
    checkGender: Boolean(gender.checkGender ?? true),
    checkBodyType: Boolean(gender.checkBodyType ?? true),
    checkTextOnly: Boolean(gender.checkTextOnly ?? true),
    rejectLabels: Array.isArray(gender.rejectLabels)
      ? gender.rejectLabels.map(String)
      : ["MALE", "TRANS"],
    genderPrompt: promptToText(gender.genderPrompt),
    bodyTypePrompt: promptToText(gender.bodyTypePrompt),
    textOnlyPrompt: promptToText(gender.textOnlyPrompt),
  };

  const excludedNames = Array.isArray(excluded.names) ? excluded.names.map(String) : [];

  const personaDraft: PersonaDraft = {
    personaName: String(chat.personaName ?? ""),
    instagramHandle: String(chat.instagramHandle ?? ""),
    temperature: parseEnvNumber(String(chat.temperature ?? ""), 0.88),
    maxHistoryMessages: parseEnvNumber(String(chat.maxHistoryMessages ?? ""), 50),
    bannedPhrases: Array.isArray(chat.bannedPhrases) ? chat.bannedPhrases.map(String) : [],
    bannedEmojis: Array.isArray(chat.bannedEmojis) ? chat.bannedEmojis.map(String) : [],
    chatPrompt: promptToText(chat.systemPrompt),
    openers: Array.isArray(openers.messages) ? openers.messages.map(String) : [],
    openerPrompt: promptToText(openers.personalizePrompt),
    analysisPrompt: promptToText(analysis.systemPrompt),
  };

  const rawEntries = Array.isArray(personal.entries) ? personal.entries : [];
  const contextEntries: ContextEntryDraft[] = rawEntries.map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;

    return {
      id: allocateId(),
      question: String(rec.question ?? ""),
      answer: String(rec.answer ?? ""),
    };
  });

  return { filtersDraft, excludedNames, personaDraft, contextEntries };
}

export function projectVisualDraftsToRawMap(
  files: ConfigJsonFile[],
  rawMap: Record<string, string>,
  filtersDraft: VisualFiltersDraft,
  excludedNames: string[],
  personaDraft: PersonaDraft,
  contextEntries: ContextEntryDraft[],
): Record<string, string> {
  const nextRaw = { ...rawMap };

  const applyPatch = (
    suffix: string,
    mutator: (base: Record<string, unknown>) => Record<string, unknown>,
  ) => {
    const relPath = findConfigPath(files, suffix);

    if (!relPath || !(relPath in nextRaw)) {
      return;
    }

    const base = JSON.parse(nextRaw[relPath]) as Record<string, unknown>;
    nextRaw[relPath] = `${JSON.stringify(mutator(base), null, 2)}\n`;
  };

  applyPatch("beauty-filter.json", (base) => ({
    ...base,
    enabled: filtersDraft.beautyEnabled,
    temperature: filtersDraft.beautyTemp,
    scoringPrompt: textToPromptArray(filtersDraft.scoringPrompt),
  }));

  applyPatch("gender-filter.json", (base) => ({
    ...base,
    enabled: filtersDraft.genderEnabled,
    checkName: filtersDraft.checkName,
    checkGender: filtersDraft.checkGender,
    checkBodyType: filtersDraft.checkBodyType,
    checkTextOnly: filtersDraft.checkTextOnly,
    rejectLabels: filtersDraft.rejectLabels,
    genderPrompt: textToPromptArray(filtersDraft.genderPrompt),
    bodyTypePrompt: textToPromptArray(filtersDraft.bodyTypePrompt),
    textOnlyPrompt: textToPromptArray(filtersDraft.textOnlyPrompt),
  }));

  applyPatch("excluded-names.json", () => ({
    names: excludedNames,
  }));

  applyPatch("chat.json", (base) => ({
    ...base,
    personaName: personaDraft.personaName,
    instagramHandle: personaDraft.instagramHandle,
    selfHandles: mergeSelfHandles(base.selfHandles, personaDraft.instagramHandle),
    temperature: personaDraft.temperature,
    maxHistoryMessages: personaDraft.maxHistoryMessages,
    bannedPhrases: personaDraft.bannedPhrases,
    bannedEmojis: personaDraft.bannedEmojis,
    systemPrompt: textToPromptArray(personaDraft.chatPrompt),
  }));

  applyPatch("openers.json", (base) => ({
    ...base,
    messages: personaDraft.openers.map((m) => m.trim()).filter(Boolean),
    personalizePrompt: textToPromptArray(personaDraft.openerPrompt),
  }));

  applyPatch("analysis.json", (base) => ({
    ...base,
    systemPrompt: textToPromptArray(personaDraft.analysisPrompt),
  }));

  applyPatch("personal-context.json", () => ({
    entries: contextEntries
      .filter((e) => e.question.trim() || e.answer.trim())
      .map((e) => ({ question: e.question.trim(), answer: e.answer.trim() })),
  }));

  return nextRaw;
}

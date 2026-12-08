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

function fileBasename(relativePath: string): string {
  const idx = relativePath.lastIndexOf("/");
  return idx >= 0 ? relativePath.slice(idx + 1) : relativePath;
}

export function resolveSelectedRawPath(
  previousPath: string,
  files: ConfigJsonFile[],
  loadedRaw: Record<string, string>,
): string {
  if (previousPath && previousPath in loadedRaw) {
    return previousPath;
  }

  if (previousPath) {
    const base = fileBasename(previousPath);
    const byBasename = files.find(
      (f) => fileBasename(f.relativePath) === base && f.relativePath in loadedRaw,
    );
    if (byBasename) {
      return byBasename.relativePath;
    }
  }

  return files[0]?.relativePath ?? "";
}

export function reconcileConfigsOnLanguageSwitch(
  prevConfigs: ConfigJsonFile[],
  nextFiles: ConfigJsonFile[],
  rawMap: Record<string, string>,
  dirty: boolean,
): { action: "reload" } | { action: "update-configs"; configs: ConfigJsonFile[] } {
  if (prevConfigs.length === 0) {
    return { action: "reload" };
  }

  const allPresentInRaw = nextFiles.every((f) => f.relativePath in rawMap);
  if (!dirty && !allPresentInRaw) {
    return { action: "reload" };
  }

  if (dirty && !allPresentInRaw) {
    // Keep editing paths aligned with rawMap until Save completes, updating only translated labels
    const relabeled = prevConfigs.map((item) => {
      const base = fileBasename(item.relativePath);
      const match = nextFiles.find((f) => fileBasename(f.relativePath) === base);
      return match ? { ...item, label: match.label } : item;
    });
    return { action: "update-configs", configs: relabeled };
  }

  return { action: "update-configs", configs: nextFiles };
}

export function syncInstagramAskPattern(existingPattern: unknown, instagramHandle: string): string {
  const base = typeof existingPattern === "string" && existingPattern.trim()
    ? existingPattern.trim()
    : "insta|instagram|whats|wpp|zap";
  const cleanHandle = instagramHandle.replace(/^@+/, "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const stripped = base
    .replace(/\|?@(?:tu_usuario|seu_usuario|your_handle)\b/gi, "")
    .replace(/\|{2,}/g, "|")
    .replace(/^\||\|$/g, "");
  if (!cleanHandle) {
    return stripped || "insta|instagram";
  }

  const handleToken = `@${cleanHandle}`;
  if (stripped.toLowerCase().includes(handleToken.toLowerCase())) {
    return stripped;
  }

  return stripped ? `${stripped}|${handleToken}` : handleToken;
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
    preferredTraits: String(beauty.preferredTraits ?? ""),
    dealbreakers: String(beauty.dealbreakers ?? ""),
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
    preferredTraits: filtersDraft.preferredTraits.trim(),
    dealbreakers: filtersDraft.dealbreakers.trim(),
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
    instagramAskPattern: syncInstagramAskPattern(base.instagramAskPattern, personaDraft.instagramHandle),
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

import { describe, expect, it } from "vitest";
import {
  hydrateDraftsFromRawMap,
  mergeSelfHandles,
  projectVisualDraftsToRawMap,
  reconcileConfigsOnLanguageSwitch,
  resolveSelectedRawPath,
  syncInstagramAskPattern,
} from "../desktop/renderer/src/utils/preferences-sync.js";
import { parseEnvNumber } from "../desktop/renderer/src/utils/format.js";

describe("Preferences Visual <-> JSON synchronization", () => {
  const files = [
    { relativePath: "config/ai/beauty-filter.json", label: "Beauty" },
    { relativePath: "config/ai/gender-filter.json", label: "Gender" },
    { relativePath: "config/ai/excluded-names.json", label: "Excluded" },
    { relativePath: "config/ai/espanol/chat.json", label: "Chat" },
    { relativePath: "config/ai/espanol/openers.json", label: "Openers" },
    { relativePath: "config/ai/espanol/personal-context.json", label: "Context" },
    { relativePath: "config/ai/espanol/analysis.json", label: "Analysis" },
  ];

  it("round-trips visual edits <-> JSON while preserving unexposed keys and extra selfHandles", () => {
    const initialRaw: Record<string, string> = {
      "config/ai/beauty-filter.json": JSON.stringify({
        enabled: true,
        temperature: 0.1,
        timeoutMs: 90000,
        scoringPrompt: ["line 1", "line 2"],
      }),
      "config/ai/gender-filter.json": JSON.stringify({
        enabled: true,
        checkName: true,
        checkGender: true,
        checkBodyType: true,
        checkTextOnly: true,
        rejectLabels: ["MALE", "TRANS"],
        timeoutMs: 90000,
        genderPrompt: ["g1"],
        bodyTypePrompt: ["b1"],
        textOnlyPrompt: ["t1"],
      }),
      "config/ai/excluded-names.json": JSON.stringify({ names: ["carlos"] }),
      "config/ai/espanol/chat.json": JSON.stringify({
        personaName: "Alex",
        instagramHandle: "@alex_main",
        selfHandles: ["alex_main", "alex_backup"],
        phaseHints: { rapport4: "hint4", instagram6: "hint6" },
        instagramAskPattern: "insta",
        systemConversations: ["bumble"],
        systemMessagePatterns: ["welcome"],
        temperature: 0.88,
        maxHistoryMessages: 50,
        bannedPhrases: ["que genial"],
        bannedEmojis: ["😊"],
        systemPrompt: ["hola", "{history}"],
      }),
      "config/ai/espanol/openers.json": JSON.stringify({
        messages: ["hola"],
        personalizePrompt: ["personalize"],
      }),
      "config/ai/espanol/personal-context.json": JSON.stringify({
        entries: [{ question: "Ciudad?", answer: "Medellín" }],
      }),
      "config/ai/espanol/analysis.json": JSON.stringify({
        temperature: 0.45,
        timeoutMs: 180000,
        maxConversationSamples: 12,
        systemPrompt: ["analiza"],
      }),
    };

    let seq = 1;
    const envLookup = new Map<string, string>([["BEAUTY_MIN_SCORE", ""]]);
    const hydrated = hydrateDraftsFromRawMap(files, initialRaw, envLookup, () => seq++);

    // Empty "" in .env falls back to 8 instead of 0
    expect(hydrated.filtersDraft.minScore).toBe(8);
    expect(parseEnvNumber("", 100)).toBe(100);
    expect(parseEnvNumber("0", 100)).toBe(0);

    // Edit visual drafts and project back to JSON
    hydrated.personaDraft.personaName = "Mateo";
    hydrated.personaDraft.instagramHandle = "@mateo_ig";
    hydrated.filtersDraft.beautyEnabled = false;
    hydrated.excludedNames.push("pedro");

    const projected = projectVisualDraftsToRawMap(
      files,
      initialRaw,
      hydrated.filtersDraft,
      hydrated.excludedNames,
      hydrated.personaDraft,
      hydrated.contextEntries,
    );

    const parsedChat = JSON.parse(projected["config/ai/espanol/chat.json"]!) as Record<string, unknown>;
    expect(parsedChat.personaName).toBe("Mateo");
    expect(parsedChat.selfHandles).toEqual(["mateo_ig", "alex_main", "alex_backup"]);
    expect(parsedChat.phaseHints).toEqual({ rapport4: "hint4", instagram6: "hint6" });
    expect(parsedChat.systemConversations).toEqual(["bumble"]);

    // Edit raw JSON and re-hydrate visual drafts
    const editedBeauty = JSON.parse(projected["config/ai/beauty-filter.json"]!) as Record<string, unknown>;
    editedBeauty.enabled = true;
    editedBeauty.temperature = 0.35;
    projected["config/ai/beauty-filter.json"] = JSON.stringify(editedBeauty);

    const rehydrated = hydrateDraftsFromRawMap(files, projected, envLookup, () => seq++, true);
    expect(rehydrated.filtersDraft.beautyEnabled).toBe(true);
    expect(rehydrated.filtersDraft.beautyTemp).toBe(0.35);
    expect(rehydrated.personaDraft.personaName).toBe("Mateo");
    expect(rehydrated.excludedNames).toEqual(["carlos", "pedro"]);
    expect(mergeSelfHandles(["a", "B"], "@b")).toEqual(["b", "a"]);
    expect(syncInstagramAskPattern("insta|@tu_usuario", "@mateo_ig")).toBe("insta|@mateo_ig");
    expect(syncInstagramAskPattern("@seu_usuario|insta", "@mateo_ig")).toBe("insta|@mateo_ig");
    expect(syncInstagramAskPattern("@your_handle", "@mateo_ig")).toBe("@mateo_ig");
  });

  it("reconciles language folder switches under AI_LANGUAGE=auto without dropping dirty edits or blanking raw JSON", () => {
    const ptFiles = [
      { relativePath: "config/ai/beauty-filter.json", label: "Filtro de beleza" },
      { relativePath: "config/ai/portugues/chat.json", label: "Persona de chat" },
    ];
    const enFiles = [
      { relativePath: "config/ai/beauty-filter.json", label: "Beauty filter" },
      { relativePath: "config/ai/english/chat.json", label: "Chat persona" },
    ];
    const ptRawMap = {
      "config/ai/beauty-filter.json": "{}",
      "config/ai/portugues/chat.json": "{}",
    };

    // Clean state -> triggers full reload so rawMap and drafts hydrate from the new language folder
    expect(reconcileConfigsOnLanguageSwitch(ptFiles, enFiles, ptRawMap, false)).toEqual({
      action: "reload",
    });

    // Dirty state -> preserves pt relativePaths aligned with rawMap while updating translated labels
    expect(reconcileConfigsOnLanguageSwitch(ptFiles, enFiles, ptRawMap, true)).toEqual({
      action: "update-configs",
      configs: [
        { relativePath: "config/ai/beauty-filter.json", label: "Beauty filter" },
        { relativePath: "config/ai/portugues/chat.json", label: "Chat persona" },
      ],
    });

    // Raw JSON tab maps selectedRawPath by basename across language folders
    const enRawMap = {
      "config/ai/beauty-filter.json": "{}",
      "config/ai/english/chat.json": "{}",
    };
    expect(resolveSelectedRawPath("config/ai/portugues/chat.json", enFiles, enRawMap)).toBe(
      "config/ai/english/chat.json",
    );
  });
});

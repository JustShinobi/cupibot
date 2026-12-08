import { useCallback, useEffect, useRef, useState } from "react";
import type { ConfigJsonFile, EnvVariable } from "../../../shared/ipc.js";
import { Icons } from "../components/Icons";
import { PageShell } from "../components/PageShell";
import {
  FiltersTabView,
  PersonalContextTabView,
  PersonaTabView,
  type ContextEntryDraft,
  type PersonaDraft,
  type VisualFiltersDraft,
} from "../components/PreferencesTabs";
import { StickySaveBar } from "../components/StickySaveBar";
import { TagInput } from "../components/TagInput";
import { useI18n } from "../context/I18nContext";
import { promptToText, textToPromptArray } from "../utils/format";

type PrefTab = "filters" | "excludedNames" | "persona" | "personalContext";

function findConfigPath(files: ConfigJsonFile[], suffix: string): string {
  return files.find((item) => item.relativePath.endsWith(suffix))?.relativePath ?? "";
}

function upsertVar(list: EnvVariable[], key: string, value: string): EnvVariable[] {
  const idx = list.findIndex((item) => item.key === key);

  if (idx >= 0) {
    return list.map((item, i) => (i === idx ? { ...item, value } : item));
  }

  return [...list, { key, value }];
}

export function PreferencesPage() {
  const { language, t } = useI18n();
  const nextIdRef = useRef(1);
  const [tab, setTab] = useState<PrefTab>("filters");
  const [jsonMode, setJsonMode] = useState(false);
  const [configs, setConfigs] = useState<ConfigJsonFile[]>([]);
  const [rawMap, setRawMap] = useState<Record<string, string>>({});
  const [selectedRawPath, setSelectedRawPath] = useState("");
  const [envList, setEnvList] = useState<EnvVariable[]>([]);

  const [filtersDraft, setFiltersDraft] = useState<VisualFiltersDraft>({
    beautyEnabled: true,
    minScore: 8,
    beautyTemp: 0.1,
    scoringPrompt: "",
    genderEnabled: true,
    checkName: true,
    checkGender: true,
    checkBodyType: true,
    checkTextOnly: true,
    rejectLabels: ["MALE", "TRANS"],
    genderPrompt: "",
    bodyTypePrompt: "",
    textOnlyPrompt: "",
  });
  const [excludedNames, setExcludedNames] = useState<string[]>([]);
  const [personaDraft, setPersonaDraft] = useState<PersonaDraft>({
    personaName: "",
    instagramHandle: "",
    temperature: 0.88,
    maxHistoryMessages: 50,
    bannedPhrases: [],
    bannedEmojis: [],
    chatPrompt: "",
    openers: [],
    openerPrompt: "",
    analysisPrompt: "",
  });
  const [contextEntries, setContextEntries] = useState<ContextEntryDraft[]>([]);

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    const [files, env] = await Promise.all([
      window.cupibot.listJsonConfigs(),
      window.cupibot.readEnv(),
    ]);
    setConfigs(files);
    setEnvList(env);

    const loadedRaw: Record<string, string> = {};
    await Promise.all(
      files.map(async (file) => {
        loadedRaw[file.relativePath] = await window.cupibot.readJson(file.relativePath);
      }),
    );
    setRawMap(loadedRaw);
    setSelectedRawPath((prev) => (prev && loadedRaw[prev] ? prev : (files[0]?.relativePath ?? "")));

    const envLookup = new Map(env.map((v) => [v.key, v.value]));
    const parseSafe = (suffix: string): Record<string, unknown> => {
      const p = findConfigPath(files, suffix);
      try {
        return p && loadedRaw[p] ? (JSON.parse(loadedRaw[p]) as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    };

    const beauty = parseSafe("beauty-filter.json");
    const gender = parseSafe("gender-filter.json");
    const excluded = parseSafe("excluded-names.json");
    const chat = parseSafe("chat.json");
    const openers = parseSafe("openers.json");
    const analysis = parseSafe("analysis.json");
    const personal = parseSafe("personal-context.json");

    setFiltersDraft({
      beautyEnabled: (envLookup.get("BEAUTY_FILTER_ENABLED") ?? String(beauty.enabled ?? true)) !== "false",
      minScore: Number(envLookup.get("BEAUTY_MIN_SCORE") ?? 8),
      beautyTemp: Number(beauty.temperature ?? 0.1),
      scoringPrompt: promptToText(beauty.scoringPrompt),
      genderEnabled: (envLookup.get("GENDER_FILTER_ENABLED") ?? String(gender.enabled ?? true)) !== "false",
      checkName: Boolean(gender.checkName ?? true),
      checkGender: Boolean(gender.checkGender ?? true),
      checkBodyType: Boolean(gender.checkBodyType ?? true),
      checkTextOnly: Boolean(gender.checkTextOnly ?? true),
      rejectLabels: Array.isArray(gender.rejectLabels) ? gender.rejectLabels.map(String) : ["MALE", "TRANS"],
      genderPrompt: promptToText(gender.genderPrompt),
      bodyTypePrompt: promptToText(gender.bodyTypePrompt),
      textOnlyPrompt: promptToText(gender.textOnlyPrompt),
    });

    setExcludedNames(Array.isArray(excluded.names) ? excluded.names.map(String) : []);

    setPersonaDraft({
      personaName: String(chat.personaName ?? ""),
      instagramHandle: String(chat.instagramHandle ?? ""),
      temperature: Number(chat.temperature ?? 0.88),
      maxHistoryMessages: Number(chat.maxHistoryMessages ?? 50),
      bannedPhrases: Array.isArray(chat.bannedPhrases) ? chat.bannedPhrases.map(String) : [],
      bannedEmojis: Array.isArray(chat.bannedEmojis) ? chat.bannedEmojis.map(String) : [],
      chatPrompt: promptToText(chat.systemPrompt),
      openers: Array.isArray(openers.messages) ? openers.messages.map(String) : [],
      openerPrompt: promptToText(openers.personalizePrompt),
      analysisPrompt: promptToText(analysis.systemPrompt),
    });

    const rawEntries = Array.isArray(personal.entries) ? personal.entries : [];
    setContextEntries(
      rawEntries.map((item) => {
        const rec = (item ?? {}) as Record<string, unknown>;
        return {
          id: nextIdRef.current++,
          question: String(rec.question ?? ""),
          answer: String(rec.answer ?? ""),
        };
      }),
    );

    setDirty(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, language]);

  const markDirty = () => {
    setDirty(true);
    setStatusMessage("");
  };

  const saveAll = async () => {
    setSaving(true);
    setErrors([]);

    try {
      if (jsonMode) {
        for (const [relPath, content] of Object.entries(rawMap)) {
          JSON.parse(content);
          await window.cupibot.writeJson(relPath, content);
        }
      } else {
        const mergeWrite = async (suffix: string, mutator: (base: Record<string, unknown>) => Record<string, unknown>) => {
          const relPath = findConfigPath(configs, suffix);
          if (!relPath) return;
          const base = rawMap[relPath] ? (JSON.parse(rawMap[relPath]) as Record<string, unknown>) : {};
          const nextObj = mutator(base);
          await window.cupibot.writeJson(relPath, JSON.stringify(nextObj, null, 2));
        };

        await mergeWrite("beauty-filter.json", (base) => ({
          ...base,
          enabled: filtersDraft.beautyEnabled,
          temperature: filtersDraft.beautyTemp,
          scoringPrompt: textToPromptArray(filtersDraft.scoringPrompt),
        }));

        await mergeWrite("gender-filter.json", (base) => ({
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

        await mergeWrite("excluded-names.json", () => ({
          names: excludedNames,
        }));

        const cleanHandle = personaDraft.instagramHandle.replace(/^@+/, "").trim();
        await mergeWrite("chat.json", (base) => ({
          ...base,
          personaName: personaDraft.personaName,
          instagramHandle: personaDraft.instagramHandle,
          selfHandles: cleanHandle ? [cleanHandle] : base.selfHandles,
          temperature: personaDraft.temperature,
          maxHistoryMessages: personaDraft.maxHistoryMessages,
          bannedPhrases: personaDraft.bannedPhrases,
          bannedEmojis: personaDraft.bannedEmojis,
          systemPrompt: textToPromptArray(personaDraft.chatPrompt),
        }));

        await mergeWrite("openers.json", (base) => ({
          ...base,
          messages: personaDraft.openers.map((m) => m.trim()).filter(Boolean),
          personalizePrompt: textToPromptArray(personaDraft.openerPrompt),
        }));

        await mergeWrite("analysis.json", (base) => ({
          ...base,
          systemPrompt: textToPromptArray(personaDraft.analysisPrompt),
        }));

        await mergeWrite("personal-context.json", () => ({
          entries: contextEntries
            .filter((e) => e.question.trim() || e.answer.trim())
            .map((e) => ({ question: e.question.trim(), answer: e.answer.trim() })),
        }));

        let nextEnv = upsertVar(envList, "BEAUTY_FILTER_ENABLED", String(filtersDraft.beautyEnabled));
        nextEnv = upsertVar(nextEnv, "GENDER_FILTER_ENABLED", String(filtersDraft.genderEnabled));
        nextEnv = upsertVar(nextEnv, "BEAUTY_MIN_SCORE", String(filtersDraft.minScore));
        await window.cupibot.writeEnv(nextEnv);
      }

      const validation = await window.cupibot.validateConfig();
      await loadAll();
      setErrors(validation.errors);
      setHasError(!validation.ok);
      setStatusMessage(validation.ok ? t.common.savedOk : t.common.savedWithErrors);
    } catch (error) {
      setHasError(true);
      setStatusMessage(
        error instanceof SyntaxError ? t.common.jsonInvalid : (error instanceof Error ? error.message : String(error)),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell
      title={t.preferences.title}
      subtitle={t.preferences.subtitle}
      actions={
        <button
          type="button"
          className="secondary compact-btn"
          onClick={() => setJsonMode((prev) => !prev)}
        >
          <Icons.Code size={14} />
          {jsonMode ? t.common.visualEditor : t.common.jsonEditor}
        </button>
      }
    >
      {errors.length > 0 && (
        <div className="callout callout--error" role="alert" style={{ marginBottom: 16 }}>
          <Icons.Alert size={15} />
          <div>
            {errors.map((err) => <div key={err}>{err}</div>)}
          </div>
        </div>
      )}

      {jsonMode ? (
        <div className="stack-gap">
          <div className="tabs-bar" role="tablist">
            {configs.map((cfg) => (
              <button
                key={cfg.relativePath}
                type="button"
                role="tab"
                aria-selected={selectedRawPath === cfg.relativePath}
                className={`tab-btn ${selectedRawPath === cfg.relativePath ? "active" : ""}`}
                onClick={() => setSelectedRawPath(cfg.relativePath)}
              >
                {cfg.label}
              </button>
            ))}
          </div>
          <div className="panel">
            <label htmlFor="raw-json-editor" className="mono-label">{selectedRawPath}</label>
            <textarea
              id="raw-json-editor"
              className="code-textarea"
              rows={20}
              spellCheck={false}
              value={rawMap[selectedRawPath] ?? ""}
              onChange={(e) => {
                setRawMap((prev) => ({ ...prev, [selectedRawPath]: e.target.value }));
                markDirty();
              }}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="tabs-bar" role="tablist">
            {(
              [
                { id: "filters", label: t.preferences.tabs.filters },
                { id: "excludedNames", label: `${t.preferences.tabs.excludedNames} (${excludedNames.length})` },
                { id: "persona", label: t.preferences.tabs.persona },
                { id: "personalContext", label: `${t.preferences.tabs.personalContext} (${contextEntries.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`tab-btn ${tab === item.id ? "active" : ""}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === "filters" && (
            <FiltersTabView
              value={filtersDraft}
              onChange={(patch) => {
                setFiltersDraft((prev) => ({ ...prev, ...patch }));
                markDirty();
              }}
            />
          )}

          {tab === "excludedNames" && (
            <div className="panel">
              <TagInput
                label={t.preferences.excluded.title}
                hint={t.preferences.excluded.hint}
                items={excludedNames}
                placeholder={t.preferences.excluded.placeholder}
                searchPlaceholder={t.preferences.excluded.searchPlaceholder}
                addLabel={t.common.add}
                removeAriaPrefix={t.preferences.excluded.removeAria}
                emptyLabel={t.preferences.excluded.empty}
                searchable
                normalizeItem={(raw) => raw.trim().toLowerCase()}
                onChange={(next) => {
                  setExcludedNames(next);
                  markDirty();
                }}
              />
            </div>
          )}

          {tab === "persona" && (
            <PersonaTabView
              value={personaDraft}
              onChange={(patch) => {
                setPersonaDraft((prev) => ({ ...prev, ...patch }));
                markDirty();
              }}
            />
          )}

          {tab === "personalContext" && (
            <PersonalContextTabView
              entries={contextEntries}
              onAdd={() => {
                setContextEntries((prev) => [
                  ...prev,
                  { id: nextIdRef.current++, question: "", answer: "" },
                ]);
                markDirty();
              }}
              onUpdate={(id, field, val) => {
                setContextEntries((prev) =>
                  prev.map((item) => (item.id === id ? { ...item, [field]: val } : item)));
                markDirty();
              }}
              onRemove={(id) => {
                setContextEntries((prev) => prev.filter((item) => item.id !== id));
                markDirty();
              }}
            />
          )}
        </>
      )}

      <StickySaveBar
        dirty={dirty}
        saving={saving}
        dirtyLabel={t.common.unsavedChanges}
        saveLabel={t.common.save}
        savingLabel={t.common.saving}
        discardLabel={t.common.discard}
        statusMessage={statusMessage}
        hasError={hasError}
        onSave={() => { void saveAll(); }}
        onDiscard={() => { void loadAll(); }}
      />
    </PageShell>
  );
}

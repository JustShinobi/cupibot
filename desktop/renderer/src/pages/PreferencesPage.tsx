import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  canonicalAiLanguageFolder,
  normalizeAiLanguageFolder,
} from "../../../../src/domain/ai-language.js";
import type { ConfigJsonFile, EnvVariable } from "../../../shared/ipc.js";
import { AiPlaygroundPanel } from "../components/AiPlaygroundPanel";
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
import { UI_LANGUAGE_PERSISTED_EVENT, useI18n } from "../context/I18nContext";
import {
  findConfigPath,
  hydrateDraftsFromRawMap,
  projectVisualDraftsToRawMap,
  reconcileConfigsOnLanguageSwitch,
  resolveSelectedRawPath,
} from "../utils/preferences-sync";

type PrefTab = "filters" | "excludedNames" | "persona" | "personalContext" | "playground";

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
  const visualTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rawTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [tab, setTab] = useState<PrefTab>("filters");
  const [jsonMode, setJsonMode] = useState(false);
  const [configs, setConfigs] = useState<ConfigJsonFile[]>([]);
  const [rawMap, setRawMap] = useState<Record<string, string>>({});
  const [selectedRawPath, setSelectedRawPath] = useState("");
  const [envList, setEnvList] = useState<EnvVariable[]>([]);
  const [loadedOk, setLoadedOk] = useState(false);

  const [filtersDraft, setFiltersDraft] = useState<VisualFiltersDraft>({
    beautyEnabled: true,
    minScore: 8,
    beautyTemp: 0.1,
    preferredTraits: "",
    dealbreakers: "",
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
    try {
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
      setSelectedRawPath((prev) => resolveSelectedRawPath(prev, files, loadedRaw));

      const envLookup = new Map(env.map((v) => [v.key, v.value]));
      const hydrated = hydrateDraftsFromRawMap(
        files,
        loadedRaw,
        envLookup,
        () => nextIdRef.current++,
      );

      setFiltersDraft(hydrated.filtersDraft);
      setExcludedNames(hydrated.excludedNames);
      setPersonaDraft(hydrated.personaDraft);
      setContextEntries(hydrated.contextEntries);
      setLoadedOk(true);
      setDirty(false);
    } catch (error) {
      setLoadedOk(false);
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const rawMapRef = useRef(rawMap);
  const dirtyRef = useRef(dirty);
  rawMapRef.current = rawMap;
  dirtyRef.current = dirty;

  const syncConfigsForLanguage = useCallback(async () => {
    try {
      const files = await window.cupibot.listJsonConfigs();
      setConfigs((prev) => {
        const decision = reconcileConfigsOnLanguageSwitch(
          prev,
          files,
          rawMapRef.current,
          dirtyRef.current,
        );
        if (decision.action === "reload") {
          void loadAll();
          return prev;
        }
        return decision.configs;
      });
    } catch {
      // ignore background refresh error
    }
  }, [loadAll]);

  useEffect(() => {
    void syncConfigsForLanguage();
  }, [language, syncConfigsForLanguage]);

  useEffect(() => {
    const onPersisted = () => {
      void syncConfigsForLanguage();
    };
    window.addEventListener(UI_LANGUAGE_PERSISTED_EVENT, onPersisted);
    return () => window.removeEventListener(UI_LANGUAGE_PERSISTED_EVENT, onPersisted);
  }, [syncConfigsForLanguage]);

  const markDirty = () => {
    setDirty(true);
    setStatusMessage("");
  };

  const toggleEditorMode = () => {
    if (!jsonMode) {
      try {
        const projected = projectVisualDraftsToRawMap(
          configs,
          rawMap,
          filtersDraft,
          excludedNames,
          personaDraft,
          contextEntries,
        );
        setRawMap(projected);
        setJsonMode(true);
      } catch (error) {
        setHasError(true);
        setStatusMessage(error instanceof Error ? error.message : String(error));
      }
      return;
    }

    try {
      const envLookup = new Map(envList.map((v) => [v.key, v.value]));
      envLookup.set("BEAUTY_MIN_SCORE", String(filtersDraft.minScore));
      const hydrated = hydrateDraftsFromRawMap(
        configs,
        rawMap,
        envLookup,
        () => nextIdRef.current++,
        true,
      );
      setFiltersDraft(hydrated.filtersDraft);
      setExcludedNames(hydrated.excludedNames);
      setPersonaDraft(hydrated.personaDraft);
      setContextEntries(hydrated.contextEntries);
      setHasError(false);
      setStatusMessage("");
      setJsonMode(false);
    } catch {
      setHasError(true);
      setStatusMessage(t.common.jsonInvalid);
    }
  };

  const handleDiscard = () => {
    setErrors([]);
    setHasError(false);
    setStatusMessage("");
    void loadAll();
  };

  const loadDefaultTemplate = async () => {
    try {
      const files = await window.cupibot.listJsonConfigs();
      const exampleRaw: Record<string, string> = {};
      await Promise.all(
        files.map(async (file) => {
          exampleRaw[file.relativePath] = await window.cupibot.readExampleJson(file.relativePath);
        }),
      );
      const envLookup = new Map(envList.map((v) => [v.key, v.value]));
      const hydrated = hydrateDraftsFromRawMap(
        files,
        exampleRaw,
        envLookup,
        () => nextIdRef.current++,
        true,
      );
      setConfigs(files);
      setRawMap(exampleRaw);
      setSelectedRawPath((prev) => resolveSelectedRawPath(prev, files, exampleRaw));
      setFiltersDraft(hydrated.filtersDraft);
      setExcludedNames(hydrated.excludedNames);
      setPersonaDraft(hydrated.personaDraft);
      setContextEntries(hydrated.contextEntries);
      setErrors([]);
      setHasError(false);
      setDirty(true);
      setStatusMessage(t.preferences.defaultTemplateLoaded);
    } catch (error) {
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const syncPromptLanguageWithUi = async () => {
    try {
      const freshEnv = await window.cupibot.readEnv();
      const nextEnv = upsertVar(freshEnv, "AI_LANGUAGE", "auto");
      await window.cupibot.writeEnv(nextEnv);
      setErrors([]);
      setHasError(false);
      setStatusMessage("");
      await loadAll();
    } catch (error) {
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const saveAll = async () => {
    if (!loadedOk) {
      setHasError(true);
      setStatusMessage(t.errorBoundary.title);
      return;
    }

    setSaving(true);
    setErrors([]);

    try {
      const targetRaw = jsonMode
        ? rawMap
        : projectVisualDraftsToRawMap(
          configs,
          rawMap,
          filtersDraft,
          excludedNames,
          personaDraft,
          contextEntries,
        );

      for (const content of Object.values(targetRaw)) {
        JSON.parse(content);
      }

      for (const [relPath, content] of Object.entries(targetRaw)) {
        await window.cupibot.writeJson(relPath, content);
      }

      const beautyPath = findConfigPath(configs, "beauty-filter.json");
      const genderPath = findConfigPath(configs, "gender-filter.json");
      const beautyEnabled = beautyPath && targetRaw[beautyPath]
        ? Boolean((JSON.parse(targetRaw[beautyPath]) as Record<string, unknown>).enabled ?? filtersDraft.beautyEnabled)
        : filtersDraft.beautyEnabled;
      const genderEnabled = genderPath && targetRaw[genderPath]
        ? Boolean((JSON.parse(targetRaw[genderPath]) as Record<string, unknown>).enabled ?? filtersDraft.genderEnabled)
        : filtersDraft.genderEnabled;

      const freshEnv = await window.cupibot.readEnv();
      let nextEnv = upsertVar(freshEnv, "BEAUTY_FILTER_ENABLED", String(beautyEnabled));
      nextEnv = upsertVar(nextEnv, "GENDER_FILTER_ENABLED", String(genderEnabled));
      nextEnv = upsertVar(nextEnv, "BEAUTY_MIN_SCORE", String(filtersDraft.minScore));
      await window.cupibot.writeEnv(nextEnv);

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

  const visualTabs: ReadonlyArray<{ id: PrefTab; label: string }> = [
    { id: "filters", label: t.preferences.tabs.filters },
    { id: "excludedNames", label: `${t.preferences.tabs.excludedNames} (${excludedNames.length})` },
    { id: "persona", label: t.preferences.tabs.persona },
    { id: "personalContext", label: `${t.preferences.tabs.personalContext} (${contextEntries.length})` },
    { id: "playground", label: t.preferences.tabs.playground },
  ];

  const handleVisualTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = visualTabs[(index + delta + visualTabs.length) % visualTabs.length];
    if (next) {
      setTab(next.id);
      visualTabRefs.current[next.id]?.focus();
    }
  };

  const handleRawTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if ((event.key !== "ArrowRight" && event.key !== "ArrowLeft") || configs.length === 0) return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = configs[(index + delta + configs.length) % configs.length];
    if (next) {
      setSelectedRawPath(next.relativePath);
      rawTabRefs.current[next.relativePath]?.focus();
    }
  };

  const configuredAiFolder = normalizeAiLanguageFolder(
    envList.find((v) => v.key === "AI_LANGUAGE")?.value ?? "auto",
  );
  const expectedAiFolder = canonicalAiLanguageFolder(language);
  const hasLanguageMismatch =
    loadedOk
    && configuredAiFolder !== "auto"
    && configuredAiFolder !== expectedAiFolder;
  const pinnedLanguageLabel =
    configuredAiFolder === "portugues"
      ? t.settings.aiLanguageOptions.portugues
      : configuredAiFolder === "espanol"
        ? t.settings.aiLanguageOptions.espanol
        : configuredAiFolder === "english"
          ? t.settings.aiLanguageOptions.english
          : configuredAiFolder;

  return (
    <PageShell
      title={t.preferences.title}
      subtitle={t.preferences.subtitle}
      actions={
        <div className="actions-row">
          <button
            type="button"
            className="secondary compact-btn"
            onClick={() => { void loadDefaultTemplate(); }}
          >
            <Icons.Refresh size={14} />
            {t.preferences.loadDefaultTemplate}
          </button>
          <button
            type="button"
            className="secondary compact-btn"
            onClick={toggleEditorMode}
          >
            <Icons.Code size={14} />
            {jsonMode ? t.common.visualEditor : t.common.jsonEditor}
          </button>
        </div>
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

      {hasLanguageMismatch && (
        <div className="callout callout--warn" style={{ marginBottom: 16 }}>
          <Icons.Alert size={15} />
          <div className="actions-row" style={{ flex: 1, justifyContent: "space-between" }}>
            <span>{t.preferences.languageMismatchNotice(pinnedLanguageLabel)}</span>
            <button
              type="button"
              className="secondary compact-btn"
              onClick={() => { void syncPromptLanguageWithUi(); }}
            >
              {t.preferences.syncWithUiLanguage}
            </button>
          </div>
        </div>
      )}

      {jsonMode ? (
        <div className="stack-gap">
          <div className="tabs-bar" role="tablist" aria-label={t.common.jsonEditor}>
            {configs.map((cfg, idx) => (
              <button
                key={cfg.relativePath}
                ref={(el) => { rawTabRefs.current[cfg.relativePath] = el; }}
                id={`raw-tab-${idx}`}
                type="button"
                role="tab"
                tabIndex={selectedRawPath === cfg.relativePath ? 0 : -1}
                aria-selected={selectedRawPath === cfg.relativePath}
                aria-controls="raw-json-tabpanel"
                className={`tab-btn ${selectedRawPath === cfg.relativePath ? "active" : ""}`}
                onClick={() => setSelectedRawPath(cfg.relativePath)}
                onKeyDown={(e) => handleRawTabKey(e, idx)}
              >
                {cfg.label}
              </button>
            ))}
          </div>
          <div
            id="raw-json-tabpanel"
            role="tabpanel"
            aria-labelledby={
              configs.findIndex((c) => c.relativePath === selectedRawPath) >= 0
                ? `raw-tab-${configs.findIndex((c) => c.relativePath === selectedRawPath)}`
                : undefined
            }
            className="panel"
          >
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
          <div className="tabs-bar" role="tablist" aria-label={t.preferences.title}>
            {visualTabs.map((item, idx) => (
              <button
                key={item.id}
                ref={(el) => { visualTabRefs.current[item.id] = el; }}
                id={`pref-tab-${item.id}`}
                type="button"
                role="tab"
                tabIndex={tab === item.id ? 0 : -1}
                aria-selected={tab === item.id}
                aria-controls={`pref-panel-${item.id}`}
                className={`tab-btn ${tab === item.id ? "active" : ""}`}
                onClick={() => setTab(item.id)}
                onKeyDown={(e) => handleVisualTabKey(e, idx)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div
            id={`pref-panel-${tab}`}
            role="tabpanel"
            aria-labelledby={`pref-tab-${tab}`}
          >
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

            {tab === "playground" && <AiPlaygroundPanel />}
          </div>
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
        onDiscard={handleDiscard}
      />
    </PageShell>
  );
}

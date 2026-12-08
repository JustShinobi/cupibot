import { Icons } from "./Icons";
import { SwitchField } from "./SwitchField";
import { TagInput } from "./TagInput";
import { useI18n } from "../context/I18nContext";
import { hasTemplatePlaceholder } from "../utils/format";

export interface VisualFiltersDraft {
  beautyEnabled: boolean;
  minScore: number;
  beautyTemp: number;
  preferredTraits: string;
  dealbreakers: string;
  scoringPrompt: string;
  genderEnabled: boolean;
  checkName: boolean;
  checkGender: boolean;
  checkBodyType: boolean;
  checkTextOnly: boolean;
  rejectLabels: string[];
  genderPrompt: string;
  bodyTypePrompt: string;
  textOnlyPrompt: string;
}

export interface PersonaDraft {
  personaName: string;
  instagramHandle: string;
  temperature: number;
  maxHistoryMessages: number;
  bannedPhrases: string[];
  bannedEmojis: string[];
  chatPrompt: string;
  openers: string[];
  openerPrompt: string;
  analysisPrompt: string;
}

export interface ContextEntryDraft {
  id: number;
  question: string;
  answer: string;
}

const PROMPT_VARS = [
  "{personaName}",
  "{knownContext}",
  "{history}",
  "{instagramHandle}",
  "{preferredTraits}",
  "{dealbreakers}",
  "{opener}",
  "{name}",
  "{age}",
  "{bio}",
] as const;

export function FiltersTabView({
  value,
  onChange,
}: {
  value: VisualFiltersDraft;
  onChange: (patch: Partial<VisualFiltersDraft>) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="stack-gap">
      <div className="panel">
        <h2>{t.preferences.filters.sectionTitle}</h2>
        <SwitchField
          label={t.preferences.filters.beautyEnabled}
          description={t.preferences.filters.beautyEnabledDesc}
          checked={value.beautyEnabled}
          onChange={(beautyEnabled) => onChange({ beautyEnabled })}
        />

        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="field">
            <div className="slider-header">
              <label htmlFor="pref-min-score">{t.preferences.filters.minScoreLabel}</label>
              <span className="mono-badge">{value.minScore}/10</span>
            </div>
            <input
              id="pref-min-score"
              type="range"
              min={1}
              max={10}
              step={1}
              value={value.minScore}
              onChange={(e) => onChange({ minScore: Number(e.target.value) })}
            />
            <p className="field-hint">{t.preferences.filters.minScoreHint}</p>
          </div>

          <div className="field">
            <div className="slider-header">
              <label htmlFor="pref-beauty-temp">{t.preferences.filters.temperatureLabel}</label>
              <span className="mono-badge">{value.beautyTemp.toFixed(2)}</span>
            </div>
            <input
              id="pref-beauty-temp"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={value.beautyTemp}
              onChange={(e) => onChange({ beautyTemp: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="field">
            <label htmlFor="pref-traits">{t.preferences.filters.preferredTraitsLabel}</label>
            <input
              id="pref-traits"
              type="text"
              value={value.preferredTraits}
              onChange={(e) => onChange({ preferredTraits: e.target.value })}
            />
            <p className="field-hint">{t.preferences.filters.preferredTraitsHint}</p>
          </div>
          <div className="field">
            <label htmlFor="pref-dealbreakers">{t.preferences.filters.dealbreakersLabel}</label>
            <input
              id="pref-dealbreakers"
              type="text"
              value={value.dealbreakers}
              onChange={(e) => onChange({ dealbreakers: e.target.value })}
            />
            <p className="field-hint">{t.preferences.filters.dealbreakersHint}</p>
          </div>
        </div>

        <hr className="divider" />

        <SwitchField
          label={t.preferences.filters.genderEnabled}
          description={t.preferences.filters.genderEnabledDesc}
          checked={value.genderEnabled}
          onChange={(genderEnabled) => onChange({ genderEnabled })}
        />

        <div className="grid-2" style={{ marginTop: 8 }}>
          <SwitchField
            label={t.preferences.filters.checkName}
            checked={value.checkName}
            onChange={(checkName) => onChange({ checkName })}
          />
          <SwitchField
            label={t.preferences.filters.checkGender}
            checked={value.checkGender}
            onChange={(checkGender) => onChange({ checkGender })}
          />
          <SwitchField
            label={t.preferences.filters.checkBody}
            checked={value.checkBodyType}
            onChange={(checkBodyType) => onChange({ checkBodyType })}
          />
          <SwitchField
            label={t.preferences.filters.checkTextOnly}
            checked={value.checkTextOnly}
            onChange={(checkTextOnly) => onChange({ checkTextOnly })}
          />
        </div>

        <div style={{ marginTop: 12 }}>
          <TagInput
            label={t.preferences.filters.rejectLabels}
            hint={t.preferences.filters.rejectLabelsHint}
            items={value.rejectLabels}
            placeholder="MALE, TRANS"
            addLabel={t.common.add}
            removeAriaPrefix={t.common.delete}
            emptyLabel="-"
            normalizeItem={(raw) => raw.trim().toUpperCase()}
            onChange={(rejectLabels) => onChange({ rejectLabels })}
          />
        </div>
      </div>

      <div className="panel">
        <div className="field">
          <label htmlFor="prompt-beauty">{t.preferences.filters.beautyPromptLabel}</label>
          <textarea
            id="prompt-beauty"
            className="prose-textarea"
            rows={12}
            value={value.scoringPrompt}
            onChange={(e) => onChange({ scoringPrompt: e.target.value })}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="prompt-gender">{t.preferences.filters.genderPromptLabel}</label>
            <textarea
              id="prompt-gender"
              className="prose-textarea"
              rows={9}
              value={value.genderPrompt}
              onChange={(e) => onChange({ genderPrompt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="prompt-body">{t.preferences.filters.bodyPromptLabel}</label>
            <textarea
              id="prompt-body"
              className="prose-textarea"
              rows={9}
              value={value.bodyTypePrompt}
              onChange={(e) => onChange({ bodyTypePrompt: e.target.value })}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="prompt-textonly">{t.preferences.filters.textOnlyPromptLabel}</label>
          <textarea
            id="prompt-textonly"
            className="prose-textarea"
            rows={6}
            value={value.textOnlyPrompt}
            onChange={(e) => onChange({ textOnlyPrompt: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}

export function PersonaTabView({
  value,
  onChange,
}: {
  value: PersonaDraft;
  onChange: (patch: Partial<PersonaDraft>) => void;
}) {
  const { t } = useI18n();

  const updateOpener = (index: number, next: string) => {
    onChange({
      openers: value.openers.map((item, i) => (i === index ? next : item)),
    });
  };

  const removeOpener = (index: number) => {
    onChange({ openers: value.openers.filter((_, i) => i !== index) });
  };

  const addOpener = () => {
    onChange({ openers: [...value.openers, ""] });
  };

  return (
    <div className="stack-gap">
      <div className="panel">
        <h2>{t.preferences.persona.identityTitle}</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="persona-name">{t.preferences.persona.personaNameLabel}</label>
            <input
              id="persona-name"
              type="text"
              value={value.personaName}
              onChange={(e) => onChange({ personaName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="persona-ig">{t.preferences.persona.instagramLabel}</label>
            <input
              id="persona-ig"
              type="text"
              placeholder="@handle"
              value={value.instagramHandle}
              onChange={(e) => onChange({ instagramHandle: e.target.value })}
            />
          </div>
          <div className="field">
            <div className="slider-header">
              <label htmlFor="persona-temp">{t.preferences.persona.temperatureLabel}</label>
              <span className="mono-badge">{value.temperature.toFixed(2)}</span>
            </div>
            <input
              id="persona-temp"
              type="range"
              min={0}
              max={1.2}
              step={0.02}
              value={value.temperature}
              onChange={(e) => onChange({ temperature: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label htmlFor="persona-history">{t.preferences.persona.maxHistoryLabel}</label>
            <input
              id="persona-history"
              type="number"
              min={5}
              max={200}
              value={value.maxHistoryMessages}
              onChange={(e) => onChange({ maxHistoryMessages: Number(e.target.value) || 50 })}
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 8 }}>
          <TagInput
            label={t.preferences.persona.bannedPhrasesLabel}
            items={value.bannedPhrases}
            addLabel={t.common.add}
            removeAriaPrefix={t.common.delete}
            emptyLabel="-"
            onChange={(bannedPhrases) => onChange({ bannedPhrases })}
          />
          <TagInput
            label={t.preferences.persona.bannedEmojisLabel}
            items={value.bannedEmojis}
            addLabel={t.common.add}
            removeAriaPrefix={t.common.delete}
            emptyLabel="-"
            onChange={(bannedEmojis) => onChange({ bannedEmojis })}
          />
        </div>
      </div>

      <div className="panel">
        <div className="panel-header-row">
          <div>
            <h2>{t.preferences.persona.openersTitle}</h2>
            <p className="field-hint">{t.preferences.persona.openersHint}</p>
          </div>
          <button type="button" className="secondary compact-btn" onClick={addOpener}>
            <Icons.Plus size={14} />
            {t.common.add}
          </button>
        </div>
        <div className="list-editor">
          {value.openers.map((opener, idx) => (
            <div key={idx} className="list-editor-row">
              <input
                type="text"
                value={opener}
                aria-label={`${t.preferences.persona.openersTitle} ${idx + 1}`}
                placeholder={t.preferences.persona.openerPlaceholder}
                onChange={(e) => updateOpener(idx, e.target.value)}
              />
              <button
                type="button"
                className="icon-utility-btn"
                aria-label={`${t.common.delete} ${idx + 1}`}
                onClick={() => removeOpener(idx)}
              >
                <Icons.Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="var-pills-bar">
          <span className="muted-caption">{t.preferences.persona.variablesHint}</span>
          {PROMPT_VARS.map((token) => (
            <button
              key={token}
              type="button"
              className="var-pill"
              onClick={() => { void navigator.clipboard?.writeText(token); }}
            >
              {token}
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="chat-sys-prompt">{t.preferences.persona.chatPromptLabel}</label>
          <textarea
            id="chat-sys-prompt"
            className="prose-textarea"
            rows={12}
            value={value.chatPrompt}
            onChange={(e) => onChange({ chatPrompt: e.target.value })}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="opener-sys-prompt">{t.preferences.persona.openerPromptLabel}</label>
            <textarea
              id="opener-sys-prompt"
              className="prose-textarea"
              rows={9}
              value={value.openerPrompt}
              onChange={(e) => onChange({ openerPrompt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="analysis-sys-prompt">{t.preferences.persona.analysisPromptLabel}</label>
            <textarea
              id="analysis-sys-prompt"
              className="prose-textarea"
              rows={9}
              value={value.analysisPrompt}
              onChange={(e) => onChange({ analysisPrompt: e.target.value })}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PersonalContextTabView({
  entries,
  onAdd,
  onUpdate,
  onRemove,
}: {
  entries: ContextEntryDraft[];
  onAdd: () => void;
  onUpdate: (id: number, field: "question" | "answer", value: string) => void;
  onRemove: (id: number) => void;
}) {
  const { t } = useI18n();
  const hasPlaceholders = entries.some((entry) => hasTemplatePlaceholder(entry.answer));

  return (
    <div className="panel">
      <div className="panel-header-row">
        <div>
          <h2>{t.preferences.context.title}</h2>
          <p className="field-hint">{t.preferences.context.hint}</p>
        </div>
        <button type="button" className="secondary compact-btn" onClick={onAdd}>
          <Icons.Plus size={14} />
          {t.preferences.context.addEntry}
        </button>
      </div>

      {hasPlaceholders && (
        <div className="callout callout--warn" style={{ marginBottom: 16 }}>
          <Icons.Alert size={15} />
          <span>{t.preferences.context.placeholderWarning}</span>
        </div>
      )}

      {entries.length === 0 ? (
        <p className="empty-inline">{t.preferences.context.empty}</p>
      ) : (
        <div className="qa-list">
          {entries.map((entry) => {
            const unedited = hasTemplatePlaceholder(entry.answer);
            return (
              <div key={entry.id} className={`qa-card ${unedited ? "qa-card--warn" : ""}`}>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor={`qa-q-${entry.id}`}>{t.preferences.context.questionLabel}</label>
                    <input
                      id={`qa-q-${entry.id}`}
                      type="text"
                      value={entry.question}
                      onChange={(e) => onUpdate(entry.id, "question", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`qa-a-${entry.id}`}>{t.preferences.context.answerLabel}</label>
                    <div className="qa-answer-row">
                      <input
                        id={`qa-a-${entry.id}`}
                        type="text"
                        value={entry.answer}
                        onChange={(e) => onUpdate(entry.id, "answer", e.target.value)}
                      />
                      <button
                        type="button"
                        className="icon-utility-btn"
                        aria-label={`${t.common.delete}: ${entry.question || entry.id}`}
                        onClick={() => onRemove(entry.id)}
                      >
                        <Icons.Trash size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

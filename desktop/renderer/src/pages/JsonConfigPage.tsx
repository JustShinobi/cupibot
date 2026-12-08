import { useEffect, useState, type FormEvent } from "react";
import type { ConfigJsonFile } from "../../../shared/ipc.js";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";

export function JsonConfigPage() {
  const { language, t } = useI18n();
  const [configs, setConfigs] = useState<ConfigJsonFile[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [content, setContent] = useState("");
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    void window.cupibot.listJsonConfigs().then((items) => {
      setConfigs(items);
      setSelected((prev) => {
        if (prev && items.some((item) => item.relativePath === prev)) {
          return prev;
        }

        return items[0]?.relativePath ?? "";
      });
    });
  }, [language]);

  useEffect(() => {
    if (!selected) {
      return;
    }

    void window.cupibot.readJson(selected).then(setContent);
  }, [selected]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      JSON.parse(content);
      await window.cupibot.writeJson(selected, content);
      const validation = await window.cupibot.validateConfig();
      setErrors(validation.errors);
      setHasError(!validation.ok);
      setMessage(validation.ok ? t.jsonPage.savedOk : t.jsonPage.savedWithErrors);
    } catch (error) {
      setHasError(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <PageShell title={t.jsonPage.title} subtitle={t.jsonPage.subtitle}>
      <div className="tabs" role="tablist">
        {configs.map((config) => (
          <button
            key={config.relativePath}
            type="button"
            role="tab"
            aria-selected={selected === config.relativePath}
            className={`tab ${selected === config.relativePath ? "active" : ""}`}
            onClick={() => setSelected(config.relativePath)}
          >
            {config.label}
          </button>
        ))}
      </div>
      <form onSubmit={save}>
        <div className="actions">
          <button type="submit">{t.jsonPage.saveButton}</button>
        </div>
        {message && (
          <p className={hasError ? "error-text" : "success-text"} role={hasError ? "alert" : "status"}>
            {message}
          </p>
        )}
        {errors.length > 0 && (
          <div className="card error-text" role="alert">
            {errors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        )}
        <div className="card">
          <label htmlFor="json-config-editor">{t.jsonPage.editorLabel}</label>
          <textarea
            id="json-config-editor"
            name="jsonContent"
            value={content}
            spellCheck={false}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>
      </form>
    </PageShell>
  );
}

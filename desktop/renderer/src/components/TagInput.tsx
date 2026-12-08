import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Icons } from "./Icons";

interface TagInputProps {
  label: string;
  hint?: string;
  items: string[];
  placeholder?: string;
  searchPlaceholder?: string;
  addLabel: string;
  removeAriaPrefix: string;
  emptyLabel: string;
  searchable?: boolean;
  normalizeItem?: (raw: string) => string;
  onChange: (next: string[]) => void;
}

export function TagInput({
  label,
  hint,
  items,
  placeholder,
  searchPlaceholder,
  addLabel,
  removeAriaPrefix,
  emptyLabel,
  searchable = false,
  normalizeItem = (raw) => raw.trim(),
  onChange,
}: TagInputProps) {
  const inputId = useId();
  const searchId = useId();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");

  const commitDraft = () => {
    const tokens = draft
      .split(/[,\n]+/)
      .map((item) => normalizeItem(item))
      .filter(Boolean);

    if (tokens.length === 0) {
      return;
    }

    const existing = new Set(items.map((item) => item.toLowerCase()));
    const merged = [...items];

    for (const token of tokens) {
      if (!existing.has(token.toLowerCase())) {
        existing.add(token.toLowerCase());
        merged.push(token);
      }
    }

    onChange(merged);
    setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft();
    }
  };

  const removeItem = (target: string) => {
    onChange(items.filter((item) => item !== target));
  };

  const filteredItems = useMemo(() => {
    const clean = query.trim().toLowerCase();

    if (!clean) {
      return items;
    }

    return items.filter((item) => item.toLowerCase().includes(clean));
  }, [items, query]);

  return (
    <div className="tag-editor">
      <div className="tag-editor-header">
        <div>
          <label htmlFor={inputId}>{label}</label>
          {hint && <p className="field-hint">{hint}</p>}
        </div>
        <span className="count-pill">{items.length}</span>
      </div>

      <div className="tag-add-row">
        <input
          id={inputId}
          type="text"
          value={draft}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="secondary"
          disabled={!draft.trim()}
          onClick={commitDraft}
        >
          <Icons.Plus size={15} />
          {addLabel}
        </button>
      </div>

      {searchable && items.length > 10 && (
        <div className="search-field">
          <Icons.Search size={14} />
          <input
            id={searchId}
            type="search"
            value={query}
            aria-label={searchPlaceholder ?? label}
            placeholder={searchPlaceholder}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {filteredItems.length === 0 ? (
        <p className="empty-inline">{emptyLabel}</p>
      ) : (
        <div className="tag-cloud" role="list">
          {filteredItems.map((item) => (
            <span key={item} className="tag-chip" role="listitem">
              <span>{item}</span>
              <button
                type="button"
                className="tag-remove-btn"
                aria-label={`${removeAriaPrefix} ${item}`}
                onClick={() => removeItem(item)}
              >
                <Icons.X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

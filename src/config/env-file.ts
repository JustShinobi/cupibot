export interface EnvEntry {
  key: string;
  value: string;
  comment?: string;
  leadingComments?: string[];
}

function isBannerOrDividerComment(commentBody: string): boolean {
  return /^[═─\-=_*]{4,}/.test(commentBody.trim());
}

function parseRawEnvValue(rawValue: string): string {
  const trimmed = rawValue.trim();

  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    const quote = trimmed[0]!;
    let escaped = false;

    for (let i = 1; i < trimmed.length; i++) {
      const ch = trimmed[i]!;

      if (quote === '"' && ch === "\\" && !escaped) {
        escaped = true;
        continue;
      }

      if (ch === quote && !escaped) {
        const inner = trimmed.slice(1, i);

        return quote === '"'
          ? inner.replace(/\\"/g, '"').replace(/\\\\/g, "\\")
          : inner;
      }

      escaped = false;
    }
  }

  const inlineCommentIndex = trimmed.search(/\s+#/);

  if (inlineCommentIndex >= 0) {
    return trimmed.slice(0, inlineCommentIndex).trim();
  }

  return trimmed;
}

function formatEnvValue(value: string): string {
  const sanitized = value.replace(/[\r\n]+/g, " ");

  if (!sanitized) {
    return "";
  }

  const needsQuotes =
    sanitized !== sanitized.trim()
    || sanitized.includes("#")
    || sanitized.includes('"');

  if (!needsQuotes) {
    return sanitized;
  }

  const escaped = sanitized.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

  return `"${escaped}"`;
}

function sanitizeEnvKey(key: string): string {
  return key.replace(/[\r\n=]+/g, "").trim();
}

export function parseEnvContent(content: string): EnvEntry[] {
  const entries: EnvEntry[] = [];
  let pendingLines: string[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      continue;
    }

    if (trimmed.startsWith("#")) {
      pendingLines.push(trimmed.replace(/^#\s?/, ""));
      continue;
    }

    const eqIndex = trimmed.indexOf("=");

    if (eqIndex === -1) {
      continue;
    }

    const key = sanitizeEnvKey(trimmed.slice(0, eqIndex));

    if (!key) {
      continue;
    }

    const value = parseRawEnvValue(trimmed.slice(eqIndex + 1));

    const meaningfulComments = pendingLines.filter(
      (line) => !isBannerOrDividerComment(line) && !line.startsWith("──"),
    );
    const lastDescriptiveComment = meaningfulComments.length > 0
      ? meaningfulComments[meaningfulComments.length - 1]
      : undefined;

    entries.push({
      key,
      value,
      comment: lastDescriptiveComment,
      leadingComments: pendingLines.length > 0 ? [...pendingLines] : undefined,
    });
    pendingLines = [];
  }

  return entries;
}

export function serializeEnvEntries(entries: EnvEntry[]): string {
  const lines: string[] = [];

  for (const entry of entries) {
    const safeKey = sanitizeEnvKey(entry.key);

    if (!safeKey) {
      continue;
    }

    if (entry.leadingComments && entry.leadingComments.length > 0) {
      for (const line of entry.leadingComments) {
        const cleanComment = line.replace(/[\r\n]+/g, " ");
        lines.push(cleanComment ? `# ${cleanComment}` : "#");
      }
    } else if (entry.comment) {
      lines.push(`# ${entry.comment.replace(/[\r\n]+/g, " ")}`);
    }

    lines.push(`${safeKey}=${formatEnvValue(entry.value)}`);
    lines.push("");
  }

  return lines.join("\n");
}

export function upsertEnvEntry(
  entries: EnvEntry[],
  key: string,
  value: string,
  comment?: string,
): EnvEntry[] {
  const index = entries.findIndex((item) => item.key === key);

  if (index >= 0) {
    return entries.map((item, idx) => (idx === index ? { ...item, value } : item));
  }

  return [
    ...entries,
    {
      key,
      value,
      comment,
      leadingComments: comment ? [comment] : undefined,
    },
  ];
}

const LEGACY_AI_LANGUAGE_COMMENT_RE = /config\/ai\/\{idioma\}/i;
const CANONICAL_AI_LANGUAGE_COMMENT_RE = /\bauto\b/i;

function isLegacyForcedSpanishAiLanguage(entry: EnvEntry): boolean {
  if (entry.key !== "AI_LANGUAGE" || entry.value.trim().toLowerCase() !== "espanol") {
    return false;
  }

  const allComments = [
    ...(entry.leadingComments ?? []),
    ...(entry.comment ? [entry.comment] : []),
  ].join("\n");

  return (
    LEGACY_AI_LANGUAGE_COMMENT_RE.test(allComments)
    && !CANONICAL_AI_LANGUAGE_COMMENT_RE.test(allComments)
  );
}

export function mergeMissingEnvEntries(
  existingContent: string,
  exampleContent: string,
): { merged: string; changed: boolean } {
  const existing = parseEnvContent(existingContent);
  const existingKeys = new Set(existing.map((entry) => entry.key));
  const exampleEntries = parseEnvContent(exampleContent);
  const exampleAiLang = exampleEntries.find((entry) => entry.key === "AI_LANGUAGE");

  let migratedLegacyAiLang = false;
  const normalizedExisting = existing.map((entry) => {
    if (isLegacyForcedSpanishAiLanguage(entry)) {
      migratedLegacyAiLang = true;
      const nextComment =
        exampleAiLang?.comment
        ?? "Idioma dos prompts de chat/openers/análise: auto (segue UI_LANGUAGE) | portugues | espanol | english";
      const nextLeading = (entry.leadingComments ?? []).map((line) =>
        LEGACY_AI_LANGUAGE_COMMENT_RE.test(line) ? nextComment : line);

      return {
        ...entry,
        value: exampleAiLang?.value ?? "auto",
        comment: nextComment,
        leadingComments: nextLeading.length > 0 ? nextLeading : [nextComment],
      };
    }

    return entry;
  });

  const missing = exampleEntries.filter((entry) => !existingKeys.has(entry.key));

  if (missing.length === 0 && !migratedLegacyAiLang) {
    return { merged: existingContent, changed: false };
  }

  return {
    merged: serializeEnvEntries([...normalizedExisting, ...missing]),
    changed: true,
  };
}

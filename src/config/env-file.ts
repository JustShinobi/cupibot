export interface EnvEntry {
  key: string;
  value: string;
  comment?: string;
  leadingComments?: string[];
}

function isBannerOrDividerComment(commentBody: string): boolean {
  return /^[═─\-=_*]{4,}/.test(commentBody.trim());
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

    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();

    const meaningfulComments = pendingLines.filter((line) => !isBannerOrDividerComment(line) && !line.startsWith("──"));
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
    if (entry.leadingComments && entry.leadingComments.length > 0) {
      for (const line of entry.leadingComments) {
        lines.push(line ? `# ${line}` : "#");
      }
    } else if (entry.comment) {
      lines.push(`# ${entry.comment}`);
    }

    lines.push(`${entry.key}=${entry.value}`);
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

export function mergeMissingEnvEntries(
  existingContent: string,
  exampleContent: string,
): { merged: string; changed: boolean } {
  const existing = parseEnvContent(existingContent);
  const existingKeys = new Set(existing.map((entry) => entry.key));
  const exampleEntries = parseEnvContent(exampleContent);
  const missing = exampleEntries.filter((entry) => !existingKeys.has(entry.key));

  if (missing.length === 0) {
    return { merged: existingContent, changed: false };
  }

  return {
    merged: serializeEnvEntries([...existing, ...missing]),
    changed: true,
  };
}

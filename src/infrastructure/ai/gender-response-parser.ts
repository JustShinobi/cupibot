export type GenderLabel = "female" | "male" | "trans";

const KNOWN_GENDER_LABEL_PATTERN = /\b(FEMALE|MALE|TRANS)\b/i;

export function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function evaluateGenderResponse(
  raw: string,
  rejectLabels: readonly string[],
): { rejected: boolean; label: GenderLabel } {
  const answer = raw.trim().toUpperCase();
  const rejectSet = new Set(rejectLabels.map((item) => item.trim().toUpperCase()).filter(Boolean));
  const match = KNOWN_GENDER_LABEL_PATTERN.exec(answer);

  if (match?.[1]) {
    const upper = match[1].toUpperCase();
    const label = upper.toLowerCase() as GenderLabel;

    return {
      rejected: rejectSet.has(upper),
      label,
    };
  }

  for (const reject of rejectSet) {
    const pattern = new RegExp(`\\b${escapeRegExp(reject)}\\b`, "i");

    if (pattern.test(answer)) {
      const normalized: GenderLabel = reject === "TRANS"
        ? "trans"
        : "male";
      return { rejected: true, label: normalized };
    }
  }

  if (/\bFEMALE\b/i.test(answer)) {
    return { rejected: rejectSet.has("FEMALE"), label: "female" };
  }

  return { rejected: true, label: "male" };
}

export function parseGenderResponse(
  raw: string,
  rejectLabels: readonly string[],
): GenderLabel {
  const evaluated = evaluateGenderResponse(raw, rejectLabels);

  if (!evaluated.rejected) {
    return "female";
  }

  return evaluated.label === "female" ? "male" : evaluated.label;
}

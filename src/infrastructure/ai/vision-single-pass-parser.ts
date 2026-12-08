import { parseBodyTypeResponse } from "./body-response-parser.js";
import { evaluateGenderResponse, type GenderLabel } from "./gender-response-parser.js";
import { parseScoringResponse } from "./scoring-parser.js";

export interface SinglePassVisionParsed {
  complete: boolean;
  gender: { rejected: boolean; label: GenderLabel } | null;
  body: "pass" | "fail" | null;
  score: number | null;
  reason: string | null;
  visualHook: string | null;
}

function cleanHook(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || /^(?:none|n\/a|null|-)$/i.test(trimmed)) {
    return null;
  }
  return trimmed.slice(0, 120);
}

function tryParseJsonPayload(
  trimmed: string,
  rejectLabels: readonly string[],
): SinglePassVisionParsed | null {
  const jsonMatch = /\{[\s\S]*\}/.exec(trimmed);
  if (!jsonMatch?.[0]) {
    return null;
  }

  try {
    const obj = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const rawGender = typeof obj.gender === "string" ? obj.gender : "";
    const rawBody = typeof obj.body === "string"
      ? obj.body
      : typeof obj.bodyType === "string"
        ? obj.bodyType
        : "";
    const rawScore = typeof obj.score === "number"
      ? obj.score
      : typeof obj.score === "string"
        ? Number.parseInt(obj.score, 10)
        : NaN;
    const validScore = Number.isInteger(rawScore) && rawScore >= 1 && rawScore <= 10
      ? rawScore
      : null;

    const gender = rawGender.trim() ? evaluateGenderResponse(rawGender, rejectLabels) : null;
    const body = rawBody.trim() ? parseBodyTypeResponse(rawBody) : null;
    const reason = typeof obj.reason === "string" && obj.reason.trim()
      ? obj.reason.trim().slice(0, 100)
      : null;
    const visualHook = cleanHook(obj.hook ?? obj.visualHook);

    if (!gender && !body && validScore === null) {
      return null;
    }

    return {
      complete: Boolean(gender && body && validScore !== null),
      gender,
      body,
      score: validScore,
      reason,
      visualHook,
    };
  } catch {
    return null;
  }
}

export function parseSinglePassVisionResponse(
  raw: string,
  rejectLabels: readonly string[],
): SinglePassVisionParsed {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      complete: false,
      gender: null,
      body: null,
      score: null,
      reason: null,
      visualHook: null,
    };
  }

  const fromJson = tryParseJsonPayload(trimmed, rejectLabels);
  if (fromJson) {
    return fromJson;
  }

  const genderField = /\bGENDER\s*[:=]\s*([A-Za-z_-]+)/i.exec(trimmed)?.[1];
  const bodyField = /\bBODY(?:_TYPE)?\s*[:=]\s*(PASS|FAIL)\b/i.exec(trimmed)?.[1];
  const scoreField = /\bSCORE\s*[:=]\s*(10|[1-9])\b/i.exec(trimmed)?.[1];
  const reasonField = /\bREASON\s*[:=]\s*([^|\n]+)/i.exec(trimmed)?.[1]?.trim() ?? null;
  const hookField = cleanHook(/\bHOOK\s*[:=]\s*([^|\n]+)/i.exec(trimmed)?.[1]);

  if (genderField || bodyField || scoreField) {
    const gender = genderField ? evaluateGenderResponse(genderField, rejectLabels) : null;
    const body = bodyField ? parseBodyTypeResponse(bodyField) : null;
    const score = scoreField ? Number.parseInt(scoreField, 10) : null;

    return {
      complete: Boolean(gender && body && score !== null),
      gender,
      body,
      score,
      reason: reasonField,
      visualHook: hookField,
    };
  }

  // Legacy single-token fallback (e.g., model or mock answered only "FEMALE" / "MALE" / "TRANS")
  if (/^(?:Answer:\s*)?(?:FEMALE|MALE|TRANS)\b/i.test(trimmed) && !/\d/.test(trimmed)) {
    return {
      complete: false,
      gender: evaluateGenderResponse(trimmed, rejectLabels),
      body: null,
      score: null,
      reason: null,
      visualHook: null,
    };
  }

  const fallbackScore = parseScoringResponse(trimmed);
  if (fallbackScore.score !== null) {
    return {
      complete: false,
      gender: null,
      body: null,
      score: fallbackScore.score,
      reason: fallbackScore.reason,
      visualHook: null,
    };
  }

  return {
    complete: false,
    gender: null,
    body: null,
    score: null,
    reason: null,
    visualHook: null,
  };
}

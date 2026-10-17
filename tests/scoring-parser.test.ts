import { describe, expect, it } from "vitest";
import { parseScoringResponse } from "../src/infrastructure/ai/scoring-parser.js";

describe("parseScoringResponse", () => {
  it("parses SCORE label with multiline reason", () => {
    const result = parseScoringResponse(
      "SCORE: 7\nreason: fair skin, blonde hair, feminine features",
    );

    expect(result.score).toBe(7);
    expect(result.reason).toBe("fair skin, blonde hair, feminine features");
  });

  it("parses SCORE:reason on one line", () => {
    const result = parseScoringResponse("SCORE: 8:fair skin nice smile");

    expect(result.score).toBe(8);
    expect(result.reason).toBe("fair skin nice smile");
  });

  it("parses score and reason", () => {
    const result = parseScoringResponse("8:light skin pretty smile");

    expect(result.score).toBe(8);
    expect(result.reason).toBe("light skin pretty smile");
  });

  it("parses reason with colons", () => {
    const result = parseScoringResponse("7:pretty:latina smile");

    expect(result.score).toBe(7);
    expect(result.reason).toBe("pretty:latina smile");
  });

  it("returns null score for non-numeric input", () => {
    const result = parseScoringResponse("SKIP:not his type");

    expect(result.score).toBeNull();
    expect(result.reason).toBeNull();
  });

  it("returns null for empty input", () => {
    const result = parseScoringResponse("");

    expect(result.score).toBeNull();
    expect(result.reason).toBeNull();
  });

  it("parses word-based SCORE labels", () => {
    expect(parseScoringResponse("SCORE: average").score).toBe(5);
    expect(parseScoringResponse("SCORE: good").score).toBe(7);
  });

  it("parses single digit scores", () => {
    expect(parseScoringResponse("9:exceptional").score).toBe(9);
    expect(parseScoringResponse("1:masculine look").score).toBe(1);
  });

  it("parses a score buried in llava prose", () => {
    const result = parseScoringResponse(
      "Based on the image provided and the criteria you've outlined, I would score this profile as a 6. The individual in the photo has a fair complexion.",
    );

    expect(result.score).toBe(6);
    expect(result.reason).toBeNull();
  });

  it("parses 'a score of N' prose", () => {
    const result = parseScoringResponse(
      "I would give this profile a score of 6. The individual has fair skin.",
    );

    expect(result.score).toBe(6);
  });

  it("parses N/10 in prose", () => {
    expect(parseScoringResponse("I would rate her 7/10 overall.").score).toBe(7);
  });

  it("does not treat a category breakdown as the final score", () => {
    const result = parseScoringResponse(
      "7 - The face is feminine with soft features. Skin: 6 - The skin appears to be fair",
    );

    expect(result.score).toBeNull();
  });

  it("parses a bare integer from a retry", () => {
    expect(parseScoringResponse("6").score).toBe(6);
    expect(parseScoringResponse("6").reason).toBeNull();
  });
});

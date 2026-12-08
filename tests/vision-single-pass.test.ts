import { describe, expect, it, vi } from "vitest";
import { loadAiConfig } from "../src/config/ai-config.js";
import type { AiClientPort } from "../src/domain/types.js";
import { ProfileClassifier } from "../src/infrastructure/ai/profile-classifier.js";
import { parseSinglePassVisionResponse } from "../src/infrastructure/ai/vision-single-pass-parser.js";

describe("Single-Pass Structured Vision & Empty Card Protection", () => {
  it("parses pipe-delimited and JSON single-pass responses", () => {
    const piped = parseSinglePassVisionResponse(
      "GENDER:FEMALE|BODY:PASS|SCORE:9|REASON:natural smile fit style|HOOK:golden retriever on beach",
      ["MALE", "TRANS"],
    );
    expect(piped.complete).toBe(true);
    expect(piped.gender).toEqual({ rejected: false, label: "female" });
    expect(piped.body).toBe("pass");
    expect(piped.score).toBe(9);
    expect(piped.reason).toBe("natural smile fit style");
    expect(piped.visualHook).toBe("golden retriever on beach");

    const asJson = parseSinglePassVisionResponse(
      '{"gender":"MALE","body":"PASS","score":4,"reason":"not matching","hook":"none"}',
      ["MALE", "TRANS"],
    );
    expect(asJson.complete).toBe(true);
    expect(asJson.gender).toEqual({ rejected: true, label: "male" });
    expect(asJson.visualHook).toBeNull();
  });

  it("evaluates gender, body, and score in ONE single multimodal LLM call instead of three", async () => {
    const aiConfig = loadAiConfig();
    aiConfig.beautyFilter.minScore = 8;
    aiConfig.beautyFilter.singlePassVision = true;

    const generate = vi.fn(
      async () => "GENDER:FEMALE|BODY:PASS|SCORE:8|REASON:attractive smile|HOOK:espresso cup",
    );
    const client: AiClientPort = {
      provider: "gemini",
      generate,
    };

    const classifier = new ProfileClassifier(client, "gemini-2.5-flash", aiConfig);
    const detailed = await classifier.classifyDetailed({
      name: "Marina",
      age: "26",
      bio: "café e livros",
      raw: "Marina 26 café e livros",
      photos: ["photo1_b64", "photo2_b64"],
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(detailed).toEqual({
      approved: true,
      score: 8,
      reason: "attractive smile",
      visualHook: "espresso cup",
    });
  });

  it("rejects empty ghost profile cards (0 photos, no name, no bio) with ZERO LLM calls", async () => {
    const aiConfig = loadAiConfig();
    const generate = vi.fn(async () => "LIKE:empty");
    const client: AiClientPort = {
      provider: "gemini",
      generate,
    };

    const classifier = new ProfileClassifier(client, "gemini-2.5-flash", aiConfig);
    const result = await classifier.classify({
      name: "",
      age: "",
      bio: "",
      raw: "",
      photos: [],
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result).toEqual({ approved: false, rejectedBy: "text" });
  });
});

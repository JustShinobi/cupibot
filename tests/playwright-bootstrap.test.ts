import { describe, expect, it } from "vitest";
import {
  isChromiumInstalled,
  nodeSubprocessEnv,
} from "../src/infrastructure/bootstrap/playwright-bootstrap.js";

describe("nodeSubprocessEnv", () => {
  it("sets ELECTRON_RUN_AS_NODE when running inside Electron", () => {
    const originalElectron = process.versions.electron;

    Object.defineProperty(process.versions, "electron", {
      configurable: true,
      value: "43.2.0",
    });

    try {
      expect(nodeSubprocessEnv({ FOO: "bar" })).toEqual({
        FOO: "bar",
        ELECTRON_RUN_AS_NODE: "1",
      });
    } finally {
      if (originalElectron === undefined) {
        delete (process.versions as { electron?: string }).electron;
      } else {
        Object.defineProperty(process.versions, "electron", {
          configurable: true,
          value: originalElectron,
        });
      }
    }
  });

  it("does not modify env when running under plain Node", () => {
    const originalElectron = process.versions.electron;

    Object.defineProperty(process.versions, "electron", {
      configurable: true,
      value: undefined,
    });

    try {
      expect(nodeSubprocessEnv({ FOO: "bar" })).toEqual({ FOO: "bar" });
    } finally {
      if (originalElectron === undefined) {
        delete (process.versions as { electron?: string }).electron;
      } else {
        Object.defineProperty(process.versions, "electron", {
          configurable: true,
          value: originalElectron,
        });
      }
    }
  });
});

describe("isChromiumInstalled", () => {
  it("returns a boolean without throwing", () => {
    expect(typeof isChromiumInstalled()).toBe("boolean");
  });
});

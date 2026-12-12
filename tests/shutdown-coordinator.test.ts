import { expect, it, vi } from "vitest";
import {
  clearShutdownHandlers,
  registerShutdownHandler,
} from "../src/application/shutdown-coordinator.js";

it("removes the session SIGINT listener after each run and preserves other listeners", () => {
  const existingListeners = process.listeners("SIGINT");
  const unrelatedListener = vi.fn();
  process.on("SIGINT", unrelatedListener);

  try {
    for (let run = 0; run < 3; run++) {
      registerShutdownHandler(vi.fn());
      registerShutdownHandler(vi.fn());

      expect(process.listenerCount("SIGINT")).toBe(existingListeners.length + 2);

      clearShutdownHandlers();

      expect(process.listeners("SIGINT")).toEqual([...existingListeners, unrelatedListener]);
    }
  } finally {
    clearShutdownHandlers();
    for (const listener of process.listeners("SIGINT")) {
      if (!existingListeners.includes(listener)) {
        process.off("SIGINT", listener);
      }
    }
  }
});

it("runs the queued handlers once and accepts new handlers after SIGINT", () => {
  const existingListeners = process.rawListeners("SIGINT");
  const failingHandler = vi.fn(() => {
    throw new Error("shutdown handler failed");
  });
  const firstRunHandler = vi.fn();
  const nextRunHandler = vi.fn();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});

  try {
    registerShutdownHandler(failingHandler);
    registerShutdownHandler(firstRunHandler);

    expect(process.listenerCount("SIGINT")).toBe(existingListeners.length + 1);
    // Invoke the once wrapper without sending SIGINT to unrelated listeners.
    process.rawListeners("SIGINT").at(-1)?.("SIGINT");
    expect(firstRunHandler).toHaveBeenCalledTimes(1);
    expect(process.rawListeners("SIGINT")).toEqual(existingListeners);

    registerShutdownHandler(nextRunHandler);

    expect(process.listenerCount("SIGINT")).toBe(existingListeners.length + 1);
    process.rawListeners("SIGINT").at(-1)?.("SIGINT");
    expect(nextRunHandler).toHaveBeenCalledTimes(1);
    expect(firstRunHandler).toHaveBeenCalledTimes(1);
    expect(failingHandler).toHaveBeenCalledTimes(1);
    expect(process.rawListeners("SIGINT")).toEqual(existingListeners);
  } finally {
    clearShutdownHandlers();
    log.mockRestore();
  }
});

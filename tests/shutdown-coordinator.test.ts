import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearShutdownHandlers,
  registerShutdownHandler,
} from "../src/application/shutdown-coordinator.js";

describe("shutdown coordinator", () => {
  afterEach(() => {
    clearShutdownHandlers();
  });

  it("detaches the finished session and shuts down the next session once", () => {
    const otherListener = vi.fn();
    const finishedHandler = vi.fn();
    const activeHandler = vi.fn();
    const secondActiveHandler = vi.fn();
    process.once("SIGINT", otherListener);
    const originalListenerCount = process.listenerCount("SIGINT");

    registerShutdownHandler(finishedHandler);
    clearShutdownHandlers();
    const idleListenerCount = process.listenerCount("SIGINT");

    registerShutdownHandler(activeHandler);
    registerShutdownHandler(secondActiveHandler);
    process.emit("SIGINT");

    expect.soft(idleListenerCount).toBe(originalListenerCount);
    expect(finishedHandler).not.toHaveBeenCalled();
    expect.soft(activeHandler).toHaveBeenCalledTimes(1);
    expect.soft(secondActiveHandler).toHaveBeenCalledTimes(1);
    expect(otherListener).toHaveBeenCalledTimes(1);
  });
});

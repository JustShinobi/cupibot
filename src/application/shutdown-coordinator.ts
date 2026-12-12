const handlers: Array<() => void> = [];

function handleSigint(): void {
  const interruptedHandlers = handlers.splice(0);
  console.log("\n[CupiBot] interrupt received, stopping gracefully...");

  for (const handlerFn of interruptedHandlers) {
    try {
      handlerFn();
    } catch {
      // ignore shutdown handler errors
    }
  }
}

export function registerShutdownHandler(handler: () => void): void {
  handlers.push(handler);

  if (handlers.length === 1) {
    process.once("SIGINT", handleSigint);
  }
}

export function clearShutdownHandlers(): void {
  handlers.length = 0;
  process.off("SIGINT", handleSigint);
}

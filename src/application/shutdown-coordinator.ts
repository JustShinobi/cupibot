const handlers: Array<() => void> = [];
let installed = false;

function handleInterrupt(): void {
  console.log("\n[CupiBot] interrupt received, stopping gracefully...");

  for (const handlerFn of handlers) {
    try {
      handlerFn();
    } catch {
      // ignore shutdown handler errors
    }
  }
}

export function registerShutdownHandler(handler: () => void): void {
  handlers.push(handler);

  if (installed) {
    return;
  }

  installed = true;
  process.once("SIGINT", handleInterrupt);
}

export function clearShutdownHandlers(): void {
  process.removeListener("SIGINT", handleInterrupt);
  handlers.length = 0;
  installed = false;
}

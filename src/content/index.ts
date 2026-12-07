import { run } from "./engine";

declare global {
  // eslint-disable-next-line no-var
  var __fillwright: { run: typeof run; v: number } | undefined;
}

// Injected on demand; guard against double injection in the same frame.
if (!globalThis.__fillwright) {
  globalThis.__fillwright = { run, v: 1 };
}

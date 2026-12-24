import { run } from "./engine";

declare global {
  // eslint-disable-next-line no-var
  var __fillwright: { run: typeof run; v: number } | undefined;
}

if (!globalThis.__fillwright) {
  globalThis.__fillwright = { run, v: 1 };
}

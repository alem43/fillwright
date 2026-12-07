import type {
  CaptureResult,
  EngineRequest,
  FillRequest,
  FillResult,
  Identity,
  ProbeResult,
  RunResponse,
  Scope,
  UiAction,
} from "./shared/types";
import { getCountry } from "./shared/countries";
import { EDGE_SETS } from "./shared/personas";
import { getActiveProfile, getSettings, savePreset, setLastIdentity, uid } from "./shared/storage";

/* ------------------------------------------------------------------ */
/* Injection helpers                                                    */
/* ------------------------------------------------------------------ */

const BLOCKED = [
  /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|chrome-extension|extension|chrome-search):/i,
  /^https:\/\/chromewebstore\.google\.com\//i,
  /^https:\/\/chrome\.google\.com\/webstore/i,
  /^https:\/\/microsoftedge\.microsoft\.com\/addons/i,
];

class UserError extends Error {}

function friendly(err: unknown): string {
  if (err instanceof UserError) return err.message;
  const msg = err instanceof Error ? err.message : String(err);
  if (/file:\/\//i.test(msg) || /Cannot access contents of url "file/i.test(msg))
    return "To use Fillwright on local files, enable “Allow access to file URLs” on the extension’s details page.";
  if (/Cannot access|cannot be scripted|Missing host permission|activeTab/i.test(msg))
    return "Fillwright can’t access this page. Click the toolbar icon or use the shortcut on the page first.";
  if (/No tab with id|Frame with ID|No frame/i.test(msg)) return "The page changed. Try again.";
  return msg;
}

/** Frames we could not inject into (e.g. cross-site iframes without host permission) are left out. */
const topOnly = new Set<number>();

async function inject(tabId: number) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
    topOnly.delete(tabId);
  } catch (err) {
    // Retry the top frame alone; if that fails too, the page itself is off-limits.
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ["content.js"] });
    topOnly.add(tabId);
    void err;
  }
}

interface FrameResult<T> {
  frameId: number;
  result: T;
}

async function exec<T>(tabId: number, req: EngineRequest, frameIds?: number[]): Promise<FrameResult<T>[]> {
  const all = !frameIds && !topOnly.has(tabId);
  const res = await chrome.scripting.executeScript({
    target: all ? { tabId, allFrames: true } : { tabId, frameIds: frameIds ?? [0] },
    func: (r: EngineRequest) => globalThis.__fillwright?.run(r) ?? null,
    args: [req],
  });
  return res
    .filter((r) => r.result !== null && r.result !== undefined)
    .map((r) => ({ frameId: r.frameId, result: r.result as T }));
}

async function generateIdentity(tabId: number, country: string, emailDomain: string): Promise<Identity> {
  const locale = getCountry(country).locale;
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: [`gen/${locale}.js`] });
  const [res] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: (c: string, d: string) =>
      (globalThis as unknown as { __fillwrightGen: (c: string, d: string) => Identity }).__fillwrightGen(c, d),
    args: [country, emailDomain],
  });
  if (!res?.result) throw new Error("Could not generate test data.");
  return res.result as Identity;
}

/** Decide which frames to act on and whether to scope to the focused form. */
async function target(tabId: number): Promise<{ frameIds: number[]; scope: Scope; total: number }> {
  const probes = await exec<ProbeResult>(tabId, { action: "probe" });
  const top = probes.find((p) => p.frameId === 0);
  const total = probes.reduce((n, p) => n + p.result.fields, 0);
  if (top?.result.focusedForm && !top.result.activeIsFrame) {
    return { frameIds: [0], scope: "focused", total };
  }
  if (top?.result.activeIsFrame) {
    const focused = probes.filter((p) => p.frameId !== 0 && p.result.focusedForm);
    if (focused.length) return { frameIds: focused.map((p) => p.frameId), scope: "focused", total };
  }
  return { frameIds: probes.filter((p) => p.result.fields > 0).map((p) => p.frameId), scope: "page", total };
}

/* ------------------------------------------------------------------ */
/* Undo history (per tab)                                               */
/* ------------------------------------------------------------------ */

async function pushUndo(tabId: number, frameIds: number[]) {
  const key = `undo:${tabId}`;
  const stack = ((await chrome.storage.session.get(key))[key] as number[][] | undefined) ?? [];
  stack.push(frameIds);
  await chrome.storage.session.set({ [key]: stack.slice(-10) });
}

async function popUndo(tabId: number): Promise<number[] | null> {
  const key = `undo:${tabId}`;
  const stack = ((await chrome.storage.session.get(key))[key] as number[][] | undefined) ?? [];
  const last = stack.pop() ?? null;
  await chrome.storage.session.set({ [key]: stack });
  return last;
}

chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(`undo:${tabId}`));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") void chrome.storage.session.remove(`undo:${tabId}`);
});

/* ------------------------------------------------------------------ */
/* Actions                                                              */
/* ------------------------------------------------------------------ */

function summary(filled: number, notes: string[]) {
  return {
    message: filled ? `filled ${filled} field${filled === 1 ? "" : "s"}` : "nothing to fill here",
    detail: notes.slice(0, 3).join("\n") || undefined,
  };
}

async function badge(tabId: number, text: string) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d0202a" });
    await chrome.action.setBadgeText({ tabId, text });
    setTimeout(() => void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {}), 2500);
  } catch {
    /* tab gone */
  }
}

async function runAction(tabId: number, action: UiAction, opts: { frameId?: number } = {}): Promise<RunResponse> {
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url ?? tab.pendingUrl ?? "";
    if (BLOCKED.some((re) => re.test(url))) {
      throw new UserError("Browsers don’t let extensions run on this page (browser settings, extension pages, web stores).");
    }
    await inject(tabId);

    if (action.kind === "undo") {
      const frames = await popUndo(tabId);
      if (!frames) {
        await exec(tabId, { action: "toast", message: "nothing to undo" }, [0]);
        return { ok: true, filled: 0 };
      }
      const res = await exec<{ restored: number }>(tabId, { action: "undo" }, frames).catch(() => []);
      const restored = res.reduce((n, r) => n + r.result.restored, 0);
      await exec(tabId, { action: "toast", message: `undid last fill`, detail: `${restored} change${restored === 1 ? "" : "s"} reverted` }, [0]);
      return { ok: true, filled: restored };
    }

    const { frameIds, scope, total } =
      opts.frameId !== undefined
        ? { frameIds: [opts.frameId], scope: "focused" as Scope, total: 1 }
        : await target(tabId);

    if (action.kind === "inspect") {
      const res = await exec<{ active: boolean; count: number }>(tabId, { action: "inspect", scope }, frameIds.length ? frameIds : [0]);
      return { ok: true, inspected: res.reduce((n, r) => n + r.result.count, 0) };
    }

    if (frameIds.length === 0 || total === 0) {
      await exec(tabId, { action: "toast", message: "no form fields found", tone: "warn" }, [0]);
      return { ok: true, filled: 0, skipped: 0, notes: ["No fillable fields on this page."] };
    }

    if (action.kind === "capture") {
      const res = await exec<CaptureResult>(tabId, { action: "capture" }, frameIds);
      const values = res.flatMap((r) => r.result.values);
      if (values.length === 0) throw new UserError("No values to save. Fill the form first.");
      const origin = new URL(url).origin;
      const preset = { id: uid(), name: action.name.trim() || "Preset", createdAt: Date.now(), values };
      await savePreset(origin, preset);
      await exec(tabId, { action: "toast", message: `saved preset “${preset.name}”`, detail: `${values.length} fields` }, [0]);
      return { ok: true, savedPreset: preset };
    }

    // fill
    const req = action.request;
    let identity: Identity | undefined;
    if (req.mode === "qa") {
      identity = await generateIdentity(tabId, req.country, req.emailDomain);
    }
    const res = await exec<FillResult>(tabId, { ...req, scope, identity }, frameIds);
    const filled = res.reduce((n, r) => n + r.result.filled, 0);
    const skipped = res.reduce((n, r) => n + r.result.skipped, 0);
    const notes = [...new Set(res.flatMap((r) => r.result.notes))];
    if (filled) await pushUndo(tabId, res.filter((r) => r.result.filled > 0).map((r) => r.frameId));
    if (identity && filled) await setLastIdentity(identity);

    const s = summary(filled, notes);
    const label =
      req.mode === "edge" ? `${EDGE_SETS.find((e) => e.id === req.set)?.label ?? req.set} · ` : "";
    await exec(tabId, { action: "toast", message: `${label}${s.message}`, detail: s.detail, tone: filled ? "ok" : "warn" }, [0]);
    if (filled) await badge(tabId, String(filled));
    return { ok: true, filled, skipped, notes, identity };
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
}

/* ------------------------------------------------------------------ */
/* Default actions (shortcuts, context menu)                            */
/* ------------------------------------------------------------------ */

async function qaRequest(): Promise<FillRequest> {
  const s = await getSettings();
  return { action: "fill", mode: "qa", country: s.qa.country, emailDomain: s.qa.emailDomain, overwrite: s.qa.overwrite };
}

async function personalRequest(tabId: number): Promise<FillRequest | null> {
  const [s, profile] = await Promise.all([getSettings(), getActiveProfile()]);
  if (!profile) {
    await exec(tabId, { action: "toast", message: "add your details first", detail: "Click the Fillwright icon and fill in the short form.", tone: "warn" }, [0]).catch(() => undefined);
    await chrome.tabs.create({ url: chrome.runtime.getURL("options.html#profiles") });
    return null;
  }
  return { action: "fill", mode: "personal", profile, overwrite: s.personal.overwrite };
}

async function defaultFill(tabId: number) {
  const s = await getSettings();
  const request = s.active === "personal" ? await personalRequest(tabId) : await qaRequest();
  if (request) await runAction(tabId, { kind: "fill", request });
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  const tabId = tab?.id ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (tabId === undefined) return;
  if (command === "fill") await defaultFill(tabId);
  if (command === "undo") await runAction(tabId, { kind: "undo" });
});

async function buildMenus() {
  await chrome.contextMenus.removeAll();
  const s = await getSettings();
  const contexts: [`${chrome.contextMenus.ContextType}`, ...`${chrome.contextMenus.ContextType}`[]] = ["page", "editable", "frame"];
  chrome.contextMenus.create({ id: "fw", title: "Fillwright", contexts });
  chrome.contextMenus.create({ id: "personal", parentId: "fw", title: "Fill my details", contexts });
  if (s.personas.includes("qa")) {
    chrome.contextMenus.create({ id: "qa", parentId: "fw", title: "Fill with test data", contexts });
    chrome.contextMenus.create({ id: "edge", parentId: "fw", title: "Fill edge cases", contexts });
    for (const e of EDGE_SETS) {
      chrome.contextMenus.create({ id: `edge:${e.id}`, parentId: "edge", title: e.label, contexts });
    }
    chrome.contextMenus.create({ id: "inspect", parentId: "fw", title: "Inspect fields", contexts });
  }
  chrome.contextMenus.create({ id: "sep", parentId: "fw", type: "separator", contexts });
  chrome.contextMenus.create({ id: "undo", parentId: "fw", title: "Undo last fill", contexts });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const tabId = tab?.id;
  if (tabId === undefined || tabId < 0) return;
  const id = String(info.menuItemId);
  if (id === "qa") await runAction(tabId, { kind: "fill", request: await qaRequest() });
  else if (id.startsWith("edge:")) {
    const s = await getSettings();
    const set = id.slice(5) as (typeof EDGE_SETS)[number]["id"];
    await runAction(tabId, { kind: "fill", request: { action: "fill", mode: "edge", set, overwrite: s.qa.overwrite } });
  } else if (id === "personal") {
    const request = await personalRequest(tabId);
    if (request) await runAction(tabId, { kind: "fill", request });
  } else if (id === "inspect") await runAction(tabId, { kind: "inspect" });
  else if (id === "undo") await runAction(tabId, { kind: "undo" });
});

/* ------------------------------------------------------------------ */
/* Lifecycle & messages                                                 */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await buildMenus();
  await syncInline();
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    await chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
});

/* ------------------------------------------------------------------ */
/* On-page fill button (opt-in, needs the optional all-sites permission) */
/* ------------------------------------------------------------------ */

const INLINE_ID = "fw-inline";

// Several triggers (storage change, permission change, explicit message) can race; run one at a time.
let inlineQueue: Promise<unknown> = Promise.resolve();
function syncInline(): Promise<boolean> {
  const run = inlineQueue.then(syncInlineNow);
  inlineQueue = run.catch(() => undefined);
  return run;
}

async function syncInlineNow(): Promise<boolean> {
  const [s, has] = await Promise.all([getSettings(), chrome.permissions.contains({ origins: ["<all_urls>"] })]);
  const want = s.inline && has;
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [INLINE_ID] });
  if (want && existing.length === 0) {
    await chrome.scripting.registerContentScripts([
      { id: INLINE_ID, matches: ["<all_urls>"], js: ["inline.js"], allFrames: true, runAt: "document_idle", persistAcrossSessions: true },
    ]);
    // Pages that are already open get the button too.
    const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
    await Promise.all(
      tabs.map((t) =>
        t.id === undefined
          ? undefined
          : chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["inline.js"] }).catch(() => undefined),
      ),
    );
  } else if (!want && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [INLINE_ID] });
  }
  return want;
}

chrome.permissions.onAdded.addListener(() => void syncInline());
chrome.permissions.onRemoved.addListener(() => void syncInline());

chrome.runtime.onStartup.addListener(() => {
  void buildMenus();
  void syncInline();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) {
    void buildMenus();
    const before = (changes.settings.oldValue as { inline?: boolean } | undefined)?.inline;
    const after = (changes.settings.newValue as { inline?: boolean } | undefined)?.inline;
    if (before !== after) void syncInline();
  }
});

type Message =
  | { type: "run"; tabId: number; action: UiAction }
  | { type: "inlineFill" }
  | { type: "syncInline" }
  | { type: "openShortcuts" };

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (msg?.type === "inlineFill") {
    const tabId = sender.tab?.id;
    if (tabId === undefined) return false;
    (async (): Promise<RunResponse> => {
      const s = await getSettings();
      const request = s.active === "qa" ? await qaRequest() : await personalRequest(tabId);
      if (!request) return { ok: false, error: "Add your details first" };
      return runAction(tabId, { kind: "fill", request }, { frameId: sender.frameId ?? 0 });
    })().then(sendResponse);
    return true;
  }
  if (msg?.type === "syncInline") {
    syncInline().then(sendResponse);
    return true;
  }
  if (msg?.type === "run") {
    runAction(msg.tabId, msg.action).then(sendResponse);
    return true;
  }
  if (msg?.type === "openShortcuts") {
    void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    sendResponse(true);
  }
  return false;
});

// Test hook (harmless in production: only reachable from the extension's own service worker).
(globalThis as unknown as { __fwTest: unknown }).__fwTest = { runAction, buildMenus, syncInline };

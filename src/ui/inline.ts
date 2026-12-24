import { getSettings, saveSettings } from "../shared/storage";

export const ALL_SITES: chrome.permissions.Permissions = { origins: ["<all_urls>"] };

export async function inlineActive(): Promise<boolean> {
  const [s, has] = await Promise.all([getSettings(), chrome.permissions.contains(ALL_SITES)]);
  return s.inline && has;
}

export async function enableInline(): Promise<boolean> {
  await saveSettings({ inline: true });
  let granted = false;
  try {
    granted = await chrome.permissions.request(ALL_SITES);
  } catch {
    granted = false;
  }
  await chrome.runtime.sendMessage({ type: "syncInline" }).catch(() => undefined);
  return granted;
}

export async function disableInline(): Promise<void> {
  await saveSettings({ inline: false });
  await chrome.runtime.sendMessage({ type: "syncInline" }).catch(() => undefined);
}

import { UNAVAILABLE_STORAGE, type StorageLike } from "./storage.js";

// Small browser helpers for the export buttons and for storage. DOM only, so they are not unit
// tested; the text and the storage logic they serve are built and tested elsewhere.

/**
 * The browser's local storage, or a stand-in that always fails. Reading `window.localStorage`
 * can itself throw (blocked cookies, some private modes), so it is guarded here and the rest of
 * the app sees a storage that simply cannot save.
 */
export function browserStorage(): StorageLike {
  try {
    return window.localStorage;
  } catch {
    return UNAVAILABLE_STORAGE;
  }
}

/** Copy text to the clipboard. Returns false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the older method below (for example on an insecure origin).
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Save text as a file through a temporary link. */
export function downloadText(fileName: string, mime: string, content: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

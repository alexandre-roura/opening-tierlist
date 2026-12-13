let asked = false;

/**
 * Asks the browser to keep IndexedDB (the whole tier list) instead of evicting it, e.g. Safari after 7 days
 * without a visit. Once per page load; nothing is shown, a refusal changes nothing.
 */
export async function askPersistentStorage(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    const storage = globalThis.navigator?.storage;
    if (!storage?.persist || !storage.persisted) return;
    if (await storage.persisted()) return;
    await storage.persist();
  } catch {
    // Not supported or refused: the backup export stays the safety net.
  }
}

/** Tests only. */
export function resetPersistAsk(): void {
  asked = false;
}

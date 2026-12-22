import { profileStorage, syncEnabled } from "../../experimental/profile.ts";

const key = "finly-sync-replaced";

/**
 * Remembers that the whole base was replaced here (backup restored or data cleared), so the sync asks which copy stays
 * instead of reading the missing items as deletions. Returns how to undo it when the replacement was not saved.
 */
export function markReplaced() {
  if (!syncEnabled || wasReplaced()) return undefined;
  profileStorage.setItem(key, "1");
  return forgetReplaced;
}
export const wasReplaced = () => profileStorage.getItem(key) !== null;
export const forgetReplaced = () => profileStorage.removeItem(key);

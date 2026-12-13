import { authorityEnabled } from "../experimental/profile.ts";

const MiB = 1024 * 1024;
/** Plain JSON export and LocalStorage state. Larger exports switch to compressed ZIP. */
export const BACKUP_LIMIT = 4 * MiB;
/** One confirmed state document in the IndexedDB authority. */
export const AUTHORITY_STATE_LIMIT = 32 * MiB;
/** Largest state document accepted by the active storage profile. */
export const STATE_LIMIT = authorityEnabled ? AUTHORITY_STATE_LIMIT : BACKUP_LIMIT;
export const megabytes = (bytes: number) => Math.round(bytes / MiB);

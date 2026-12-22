// Add an exact HTTPS origin only after approval and verification of its deployment history.
// finly-lab-sync (approved on 2026-12-22) tests the sync between devices, on the codex/finly-sync branch.
export const syncOrigin = "https://finly-lab-sync.pages.dev";
export const approvedHostedAuthorityOrigins: readonly string[] = [
  "https://finly-lab-indexeddb.pages.dev",
  syncOrigin,
];
/** Stable (production) origins that may open the Finly with IndexedDB. Approved by the owner on 2026-12-14 (Cloudflare Pages project finly-app, branch main). */
export const approvedStableAuthorityOrigins: readonly string[] = ["https://finly-app.pages.dev"];

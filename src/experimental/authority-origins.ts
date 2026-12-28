// Add an exact HTTPS origin only after approval and verification of its deployment history.
export const approvedHostedAuthorityOrigins: readonly string[] = [
  "https://finly-lab-indexeddb.pages.dev",
];
/** Stable (production) origins that may open the Finly with IndexedDB. Approved by the owner on 2026-12-14 (Cloudflare Pages project finly-app, branch main). */
export const approvedStableAuthorityOrigins: readonly string[] = ["https://finly-app.pages.dev"];

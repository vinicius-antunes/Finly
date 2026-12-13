// Add an exact HTTPS origin only after approval and verification of its deployment history.
export const approvedHostedAuthorityOrigins: readonly string[] = ["https://finly-lab-indexeddb.pages.dev"];
/** Stable (production) origins that may open the Finly with IndexedDB. Empty until the new address is approved. */
export const approvedStableAuthorityOrigins: readonly string[] = [];

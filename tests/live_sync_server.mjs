/**
 * Runs the scenario against a published laboratory that has the server, never production. It creates a synthetic vault and deletes it.
 * NODE_USE_ENV_PROXY=1 FINLY_SYNC_ACTIVATION=... node tests/live_sync_server.mjs https://finly-lab-NOME.pages.dev
 */
import { syncServerScenario } from "./sync_server_scenario.mjs";

const origin = process.argv[2], activation = process.env.FINLY_SYNC_ACTIVATION;
if (!/^https:\/\/finly-lab-[a-z0-9-]+\.pages\.dev$/.test(origin ?? "") || !activation)
  throw Error("Informe um endereço de laboratório e FINLY_SYNC_ACTIVATION.");
let calls = 0;
const started = Date.now();
await syncServerScenario((path, init) => { calls++; return fetch(origin + "/api/sync/" + path, init); }, activation);
console.log(`PASS: servidor publicado em ${origin} (${calls} chamadas, ${Date.now() - started} ms).`);

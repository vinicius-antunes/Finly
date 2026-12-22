/** Local sync server for the browser suite: node tests/sync_local_server.mjs. Prints its port. */
import { createServer } from "node:http";
import { client, database, dump } from "./fixtures/sync-server.mjs";

const db = database();
let ahead = 0;
createServer(async (request, response) => {
  const url = new URL(request.url, "http://local");
  // Controls of the test, outside /api: what the server keeps and the clock.
  if (url.pathname === "/dump") return response.end(dump(db));
  if (url.pathname === "/advance") { ahead += Number(url.searchParams.get("ms")); return response.end("ok"); }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { authorization, "x-finly-activation": code } = request.headers;
  const answer = await client(db, { now: Date.now() + ahead })(url.pathname.replace("/api/sync/", ""), {
    method: request.method,
    headers: { ...(authorization ? { Authorization: authorization } : {}), ...(code ? { "X-Finly-Activation": code } : {}) },
    ...(chunks.length ? { body: Buffer.concat(chunks).toString() } : {}),
  });
  response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()));
}).listen(0, "127.0.0.1", function () { console.log(this.address().port); });

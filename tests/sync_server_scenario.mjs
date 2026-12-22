/** Same scenario for the local check and for the published test project. Synthetic bytes only. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { FILE_PARTS_LIMIT, FILES_LIMIT, PART_LIMIT, PARTS_LIMIT } from "../server/sync/handler.ts";

const id = () => randomBytes(16).toString("base64url");
const secret = () => randomBytes(32).toString("base64url");

export async function syncServerScenario(send, activation) {
  const vault = id(), token = secret(), base = `vaults/${vault}`;
  const call = async (method, path, { body, auth = token, code } = {}) => {
    const response = await send(path, {
      method, body: body === undefined || typeof body === "string" ? body : JSON.stringify(body),
      headers: { ...(auth ? { Authorization: "Bearer " + auth } : {}), ...(code ? { "X-Finly-Activation": code } : {}) },
    });
    const text = await response.text();
    const json = response.headers.get("content-type")?.startsWith("application/json");
    return { status: response.status, body: json ? JSON.parse(text) : text, headers: response.headers };
  };
  const upload = async (parts) => {
    const name = id();
    for (const [index, data] of parts.entries())
      assert.equal((await call("PUT", `${base}/uploads/${name}/${index}`, { body: data })).status, 200);
    return name;
  };
  const commit = (name, parts, from, files) => call("POST", `${base}/versions`, { body: { upload: name, parts, base: from, files } });

  assert.equal((await call("POST", "vaults", { body: { vault }, code: "errado" })).status, 401, "código de ativação errado");
  assert.equal((await call("POST", "vaults", { body: { vault: "curto" }, code: activation })).status, 400);
  assert.equal((await call("POST", "vaults", { body: { vault }, code: activation })).status, 201);
  try {
    assert.equal((await call("POST", "vaults", { body: { vault }, code: activation })).status, 200, "repetir a criação confirma");
    assert.equal((await call("POST", "vaults", { body: { vault }, code: activation, auth: secret() })).status, 409);
    for (const auth of [undefined, secret()].map(value => value ?? "")) {
      assert.equal((await call("GET", base, { auth })).status, 401);
      assert.equal((await call("DELETE", base, { auth })).status, 401);
    }
    const empty = await call("GET", base);
    assert.deepEqual(empty.body, { version: 0, versions: [] });
    assert.equal(empty.headers.get("cache-control"), "no-store");

    // Two parts, read back exactly.
    const content = [randomBytes(PART_LIMIT * 3 / 4).toString("base64url"), randomBytes(300).toString("base64url")];
    const first = await upload(content);
    assert.equal((await commit(first, 3, 0)).status, 422, "envio incompleto não vira versão");
    assert.deepEqual((await commit(first, 2, 0)).body, { version: 1 });
    assert.deepEqual(await commit(first, 2, 0).then(({ status, body }) => [status, body.version]), [200, 1], "repetir confirma");
    for (const [index, data] of content.entries())
      assert.equal((await call("GET", `${base}/versions/1/${index}`)).body, data);
    assert.equal((await call("PUT", `${base}/uploads/${first}/0`, { body: "adulterado" })).status, 409, "versão salva não muda");
    assert.equal((await call("GET", `${base}/versions/1/0`)).body, content[0]);

    // Simultaneous uploads from the same base: exactly one enters, every round.
    let version = 1;
    for (let round = 0; round < 5; round++) {
      const names = await Promise.all(Array.from({ length: 4 }, (_, index) => upload([`rodada${round}aparelho${index}`])));
      const answers = await Promise.all(names.map(name => commit(name, 1, version)));
      const winners = answers.flatMap(({ status }, index) => status === 201 ? [index] : []);
      assert.equal(winners.length, 1, "só um envio simultâneo entra");
      for (const answer of answers.filter(({ status }) => status !== 201))
        assert.deepEqual([answer.status, answer.body], [409, { error: "conflict", version: version + 1 }]);
      version++;
      assert.equal((await call("GET", `${base}/versions/${version}/0`)).body, `rodada${round}aparelho${winners[0]}`);
      // The losers retry on top of the new version, one after the other.
      if (round === 0) for (const index of [0, 1, 2, 3].filter(value => value !== winners[0])) {
        assert.equal((await commit(names[index], 1, version)).status, 201);
        version++;
      }
    }
    assert.equal((await commit(await upload(["futuro"]), 1, version + 5)).status, 409, "versão que não existe");

    while (version < 13) assert.equal((await commit(await upload(["v" + version]), 1, version++)).status, 201);
    const history = (await call("GET", base)).body;
    assert.equal(history.version, version);
    assert.deepEqual(history.versions.map(row => row.version), Array.from({ length: 10 }, (_, index) => version - index));
    assert.equal((await call("GET", `${base}/versions/1/0`)).status, 404, "versão antiga sai");

    // Receipts: a version only enters with all of them complete, and they stay as sent.
    const file = id(), pieces = [randomBytes(PART_LIMIT * 3 / 4).toString("base64url"), randomBytes(90).toString("base64url")];
    const put = (part, body, options) => call("PUT", `${base}/files/${file}/${part}`, { body, ...options });
    assert.equal((await put(0, pieces[0], { auth: secret() })).status, 401);
    assert.equal((await put(0, pieces[0])).status, 200);
    const receipt = await upload(["com-comprovante"]);
    assert.deepEqual(await commit(receipt, 1, version, [[file, 2]]).then(({ status, body }) => [status, body.error]), [422, "missing-files"]);
    assert.equal((await put(1, pieces[1])).status, 200);
    assert.equal((await put(1, pieces[1])).status, 200, "repetir confirma");
    assert.deepEqual((await call("GET", `${base}/files`)).body, { files: [[file, 2]] });
    assert.equal((await commit(receipt, 1, version, [[file, 2]])).status, 201);
    for (const [index, data] of pieces.entries()) assert.equal((await call("GET", `${base}/files/${file}/${index}`)).body, data);
    assert.equal((await call("GET", `${base}/files/${file}/0`, { auth: secret() })).status, 401);
    assert.equal((await call("GET", `${base}/files/${id()}/0`)).status, 404);
    assert.equal((await put(FILE_PARTS_LIMIT, "abc")).status, 400);
    assert.equal((await put(0, "a".repeat(PART_LIMIT + 1))).status, 413);
    const full = await upload(["lista-cheia"]), many = Array.from({ length: FILES_LIMIT }, () => [id(), FILE_PARTS_LIMIT]);
    assert.equal((await commit(full, 1, version + 1, many)).status, 422, "a lista cheia cabe no pedido");
    for (const wrong of [[...many, [id(), 1]], [[file]], [["curto", 1]], [[file, 0]], "texto"])
      assert.notEqual((await commit(full, 1, version + 1, wrong)).status, 201);

    assert.equal((await call("PUT", `${base}/uploads/${id()}/0`, { body: "a".repeat(PART_LIMIT + 1) })).status, 413);
    assert.equal((await call("PUT", `${base}/uploads/${id()}/${PARTS_LIMIT}`, { body: "abc" })).status, 400);
    assert.equal((await call("PUT", `${base}/uploads/${id()}/0`, { body: "{\"valor\": 10}" })).status, 400, "texto fora do formato cifrado");
    assert.equal((await call("POST", base)).status, 405);
    assert.equal((await call("GET", "outra-coisa")).status, 404);
  } finally {
    assert.equal((await call("DELETE", base)).status, 200);
  }
  assert.equal((await call("GET", base)).status, 401, "cofre apagado");
}

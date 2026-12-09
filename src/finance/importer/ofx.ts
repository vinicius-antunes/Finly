import type { ImportedContent, OfxField, OfxStatement, Point } from "./contracts.ts";
import { decodeText } from "./format.ts";
import { ImportError, limits, type ReadBudget } from "./limits.ts";

const statementKinds = new Map<string, OfxStatement["kind"]>([
  ["STMTRS", "bank"], ["CCSTMTRS", "credit-card"], ["INVSTMTRS", "investment"],
]);
const identifiers = new Set(["FITID", "CORRECTFITID", "REVERSALFITID", "REFNUM", "SRVRTID", "CHECKNUM", "TRNUID"]);
const entities = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);
const balances = new Set(["LEDGERBAL", "AVAILBAL", "INVBAL", "BALANCE"]);
type Transaction = OfxStatement["transactions"][number];
type Frame = { tag: string; at: Point; raw: string; children: boolean; statement?: OfxStatement; transaction?: Transaction };

function valueOf(raw: string, xml: boolean) {
  const text = raw.trim();
  if (xml && /&(?!([#\w]+);)/.test(text)) throw new ImportError("invalid-file");
  return text.replace(/&([#\w]+);/g, (literal, entity: string) => {
    const predefined = entities.get(entity);
    if (predefined !== undefined) return predefined;
    const code = /^#x[\da-f]+$/i.test(entity) ? parseInt(entity.slice(2), 16)
      : /^#\d+$/.test(entity) ? Number(entity.slice(1)) : 0;
    if (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) return String.fromCodePoint(code);
    if (xml) throw new ImportError("unsafe-content");
    return literal;
  });
}

export function readOfx(bytes: Uint8Array, budget: ReadBudget): ImportedContent {
  const { text, encoding } = decodeText(bytes, budget, true);
  const root = /<OFX(?:\s|>)/i.exec(text);
  if (!root) throw new ImportError("signature-mismatch");
  const prefix = text.slice(0, root.index);
  if (/<!/i.test(prefix)) throw new ImportError("unsafe-content");
  const xml = /<\?xml\s|<\?OFX\s|^\s*OFXHEADER:\s*2\d\d/im.test(prefix) || !prefix.trim();
  const headerLines = prefix.replace(/<\?(?:xml|OFX)\b[\s\S]*?\?>/gi, part => part.replace(/[^\r\n]/g, " ")).split(/\r\n|\r|\n/);
  const fields: OfxField[] = [];
  const statements: OfxStatement[] = [];
  for (const [index, line] of headerLines.entries()) {
    if (!line.trim()) continue;
    const match = /^\s*([A-Z][A-Z\d]+):([^\r\n]*)$/i.exec(line);
    if (!match) throw new ImportError("invalid-file");
    const [, tag, raw] = match;
    budget.use(tag, raw);
    fields.push({ path: ["HEADER", tag.toUpperCase()], at: { row: index + 1, column: 1 }, raw, value: raw.trim() });
  }

  const stack: Frame[] = [];
  let offset = 0, line = 1, lineStart = 0, tags = 0, ended = false;
  function position(index: number): Point {
    while (offset < index) {
      const char = text[offset++];
      if (char === "\n" || (char === "\r" && text[offset] !== "\n")) { line++; lineStart = offset; }
    }
    return { row: line, column: index - lineStart + 1 };
  }

  function finish() {
    const node = stack.pop()!;
    if (node.children) {
      if (node.raw.trim()) throw new ImportError("invalid-file");
      return;
    }
    const path = [...stack.map(item => item.tag), node.tag];
    const value = valueOf(node.raw, xml);
    budget.use(node.raw, value, path.join("/"));
    const field = { path, at: node.at, raw: node.raw, value };
    if (node.transaction) {
      node.transaction.fields.push(field);
      if (identifiers.has(node.tag)) node.transaction.externalIds.push(field);
    } else if (node.statement) {
      node.statement.fields.push(field);
      if (path.some(tag => balances.has(tag))) node.statement.balances.push(field);
    } else fields.push(field);
  }

  function append(value: string) {
    const current = stack.at(-1);
    if (!current) {
      if (value.trim()) throw new ImportError("invalid-file");
    } else if (current.children) {
      if (value.trim()) throw new ImportError("invalid-file");
    } else {
      if (current.raw.length + value.length > limits.field) throw new ImportError("structure-limit");
      current.raw += value;
    }
  }

  let cursor = root.index;
  while (cursor < text.length) {
    const next = text.indexOf("<", cursor);
    append(text.slice(cursor, next < 0 ? text.length : next));
    if (next < 0) break;
    if (++tags > limits.ofxTags) throw new ImportError("structure-limit");
    if (text.startsWith("<!--", next)) {
      const end = text.indexOf("-->", next + 4);
      if (end < 0) throw new ImportError("invalid-file");
      cursor = end + 3;
      continue;
    }
    if (text.startsWith("<!", next) || text.startsWith("<?", next)) throw new ImportError("unsafe-content");
    const close = text.indexOf(">", next + 1);
    if (close < 0 || close - next > 1_024) throw new ImportError("invalid-file");
    const token = /^(\/?)([A-Z][A-Z\d_]*)(\s*(?:[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*')\s*)*)(\/?)$/i.exec(text.slice(next + 1, close));
    if (!token || ended) throw new ImportError("invalid-file");
    const [, closing, spelling, attributes, selfClosing] = token;
    const tag = spelling.toUpperCase();
    if (attributes.trim()) budget.warn({ code: "ofx-attributes-ignored", at: position(next) });
    let parent = stack.at(-1);
    if (!xml && parent && !parent.children && parent.raw.trim() && (!closing || parent.tag !== tag)) {
      finish();
      parent = stack.at(-1);
    }
    if (closing) {
      if (selfClosing || attributes.trim() || parent?.tag !== tag) throw new ImportError("invalid-file");
      finish();
      ended = !stack.length;
    } else {
      if (!parent && (tag !== "OFX" || selfClosing)) throw new ImportError("invalid-file");
      if (stack.length >= limits.ofxDepth) throw new ImportError("structure-limit");
      if (parent) {
        if (parent.raw.trim()) throw new ImportError("invalid-file");
        parent.raw = "";
        parent.children = true;
      }
      const at = position(next);
      const kind = statementKinds.get(tag);
      let statement = parent?.statement;
      let transaction = parent?.transaction;
      if (kind) {
        if (statement || statements.length >= limits.sheets) throw new ImportError("structure-limit");
        statement = { kind, at, fields: [], transactions: [], balances: [] };
        statements.push(statement);
      }
      const entry = (tag === "STMTTRN" && !transaction) ||
        (parent?.tag === "INVTRANLIST" && tag !== "DTSTART" && tag !== "DTEND");
      if (statement && entry) {
        if (transaction || statement.transactions.length >= limits.rows) throw new ImportError("structure-limit");
        transaction = { at, fields: [], externalIds: [] };
        statement.transactions.push(transaction);
      }
      stack.push({ tag, at, raw: "", children: false, statement, transaction });
      if (selfClosing) finish();
    }
    cursor = close + 1;
  }
  if (!ended || stack.length || !statements.length) throw new ImportError("invalid-file");
  return { format: "ofx", encoding, syntax: xml ? "xml" : "sgml", fields, statements };
}

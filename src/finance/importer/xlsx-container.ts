import { Inflate, zipSync } from "fflate";
import { ImportError, limits } from "./limits.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function expand(input: Uint8Array, size: number, method: number) {
  if (method === 0) {
    if (input.length !== size) throw new ImportError("invalid-file");
    return input;
  }
  const output = new Uint8Array(size);
  let offset = 0;
  const inflater = new Inflate(chunk => {
    if (offset + chunk.length > size) throw new ImportError("expanded-limit");
    output.set(chunk, offset);
    offset += chunk.length;
  });
  // Limit temporary output even if the header forges the expanded size.
  for (let i = 0; i < input.length; i += 512)
    inflater.push(input.subarray(i, i + 512), i + 512 >= input.length);
  if (offset !== size) throw new ImportError("invalid-file");
  return output;
}

function checkSheet(xml: string, countCell: () => void) {
  let columns = 0;
  for (const [tag] of xml.matchAll(/<(?:[\w.-]+:)?col(?=[\s/>])[^<>]*>/g)) {
    const min = Number(/\bmin\s*=\s*["'](\d+)["']/.exec(tag)?.[1]);
    const max = Number(/\bmax\s*=\s*["'](\d+)["']/.exec(tag)?.[1]);
    if (!(min >= 1 && min <= max && max <= limits.columns)) throw new ImportError("structure-limit");
    columns += max - min + 1;
    if (columns > limits.columns * 4) throw new ImportError("structure-limit");
  }
  // Hyperlink ranges can cause the workbook library to materialize empty cells.
  xml = xml.replace(/<(?:[\w.-]+:)?hyperlink(?=[\s/>])[^<>]*>/g, "");
  const cells = /<(\/?)(?:[\w.-]+:)?c(?=[\s/>])([^<>]*)>/g;
  const changes: { start: number; end: number; opening: string }[] = [];
  let current: RegExpMatchArray | undefined;
  for (const tag of xml.matchAll(cells)) {
    const [opening, closing, attributes] = tag;
    if (!closing) {
      if (current) throw new ImportError("invalid-file");
      countCell();
      if (!opening.endsWith("/>")) current = tag;
      continue;
    }
    if (!current || attributes.trim()) throw new ImportError("invalid-file");
    const start = current.index!;
    const end = start + current[0].length;
    const body = xml.slice(end, tag.index);
    const cache = /<(?:[\w.-]+:)?v(?:\s[^<>]*)?>([^<]*)<\//.exec(body);
    const stringResult = /\s+t\s*=\s*(?:"str"|'str')/.test(current[0]);
    if (/<(?:[\w.-]+:)?f(?=[\s/>])/.test(body) && (!cache || (!stringResult && !cache[1].trim()))) {
      // SheetJS substitutes zero for an untyped formula without a cache.
      // An explicit numeric type makes it retain the missing value instead.
      const untyped = current[0].replace(/\s+t\s*=\s*(?:"[^"]*"|'[^']*')/, "");
      changes.push({ start, end, opening: untyped.slice(0, -1) + ' t="n">' });
    }
    current = undefined;
  }
  if (current) throw new ImportError("invalid-file");
  if (!changes.length) return xml;
  let cursor = 0;
  const segments = [];
  for (const { start, end, opening } of changes) {
    segments.push(xml.slice(cursor, start), opening);
    cursor = end;
  }
  segments.push(xml.slice(cursor));
  return segments.join("");
}

/**
 * OpenDocument repeats a cell or row with a count instead of writing it again. Empty repeats are harmless, but
 * repeated content multiplies: every cell with a value counts as many times as it is repeated.
 */
function checkOdsContent(xml: string, countCell: (times: number) => void) {
  let tables = 0;
  for (const _table of xml.matchAll(/<table:table(?=[\s>])/g)) if (++tables > limits.sheets) throw new ImportError("structure-limit");
  const repeated = (tag: string, name: string) => {
    const value = new RegExp("\\b" + name + "\\s*=\\s*[\"'](\\d+)[\"']").exec(tag)?.[1];
    return value === undefined ? 1 : Number(value);
  };
  for (const row of xml.matchAll(/<table:table-row(?=[\s>/])([^<>]*?)(\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
    const rows = repeated(row[1], "table:number-rows-repeated");
    let cells = 0;
    for (const cell of (row[3] ?? "").matchAll(/<table:(?:covered-)?table-cell(?=[\s>/])([^<>]*?)(\/?)>/g))
      if (!cell[2] || /office:value-type/.test(cell[1])) cells += repeated(cell[1], "table:number-columns-repeated");
    if (cells) countCell(rows * cells);
  }
}

/** Rebuild from verified parts so the workbook reader never inflates untrusted entries. */
export function checkedWorkbookZip(bytes: Uint8Array, kind: "xlsx" | "ods" = "xlsx") {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => header.getUint16(at, true);
  const u32 = (at: number) => header.getUint32(at, true);
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65_535);
  while (end >= earliest && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < earliest || u16(end + 4) || u16(end + 6)) throw new ImportError("invalid-file");
  const count = u16(end + 10), start = u32(end + 16);
  if (!count || count > limits.zipEntries) throw new ImportError("structure-limit");
  if (count !== u16(end + 8) || start + u32(end + 12) !== end) throw new ImportError("invalid-file");

  const decoder = new TextDecoder("utf-8", { fatal: true });
  const encoder = new TextEncoder();
  const ranges: { start: number; end: number }[] = [];
  const names = new Set<string>();
  const parts: Record<string, Uint8Array> = Object.create(null);
  let total = 0, pos = start, partCells = 0, partRows = 0, worksheets = 0, workbookType = false;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw new ImportError("invalid-file");
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
    const compressed = u32(pos + 20), size = u32(pos + 24);
    const nameEnd = pos + 46 + u16(pos + 28);
    const next = nameEnd + u16(pos + 30) + u16(pos + 32);
    const local = u32(pos + 42);
    if (next > end || u16(pos + 34) || local + 30 > start || u32(local) !== 0x04034b50 ||
      u16(local + 6) !== flags || u16(local + 8) !== method) throw new ImportError("invalid-file");
    if (flags & ~0x080e || (method !== 0 && method !== 8)) throw new ImportError("unsafe-content");
    const name = decoder.decode(bytes.subarray(pos + 46, nameEnd));
    const segments = name.split("/");
    if (!name || name.length > 512 || /[\\:\u0000-\u001f]/.test(name) ||
      segments.some((segment, index) => /^(?:\.{1,2}|__proto__|prototype|constructor)$/i.test(segment) ||
        (!segment && index !== segments.length - 1)) ||
      names.has(name.toLowerCase())) throw new ImportError("unsafe-content");
    names.add(name.toLowerCase());
    const localNameEnd = local + 30 + u16(local + 26);
    const dataStart = localNameEnd + u16(local + 28), dataEnd = dataStart + compressed;
    if (dataEnd > start || decoder.decode(bytes.subarray(local + 30, localNameEnd)) !== name ||
      ranges.some(range => local < range.end && dataEnd > range.start)) throw new ImportError("invalid-file");
    if (!(flags & 8) && (u32(local + 14) !== crc || u32(local + 18) !== compressed || u32(local + 22) !== size))
      throw new ImportError("invalid-file");
    ranges.push({ start: local, end: dataEnd });
    total += size;
    if (total > limits.expandedBytes) throw new ImportError("expanded-limit");
    let part = expand(bytes.subarray(dataStart, dataEnd), size, method);
    if (crc32(part) !== crc) throw new ImportError("invalid-file");
    if (/\.(xml|rels)$/i.test(name)) {
      const wide = (part[0] === 0xff && part[1] === 0xfe) || (part[0] === 0x3c && part[1] === 0) ? "utf-16le"
        : (part[0] === 0xfe && part[1] === 0xff) || (part[0] === 0 && part[1] === 0x3c) ? "utf-16be" : undefined;
      const xml = (wide ? new TextDecoder(wide, { fatal: true }) : decoder).decode(part);
      if (/\u0000|<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new ImportError("unsafe-content");
      if (kind === "ods" && name === "content.xml") checkOdsContent(xml, times => {
        partCells += times;
        if (partCells > limits.cells) throw new ImportError("structure-limit");
      });
      if (kind === "xlsx" && name === "[Content_Types].xml")
        workbookType = /["']application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet\.main\+xml["']/.test(xml);
      let normalized = xml;
      if (/<(?:[\w.-]+:)?worksheet(?=[\s>])/.test(xml)) {
        if (++worksheets > limits.sheets) throw new ImportError("structure-limit");
        for (const _row of xml.matchAll(/<(?:[\w.-]+:)?row(?=[\s/>])/g))
          if (++partRows > limits.cells) throw new ImportError("structure-limit");
        normalized = checkSheet(xml, () => {
          if (++partCells > limits.cells) throw new ImportError("structure-limit");
        });
      }
      if (wide) normalized = normalized.replace(/^(<\?xml\s[^>]*?encoding\s*=\s*)["'][^"']*["']/i, '$1"UTF-8"');
      if (wide || normalized !== xml) {
        part = encoder.encode(normalized);
        total += Math.max(0, part.length - size);
        if (total > limits.expandedBytes) throw new ImportError("expanded-limit");
      }
    }
    if (kind === "ods" && name === "mimetype") workbookType = new TextDecoder().decode(part) === "application/vnd.oasis.opendocument.spreadsheet";
    if (!name.endsWith("/")) parts[name] = part;
    pos = next;
  }
  if (pos !== end || !workbookType || !parts[kind === "xlsx" ? "_rels/.rels" : "content.xml"])
    throw new ImportError("signature-mismatch");
  return zipSync(parts, { level: 0 });
}

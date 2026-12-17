import type { Encoding, ImportFormat } from "./contracts.ts";
import { ImportError, type ReadBudget } from "./limits.ts";

const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

export function identifyFormat(name: string, bytes: Uint8Array): ImportFormat {
  if (!bytes.length) throw new ImportError("empty-file");
  const dot = name.lastIndexOf(".");
  const extension = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  const compound = ole.every((byte, index) => bytes[index] === byte);
  if (extension === "xlsx" || extension === "xls" || extension === "ods") {
    if (extension === "xls" ? !compound : !zip) throw new ImportError("signature-mismatch");
    return extension;
  }
  if (extension !== "csv" && extension !== "ofx") throw new ImportError("unsupported-format");
  if (zip || compound) throw new ImportError("signature-mismatch");
  return extension;
}

export function decodeText(bytes: Uint8Array, budget: ReadBudget, ofx = false): { text: string; encoding: Encoding } {
  const prefix = new TextDecoder("windows-1252").decode(bytes.subarray(0, 2048));
  const declaration = ofx
    ? (/^CHARSET:[ \t]*([^\s]+)/im.exec(prefix)?.[1] ??
      /<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)/i.exec(prefix)?.[1])?.toLowerCase()
    : undefined;
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be"
    : bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? "utf-8" : undefined;
  const legacy = declaration && /^(1252|cp1252|windows-1252|latin1|iso-8859-1)$/.test(declaration);
  if (!bom && declaration && !legacy && !/^(utf-8|utf8|us-ascii|ascii|none|65001)$/.test(declaration))
    throw new ImportError("invalid-file");
  let encoding: Encoding = bom ?? (legacy ? "windows-1252" : "utf-8");
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    if (bom || encoding !== "utf-8") throw new ImportError("invalid-file");
    encoding = "windows-1252";
    text = new TextDecoder(encoding).decode(bytes);
    budget.warn({ code: "encoding-ambiguous" });
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw new ImportError("signature-mismatch");
  if (!text.trim()) throw new ImportError("empty-file");
  return { text, encoding };
}

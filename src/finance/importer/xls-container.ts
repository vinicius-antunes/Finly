import { ImportError, limits } from "./limits.ts";

function checkLinks(links: number[], capacity: number) {
  const seen = new Uint8Array(capacity);
  for (let start = 0; start < capacity; start++) {
    let index = start;
    const path: number[] = [];
    while (index >= 0 && !seen[index]) {
      seen[index] = 1;
      path.push(index);
      index = links[index];
    }
    if (index >= 0 && seen[index] === 1) throw new ImportError("invalid-file");
    for (const node of path) seen[node] = 2;
  }
}

function mappedLinks(values: number[], capacity: number) {
  if (values.length < capacity) throw new ImportError("invalid-file");
  const links = values.slice(0, capacity);
  if (links.some(value => value < -4 || value >= capacity)) throw new ImportError("invalid-file");
  checkLinks(links, capacity);
  return links;
}

function chain(links: number[], head: number, maximum: number) {
  const sectors: number[] = [];
  let index = head;
  while (index >= 0) {
    if (index >= links.length || sectors.length >= maximum) throw new ImportError("invalid-file");
    sectors.push(index);
    index = links[index];
  }
  if (index !== -2) throw new ImportError("invalid-file");
  return sectors;
}

/** Bound CFB pointers and detect cycles before the BIFF reader follows them. */
export function checkXlsContainer(bytes: Uint8Array) {
  if (bytes.length < 512) throw new ImportError("invalid-file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const i32 = (at: number) => view.getInt32(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const version = view.getUint16(26, true), shift = view.getUint16(30, true);
  if (!(version === 3 && shift === 9 || version === 4 && shift === 12) ||
    view.getUint16(28, true) !== 0xfffe || view.getUint16(32, true) !== 6 || u32(56) !== 4096)
    throw new ImportError("invalid-file");
  const sectorSize = 2 ** shift, sectors = bytes.length / sectorSize - 1;
  if (!Number.isInteger(sectors) || sectors < 2) throw new ImportError("invalid-file");
  const sectorOffset = (index: number) => {
    if (index < 0 || index >= sectors) throw new ImportError("invalid-file");
    return (index + 1) * sectorSize;
  };

  const fatCount = u32(44), difatCount = u32(72);
  if (!fatCount || fatCount > Math.ceil(sectors / (sectorSize / 4)) || difatCount > 32)
    throw new ImportError("invalid-file");
  const fat: number[] = [];
  let padding = false;
  function addFat(value: number) {
    if (value < 0) padding = true;
    else if (padding) throw new ImportError("invalid-file");
    else fat.push(value);
  }
  for (let offset = 76; offset < 512; offset += 4) addFat(i32(offset));
  const difat = new Set<number>();
  let next = i32(68);
  for (let index = 0; index < difatCount; index++) {
    if (difat.has(next)) throw new ImportError("invalid-file");
    difat.add(next);
    const offset = sectorOffset(next);
    for (let slot = offset; slot < offset + sectorSize - 4; slot += 4) addFat(i32(slot));
    next = i32(offset + sectorSize - 4);
  }
  if ((next !== -2 && next !== -1) || fat.length !== fatCount || new Set(fat).size !== fatCount)
    throw new ImportError("invalid-file");
  const table = (list: number[]) => list.flatMap(index => {
    const offset = sectorOffset(index);
    return Array.from({ length: sectorSize / 4 }, (_, slot) => i32(offset + 4 * slot));
  });
  const links = mappedLinks(table(fat), sectors);
  const directory = chain(links, i32(48), Math.ceil(512 * 128 / sectorSize)).flatMap(index => {
    const offset = sectorOffset(index);
    return Array.from({ length: sectorSize / 128 }, (_, slot) => offset + 128 * slot);
  });
  if (!directory.length || bytes[directory[0] + 66] !== 5) throw new ImportError("invalid-file");

  const streamSize = (offset: number) => {
    const size = u32(offset + 120);
    if (u32(offset + 124) || size > bytes.length) throw new ImportError("expanded-limit");
    return size;
  };
  const miniSectors = Math.ceil(streamSize(directory[0]) / 64);
  const miniFat = chain(links, i32(60), u32(64));
  if (miniFat.length !== u32(64)) throw new ImportError("invalid-file");
  const miniLinks = mappedLinks(table(miniFat), miniSectors);
  const decoder = new TextDecoder("utf-16le", { fatal: true });
  const visited = new Set<number>();
  const pending = [{ index: 0, depth: 0 }];
  let workbook = false, total = 0;
  while (pending.length) {
    const { index, depth } = pending.pop()!;
    if (index === -1) continue;
    const offset = directory[index];
    if (offset === undefined || visited.has(index) || depth > 32) throw new ImportError("invalid-file");
    visited.add(index);
    const type = bytes[offset + 66];
    if (type !== 1 && type !== 2 && type !== 5) throw new ImportError("invalid-file");
    if ((type === 2 && i32(offset + 76) !== -1) ||
      (type === 5 && (index !== 0 || i32(offset + 68) !== -1 || i32(offset + 72) !== -1)))
      throw new ImportError("invalid-file");
    const nameBytes = view.getUint16(offset + 64, true);
    if (nameBytes < 2 || nameBytes > 64 || nameBytes % 2) throw new ImportError("invalid-file");
    const name = decoder.decode(bytes.subarray(offset, offset + nameBytes - 2));
    if (/^(?:__proto__|prototype|constructor)$/i.test(name)) throw new ImportError("unsafe-content");
    const size = streamSize(offset);
    if (type === 1) {
      if (size !== 0) throw new ImportError("invalid-file");
    } else {
      total += size;
      if (total > limits.expandedBytes) throw new ImportError("expanded-limit");
      const mini = type === 2 && size < 4096;
      const expected = Math.ceil(size / (mini ? 64 : sectorSize));
      if (size && chain(mini ? miniLinks : links, i32(offset + 116), expected).length !== expected)
        throw new ImportError("invalid-file");
      if (type === 2 && /^(Workbook|Book)$/i.test(name)) workbook = true;
    }
    for (const pointer of [68, 72, 76]) pending.push({ index: i32(offset + pointer), depth: depth + 1 });
  }
  // The CFB reader also walks unreachable directory entries.
  if (directory.some((offset, index) => !visited.has(index) && (bytes[offset + 66] !== 0 || u32(offset + 120) !== 0 ||
    [68, 72, 76].some(pointer => ![-1, 0].includes(i32(offset + pointer))))))
    throw new ImportError("invalid-file");
  if (!workbook) throw new ImportError("signature-mismatch");
}

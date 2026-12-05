/**
 * A QR code, written here rather than installed.
 *
 * This project has two dependencies - the Anthropic SDK and express - and
 * hand-writes everything else it needs, from Damerau-Levenshtein to its own
 * CSV reader. A QR encoder is about four hundred lines of arithmetic that has
 * not changed since 2006, and a sticker on a restaurant counter is a bad
 * place to find out that a transitive dependency has been republished.
 *
 * It is ISO/IEC 18004 byte mode at error correction level M, versions 1 to
 * 10. That is 216 bytes at the top, against the 45-character URL this is for,
 * so the tables stop at 10 and say so rather than pretending to a range they
 * have never been run at.
 *
 * WHY LEVEL M. The four levels recover roughly 7%, 15%, 25% and 30% of the
 * code. M is what a printed code is normally made at: a counter sticker gets
 * fingerprints and a coffee ring, not a logo stamped through the middle of
 * it, and the next level up costs modules, which costs scanning distance for
 * the same printed size. If these ever go on a vehicle or get a logo on top,
 * Q is one constant away.
 *
 * HOW IT IS PROVED. `decodeQr` below reads a matrix back - undoes the mask,
 * de-interleaves the blocks, checks the Reed-Solomon syndromes are zero and
 * returns the bytes - and the suite round-trips every code the shop prints.
 * That catches a fault in placement, masking, interleaving or the arithmetic.
 *
 * It CANNOT catch a wrong constant that both halves share: if the alignment
 * pattern positions were wrong, data would be placed and read back around the
 * same wrong patterns and round-trip perfectly while being unscannable. So
 * the tables are checked a second way - the format and version bit strings
 * are COMPUTED from their BCH generators rather than transcribed, the
 * capacity table is checked against itself (data + error correction must
 * equal the version's total codewords, which is an independent number), and a
 * rendered code was scanned by a real decoder outside this process. The
 * manual records that scan.
 */

/* ------------------------------------------------------------------ tables */

/**
 * Total codewords per version, and the level M block structure.
 *
 * `ec` is error correction codewords PER BLOCK, not per code. `g1`/`d1` are
 * the first group's block count and data codewords per block; `g2`/`d2` the
 * second group's, which most versions do not have. A version whose blocks are
 * not all the same length is why the interleave exists at all.
 */
type Spec = { total: number; ec: number; g1: number; d1: number; g2: number; d2: number };

const SPECS: Record<number, Spec> = {
  1: { total: 26, ec: 10, g1: 1, d1: 16, g2: 0, d2: 0 },
  2: { total: 44, ec: 16, g1: 1, d1: 28, g2: 0, d2: 0 },
  3: { total: 70, ec: 26, g1: 1, d1: 44, g2: 0, d2: 0 },
  4: { total: 100, ec: 18, g1: 2, d1: 32, g2: 0, d2: 0 },
  5: { total: 134, ec: 24, g1: 2, d1: 43, g2: 0, d2: 0 },
  6: { total: 172, ec: 16, g1: 4, d1: 27, g2: 0, d2: 0 },
  7: { total: 196, ec: 18, g1: 4, d1: 31, g2: 0, d2: 0 },
  8: { total: 242, ec: 22, g1: 2, d1: 38, g2: 2, d2: 39 },
  9: { total: 292, ec: 22, g1: 3, d1: 36, g2: 2, d2: 37 },
  10: { total: 346, ec: 26, g1: 4, d1: 43, g2: 1, d2: 44 },
};

/** Centres of the alignment patterns, by version. Version 1 has none. */
const ALIGN: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

/**
 * Bits of padding after the last codeword, by version.
 *
 * The data region of some versions is not a whole number of codewords, and
 * the leftovers are written as zeros. Getting this wrong misplaces nothing -
 * the remainder sits past the last codeword - but leaving the modules unset
 * would leave them light, which is a different code from the one the mask
 * penalty was scored on.
 */
const REMAINDER: Record<number, number> = {
  1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0,
};

/** Data codewords a version holds at level M: the capacity this picks from. */
function dataCodewords(version: number): number {
  const s = SPECS[version]!;
  return s.g1 * s.d1 + s.g2 * s.d2;
}

export const MAX_VERSION = 10;

/* -------------------------------------------------------------- GF(256) */

/**
 * The field Reed-Solomon works in, built once.
 *
 * 0x11D is the primitive polynomial QR uses. `EXP` and `LOG` turn
 * multiplication into addition of exponents, which is the whole trick: a
 * product is `EXP[LOG[a] + LOG[b]]` and needs no multiply at all.
 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255]!;
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

/** The generator polynomial for `n` error correction codewords. */
function generator(n: number): number[] {
  let poly = [1];
  for (let i = 0; i < n; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ gfMul(poly[j]!, EXP[i]!);
      next[j + 1] = (next[j + 1] ?? 0) ^ poly[j]!;
    }
    poly = next;
  }
  // DESCENDING, highest degree first, because that is the order the division
  // below walks it in. It is built the other way up - index is degree, since
  // shifting to a higher index multiplies by x - and returning it as built
  // produced a polynomial whose leading 1 was at the END. The division then
  // paired every coefficient with the wrong term and every code it made was
  // unreadable, with no symptom but a failed check byte. Caught by the
  // published version 1 vector the suite holds, which is the whole reason
  // that vector is there: a round-trip test would have agreed with itself.
  return poly.reverse();
}

/** The error correction codewords for one block. */
function remainderOf(data: number[], ecCount: number): number[] {
  const gen = generator(ecCount);
  const out = new Array<number>(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ out[0]!;
    out.shift();
    out.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i += 1) {
        out[i] = out[i]! ^ gfMul(gen[i + 1]!, factor);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------ BCH codes */

/**
 * Format and version information, COMPUTED rather than transcribed.
 *
 * Both are BCH codes, and both appear in every published QR table as a column
 * of bit strings. Copying thirty-six of those by hand is a transcription
 * error waiting to happen, and an error in either one is invisible to a
 * round-trip test that reads the same wrong bits back. The generators are two
 * numbers each, so they are computed.
 */
function bch(value: number, bits: number, generatorPoly: number, genBits: number): number {
  let v = value << (genBits - 1);
  while (bitLength(v) >= genBits) v ^= generatorPoly << (bitLength(v) - genBits);
  return ((value << (genBits - 1)) | v) & ((1 << bits) - 1);
}

function bitLength(v: number): number {
  let n = 0;
  while (v !== 0) {
    n += 1;
    v >>>= 1;
  }
  return n;
}

/** 15 bits: two bits of EC level, three of mask, ten of BCH, masked by 0x5412. */
function formatBits(ecLevel: number, mask: number): number {
  return bch((ecLevel << 3) | mask, 15, 0x537, 11) ^ 0x5412;
}

/** 18 bits: six of version, twelve of BCH. Only versions 7 and up carry it. */
function versionBits(version: number): number {
  return bch(version, 18, 0x1f25, 13);
}

/** Level M, as the two bits the format information holds for it. */
const EC_LEVEL_M = 0b00;

/* ------------------------------------------------------------- the matrix */

/** A module that is part of the code's structure rather than its data. */
type Grid = { size: number; on: Uint8Array; fixed: Uint8Array };

function grid(size: number): Grid {
  return { size, on: new Uint8Array(size * size), fixed: new Uint8Array(size * size) };
}

function set(g: Grid, x: number, y: number, dark: boolean, structural: boolean): void {
  g.on[y * g.size + x] = dark ? 1 : 0;
  if (structural) g.fixed[y * g.size + x] = 1;
}

function get(g: Grid, x: number, y: number): boolean {
  return g.on[y * g.size + x] === 1;
}

function isFixed(g: Grid, x: number, y: number): boolean {
  return g.fixed[y * g.size + x] === 1;
}

/** The three big squares, their separators, the timing lines and the alignment rings. */
function layStructure(g: Grid, version: number): void {
  const n = g.size;

  const finder = (ox: number, oy: number): void => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const x = ox + dx;
        const y = oy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        set(g, x, y, ring !== 2 && ring <= 3, true);
      }
    }
  };
  finder(0, 0);
  finder(n - 7, 0);
  finder(0, n - 7);

  // The timing lines, row 6 and column 6, alternating from the finders.
  for (let i = 8; i < n - 8; i += 1) {
    const dark = i % 2 === 0;
    set(g, i, 6, dark, true);
    set(g, 6, i, dark, true);
  }

  // The alignment rings, at every pairing of the version's centres except the
  // three that would sit on a finder pattern.
  const centres = ALIGN[version]!;
  for (const cy of centres) {
    for (const cx of centres) {
      const onFinder =
        (cx === 6 && cy === 6) ||
        (cx === 6 && cy === n - 7) ||
        (cx === n - 7 && cy === 6);
      if (onFinder) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const ring = Math.max(Math.abs(dx), Math.abs(dy));
          set(g, cx + dx, cy + dy, ring !== 1, true);
        }
      }
    }
  }

  // The format strips are reserved now and written once the mask is chosen.
  //
  // The second copy is EIGHT modules along row 8 and SEVEN up column 8 -
  // fifteen bits, split so that a code with one corner torn off still reads.
  // Reserving eight up the column instead of seven swallows (8, n-8), which
  // is not format information at all but the lone dark module below; it was
  // written first and then quietly cleared by this loop.
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      set(g, i, 8, false, true);
      set(g, 8, i, false, true);
    }
  }
  for (let i = 0; i < 8; i += 1) set(g, n - 1 - i, 8, false, true);
  for (let i = 0; i < 7; i += 1) set(g, 8, n - 1 - i, false, true);

  // The lone dark module, which sits just above that strip and belongs to no
  // pattern. After the reservations, so nothing can clear it again.
  set(g, 8, n - 8, true, true);

  // The version information, on versions 7 and up: two blocks of eighteen.
  //
  // THE TWO ARE NOT THE SAME SHAPE, and writing them as though they were is
  // the bug this comment is for. The top-right block is THREE wide and SIX
  // tall, just left of that finder's separator; the bottom-left one is SIX
  // wide and THREE tall, just above its own. Transposed, both blocks ran into
  // the finder patterns beside them - so only nine modules of each were new,
  // the data region came out eighteen modules too large, and every code from
  // version 7 up was wrong. Caught by the length check in `encodeQr`, which
  // is there precisely because nothing else would have noticed: the real
  // link is a version 4 code and never goes near this.
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      set(g, n - 11 + (i % 3), Math.floor(i / 3), false, true);
      set(g, Math.floor(i / 3), n - 11 + (i % 3), false, true);
    }
  }
}

function writeFormat(g: Grid, mask: number): void {
  const n = g.size;
  const bits = formatBits(EC_LEVEL_M, mask);
  for (let i = 0; i < 15; i += 1) {
    const dark = ((bits >> i) & 1) === 1;
    // The copy beside the top-left finder, running up the column then along
    // the row, with column and row 6 skipped for the timing lines.
    if (i < 6) set(g, 8, i, dark, true);
    else if (i < 8) set(g, 8, i + 1, dark, true);
    else if (i === 8) set(g, 7, 8, dark, true);
    else set(g, 14 - i, 8, dark, true);
    // And the split copy, so a code with one corner torn off still reads.
    if (i < 8) set(g, n - 1 - i, 8, dark, true);
    else set(g, 8, n - 15 + i, dark, true);
  }
}

function writeVersion(g: Grid, version: number): void {
  if (version < 7) return;
  const n = g.size;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >> i) & 1) === 1;
    // The same two shapes as the reservation above, and for the same reason.
    set(g, n - 11 + (i % 3), Math.floor(i / 3), dark, true);
    set(g, Math.floor(i / 3), n - 11 + (i % 3), dark, true);
  }
}

/**
 * Every module of the data region, in the order the standard writes them.
 *
 * Two-module columns, right to left, running up and then down alternately,
 * with the timing column skipped entirely - and the structural modules left
 * out, which is why this is computed from the grid rather than from a
 * formula.
 */
function dataPath(g: Grid): { x: number; y: number }[] {
  const n = g.size;
  const path: { x: number; y: number }[] = [];
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    const col = right <= 6 ? right - 1 : right;
    for (let step = 0; step < n; step += 1) {
      const y = upward ? n - 1 - step : step;
      for (const x of [col, col - 1]) {
        if (x < 0) continue;
        if (isFixed(g, x, y)) continue;
        path.push({ x, y });
      }
    }
    upward = !upward;
  }
  return path;
}

/** The eight masks, by the rule each one applies to a module's coordinates. */
function maskAt(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

/**
 * How bad a masked code looks to a scanner, by the standard's four rules.
 *
 * The point of masking is that a code with a long straight run, or a block of
 * one colour, or something that looks like a finder pattern in the middle of
 * the data, is harder to read. All eight masks are tried and the one that
 * scores lowest is kept.
 */
function penalty(g: Grid): number {
  const n = g.size;
  let score = 0;

  // Runs of five or more in a row or column.
  for (let i = 0; i < n; i += 1) {
    for (const line of [0, 1]) {
      let run = 1;
      let prev = line === 0 ? get(g, 0, i) : get(g, i, 0);
      for (let j = 1; j < n; j += 1) {
        const cur = line === 0 ? get(g, j, i) : get(g, i, j);
        if (cur === prev) {
          run += 1;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
          prev = cur;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
  }

  // Two-by-two blocks of one colour.
  for (let y = 0; y < n - 1; y += 1) {
    for (let x = 0; x < n - 1; x += 1) {
      const a = get(g, x, y);
      if (a === get(g, x + 1, y) && a === get(g, x, y + 1) && a === get(g, x + 1, y + 1)) {
        score += 3;
      }
    }
  }

  // The finder-like 1:1:3:1:1 run, with four light modules on either side.
  const PATTERN = [true, false, true, true, true, false, true];
  const looksLikeFinder = (at: (k: number) => boolean | null): number => {
    let hits = 0;
    for (let start = 0; start + 7 <= n; start += 1) {
      let same = true;
      for (let k = 0; k < 7; k += 1) {
        if (at(start + k) !== PATTERN[k]) { same = false; break; }
      }
      if (!same) continue;
      let clearBefore = true;
      let clearAfter = true;
      for (let k = 1; k <= 4; k += 1) {
        const before = at(start - k);
        const after = at(start + 6 + k);
        if (before === true) clearBefore = false;
        if (after === true) clearAfter = false;
      }
      if (clearBefore || clearAfter) hits += 1;
    }
    return hits * 40;
  };
  for (let i = 0; i < n; i += 1) {
    score += looksLikeFinder((k) => (k < 0 || k >= n ? null : get(g, k, i)));
    score += looksLikeFinder((k) => (k < 0 || k >= n ? null : get(g, i, k)));
  }

  // How far from half dark the whole code is, in steps of five per cent.
  let dark = 0;
  for (let i = 0; i < n * n; i += 1) if (g.on[i] === 1) dark += 1;
  const percent = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}

/* ----------------------------------------------------------------- encode */

export type Qr = {
  /** Modules per side, not counting the quiet zone. */
  size: number;
  /** `true` is dark. Indexed `[y][x]`, so a row prints as a row. */
  modules: boolean[][];
  version: number;
  mask: number;
  /** What was encoded, for anything that wants to say so. */
  text: string;
};

/**
 * The bit stream: mode, length, the bytes, a terminator and the pad pattern.
 *
 * Byte mode only. The alphanumeric mode would pack a short uppercase URL into
 * fewer bits, but it has no lowercase and no slash-colon pair worth the
 * second code path, and the saving does not change the version this picks.
 */
function bitStream(bytes: number[], version: number): number[] {
  const capacity = dataCodewords(version) * 8;
  const bits: number[] = [];
  const push = (value: number, count: number): void => {
    for (let i = count - 1; i >= 0; i -= 1) bits.push((value >> i) & 1);
  };

  push(0b0100, 4);
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);

  // The terminator, as much of it as fits.
  for (let i = 0; i < 4 && bits.length < capacity; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  // And the pad codewords, which alternate for a reason: a long run of one
  // byte would score badly on the mask penalty above.
  const PAD = [0xec, 0x11];
  let p = 0;
  while (bits.length < capacity) {
    push(PAD[p % 2]!, 8);
    p += 1;
  }

  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j]!;
    words.push(b);
  }
  return words;
}

/** The blocks a version splits its data into, each with its own check bytes. */
function blocksOf(words: number[], version: number): { data: number[]; ec: number[] }[] {
  const s = SPECS[version]!;
  const out: { data: number[]; ec: number[] }[] = [];
  let at = 0;
  for (const [count, size] of [[s.g1, s.d1], [s.g2, s.d2]] as [number, number][]) {
    for (let i = 0; i < count; i += 1) {
      const data = words.slice(at, at + size);
      at += size;
      out.push({ data, ec: remainderOf(data, s.ec) });
    }
  }
  return out;
}

/**
 * Data and check bytes, interleaved across the blocks.
 *
 * One byte from each block in turn, then the next, so that a scuff across the
 * printed code damages a little of every block rather than destroying one of
 * them. Blocks of unequal length simply run out, which is what the length
 * test is for.
 */
function interleave(blocks: { data: number[]; ec: number[] }[]): number[] {
  const out: number[] = [];
  const longest = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < longest; i += 1) {
    for (const b of blocks) if (i < b.data.length) out.push(b.data[i]!);
  }
  const ecLength = blocks[0]!.ec.length;
  for (let i = 0; i < ecLength; i += 1) {
    for (const b of blocks) out.push(b.ec[i]!);
  }
  return out;
}

/** The smallest version that holds this many bytes at level M. */
function versionFor(byteCount: number): number {
  for (let v = 1; v <= MAX_VERSION; v += 1) {
    const header = 4 + (v <= 9 ? 8 : 16);
    if (byteCount * 8 + header <= dataCodewords(v) * 8) return v;
  }
  // The byte capacity, not the codeword count: the mode indicator and the
  // length field come out of the same codewords, so a version 10 code holds
  // 216 codewords and 213 bytes. Saying 216 here sent me looking for an
  // off-by-one in the tables that was never there.
  const most = Math.floor((dataCodewords(MAX_VERSION) * 8 - (4 + 16)) / 8);
  throw new Error(
    `${byteCount} bytes is more than a version ${MAX_VERSION} code holds at level M ` +
      `(${most} bytes). Shorten the text, or extend the tables.`,
  );
}

export function encodeQr(text: string): Qr {
  const bytes = [...new TextEncoder().encode(text)];
  const version = versionFor(bytes.length);
  const stream = interleave(blocksOf(bitStream(bytes, version), version));

  const base = grid(17 + 4 * version);
  layStructure(base, version);
  const path = dataPath(base);

  // The remainder bits are part of the data region and are written light.
  const expected = stream.length * 8 + REMAINDER[version]!;
  if (path.length !== expected) {
    throw new Error(
      `version ${version}: the data region holds ${path.length} modules but the ` +
        `codewords and remainder need ${expected}. A table or a function pattern ` +
        `is wrong, and this check is the only thing that would say so.`,
    );
  }

  // Every mask is written out in full and scored, because the penalty is a
  // property of the finished code and not of the data.
  let best: { g: Grid; mask: number; score: number } | null = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const g = grid(base.size);
    g.on.set(base.on);
    g.fixed.set(base.fixed);
    for (let i = 0; i < path.length; i += 1) {
      const { x, y } = path[i]!;
      const bit = i < stream.length * 8 ? (stream[i >> 3]! >> (7 - (i & 7))) & 1 : 0;
      set(g, x, y, (bit === 1) !== maskAt(mask, x, y), false);
    }
    writeFormat(g, mask);
    writeVersion(g, version);
    const score = penalty(g);
    if (!best || score < best.score) best = { g, mask, score };
  }

  const chosen = best!;
  const modules: boolean[][] = [];
  for (let y = 0; y < chosen.g.size; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < chosen.g.size; x += 1) row.push(get(chosen.g, x, y));
    modules.push(row);
  }
  return { size: chosen.g.size, modules, version, mask: chosen.mask, text };
}

/* ----------------------------------------------------------------- decode */

/**
 * Reads a matrix back, to prove the encoder.
 *
 * Not used in production and deliberately kept beside the encoder: it undoes
 * the mask the format bits name, walks the same data path, de-interleaves the
 * blocks and checks every Reed-Solomon syndrome is zero before returning the
 * bytes. A fault in placement, masking, interleaving or the field arithmetic
 * shows up here as different text or a failed syndrome.
 *
 * What it cannot do is check a constant both halves share. See the note at
 * the top of this file for how those are checked instead.
 */
export function decodeQr(modules: boolean[][]): { text: string; version: number; mask: number } {
  const size = modules.length;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || !SPECS[version]) {
    throw new Error(`a ${size}-module code is not a version this reads`);
  }

  const g = grid(size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) set(g, x, y, modules[y]![x]!, false);
  }
  // The structure has to be laid again to know which modules are data, and it
  // is laid on a COPY so the real modules are not overwritten by it.
  const shape = grid(size);
  layStructure(shape, version);

  // Which mask, read off the format strip beside the top-left finder.
  let mask = -1;
  for (let m = 0; m < 8; m += 1) {
    const want = formatBits(EC_LEVEL_M, m);
    let same = true;
    for (let i = 0; i < 15; i += 1) {
      const dark = ((want >> i) & 1) === 1;
      const here =
        i < 6 ? get(g, 8, i)
        : i < 8 ? get(g, 8, i + 1)
        : i === 8 ? get(g, 7, 8)
        : get(g, 14 - i, 8);
      if (here !== dark) { same = false; break; }
    }
    if (same) { mask = m; break; }
  }
  if (mask < 0) throw new Error('the format information names no level M mask');

  const path = dataPath(shape);
  const bits: number[] = [];
  for (const { x, y } of path) {
    bits.push((get(g, x, y) !== maskAt(mask, x, y)) ? 1 : 0);
  }

  const spec = SPECS[version]!;
  const words: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j]!;
    words.push(b);
  }
  const stream = words.slice(0, spec.total);

  // De-interleave, which is the inverse of `interleave` and so has to know
  // the same block lengths.
  const lengths: number[] = [];
  for (let i = 0; i < spec.g1; i += 1) lengths.push(spec.d1);
  for (let i = 0; i < spec.g2; i += 1) lengths.push(spec.d2);
  const data: number[][] = lengths.map(() => []);
  const ec: number[][] = lengths.map(() => []);
  let at = 0;
  const longest = Math.max(...lengths);
  for (let i = 0; i < longest; i += 1) {
    for (let b = 0; b < lengths.length; b += 1) {
      if (i < lengths[b]!) data[b]!.push(stream[at++]!);
    }
  }
  for (let i = 0; i < spec.ec; i += 1) {
    for (let b = 0; b < lengths.length; b += 1) ec[b]!.push(stream[at++]!);
  }

  // Every syndrome zero, which is what "no errors" means in this code.
  for (let b = 0; b < lengths.length; b += 1) {
    const full = [...data[b]!, ...ec[b]!];
    for (let s = 0; s < spec.ec; s += 1) {
      // The codeword polynomial at x = a^s, with full[0] the highest degree.
      // Zero for every s up to the check count is what "no errors" means.
      let sum = 0;
      for (let i = 0; i < full.length; i += 1) {
        sum ^= gfMul(full[i]!, EXP[(s * (full.length - 1 - i)) % 255]!);
      }
      if (sum !== 0) throw new Error(`block ${b} fails its error correction check`);
    }
  }

  const flat = data.flat();
  const mode = flat[0]! >> 4;
  if (mode !== 0b0100) throw new Error(`mode ${mode.toString(2)} is not byte mode`);

  // The length and bytes, read out of a stream that is not byte-aligned.
  const streamBits: number[] = [];
  for (const byte of flat) for (let i = 7; i >= 0; i -= 1) streamBits.push((byte >> i) & 1);
  let p = 4;
  const lengthBits = version <= 9 ? 8 : 16;
  let count = 0;
  for (let i = 0; i < lengthBits; i += 1) count = (count << 1) | streamBits[p++]!;
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | streamBits[p++]!;
    out[i] = b;
  }
  return { text: new TextDecoder().decode(out), version, mask };
}

/* ----------------------------------------------------------------- render */

/**
 * The code as an SVG, which is the format a sticker wants.
 *
 * SVG and not PNG because a counter sticker gets printed at whatever size the
 * shop's printer and the shop's wall agree on, and a vector file is the same
 * code at 40 mm and at 400 mm. It is also plain text, so it goes in the
 * repository and a diff shows when it changed.
 *
 * THE QUIET ZONE IS NOT DECORATION. The standard asks for four light modules
 * on every side and a scanner uses them to find the code's edge; a code
 * trimmed flush to its dark modules is a code that will not read against a
 * dark counter. It is drawn as a white rectangle rather than left transparent
 * for the same reason.
 */
export function qrSvg(
  qr: Qr,
  opts: { moduleSize?: number; quiet?: number; label?: string } = {},
): string {
  const m = opts.moduleSize ?? 8;
  const quiet = opts.quiet ?? 4;
  const side = (qr.size + quiet * 2) * m;
  // Room under the code for a line of words, where one was asked for. A
  // printed code nobody can name is a printed code nobody scans.
  const labelHeight = opts.label ? m * 6 : 0;

  const rows: string[] = [];
  for (let y = 0; y < qr.size; y += 1) {
    // Runs of dark modules become one rectangle rather than many, which keeps
    // the file small enough to read and renders identically.
    let x = 0;
    while (x < qr.size) {
      if (!qr.modules[y]![x]) { x += 1; continue; }
      let run = 1;
      while (x + run < qr.size && qr.modules[y]![x + run]) run += 1;
      rows.push(
        `<rect x="${(x + quiet) * m}" y="${(y + quiet) * m}" ` +
          `width="${run * m}" height="${m}"/>`,
      );
      x += run;
    }
  }

  // THE NAME HAS TO FIT INSIDE THE PAPER. A restaurant's registered name is
  // often much longer than its sign - "A Taste of Guyana Roti Shop & Bakery"
  // is 36 characters - and SVG does not wrap or shrink text, so a label set at
  // one size simply runs off both edges of the artwork. Semi-bold Helvetica
  // averages a bit over half its point size per character, which is close
  // enough to shrink by: the only thing being decided is how big a long name
  // is set, and it is never set larger than the size a short one gets.
  const perChar = 0.56;
  const fits = opts.label ? (side - m * 2) / (opts.label.length * perChar) : 0;
  const fontSize = Math.min(m * 2.2, fits);
  const label = opts.label
    ? `<text x="${side / 2}" y="${side + m * 3.2}" text-anchor="middle" ` +
      `font-family="Helvetica, Arial, sans-serif" font-size="${Number(fontSize.toFixed(2))}" ` +
      `font-weight="600" fill="#111">${escapeXml(opts.label)}</text>`
    : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side + labelHeight}" ` +
    `viewBox="0 0 ${side} ${side + labelHeight}" role="img" ` +
    `aria-label="QR code for ${escapeXml(qr.text)}">` +
    `<rect width="${side}" height="${side + labelHeight}" fill="#fff"/>` +
    `<g fill="#111">${rows.join('')}</g>${label}</svg>`
  );
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The code as lines of text, for looking at one in a terminal. */
export function qrText(qr: Qr): string {
  const lines: string[] = [];
  const blank = '  '.repeat(qr.size + 4);
  lines.push(blank, blank);
  for (let y = 0; y < qr.size; y += 1) {
    let line = '    ';
    for (let x = 0; x < qr.size; x += 1) line += qr.modules[y]![x] ? '██' : '  ';
    lines.push(line + '    ');
  }
  lines.push(blank, blank);
  return lines.join('\n');
}

/* ------------------------------------------------------- for the suite */

/**
 * The three things the suite checks against something other than this file.
 *
 * Exported reluctantly and named so nobody mistakes them for an interface.
 * They are here because the round-trip test cannot do this job: the encoder
 * and the decoder share every table, so a wrong constant is read back through
 * the same wrong constant and agrees with itself.
 *
 * So the suite checks these three against things that are NOT this file - the
 * published version 1 error correction vector, the arithmetic identity that
 * data plus check codewords equal a version's total, and the minimum distance
 * of the two BCH codes. Those are properties of the standard, not of this
 * implementation, and the first of them caught the one real fault here.
 */
export const remainderForSmoke = remainderOf;
export const tablesForSmoke = SPECS;
export const formatBitsForSmoke = (mask: number): number => formatBits(EC_LEVEL_M, mask);
export const versionBitsForSmoke = versionBits;

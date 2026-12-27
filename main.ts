// Last-Line Deduper: keep the last copy of every distinct line, in the
// order of those last occurrences, byte-exact, lines split only on LF.
//
// Built for CPU time on multi-MB inputs with up to ~10^6 mostly short
// lines (benchmarked against split+Set, string-backwards and a custom
// open-addressing byte table on the practice file; this shape won):
//  - read the whole input as one Buffer, never decode it as UTF-8;
//  - walk lines backwards with a plain byte scan, so the first time a
//    line is met is its last occurrence -- kept lines are exactly the
//    ones met first, no second pass and no reordering map;
//  - remember met lines in one Set. A line of at most 6 bytes packs
//    into an exact integer key (base 256; the task guarantees no NUL
//    byte, so the packing is unambiguous and collision-free), which
//    covers codes, numbers and very short lines with no string
//    allocation at all. Longer lines key by their latin1 string --
//    one character per byte, so byte equality is string equality and
//    a BOM or combining accent stays distinct;
//  - membership is tested by Set size change, one lookup instead of
//    has()+add();
//  - kept line spans go into preallocated Int32Arrays, then compact
//    into the tail of the same buffer (the write cursor never passes
//    the line being copied, so in-place copies are safe) and write
//    that slice out. Every kept line keeps its own bytes and its LF.
import { readFileSync, writeFileSync, readdirSync, chmodSync } from "node:fs";

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir).find((f) => f.endsWith(".in"));
const buf = readFileSync(inDir + "/" + name);
const n = buf.length;

const seen = new Set();
let keptCap = Math.max(65536, n >> 3);
let keptStarts = new Int32Array(keptCap);
let keptEnds = new Int32Array(keptCap);
let kept = 0;

let end = n;
while (end > 0) {
  let s = end - 1;
  while (s > 0 && buf[s - 1] !== 10) s--;
  const len = end - 1 - s;
  const sizeBefore = seen.size;
  if (len <= 6) {
    let key = 0;
    for (let i = 0; i < len; i++) key = key * 256 + buf[s + i];
    seen.add(key);
  } else {
    seen.add(buf.toString("latin1", s, end - 1));
  }
  if (seen.size !== sizeBefore) {
    if (kept === keptCap) {
      keptCap <<= 1;
      const ks = new Int32Array(keptCap);
      const ke = new Int32Array(keptCap);
      ks.set(keptStarts);
      ke.set(keptEnds);
      keptStarts = ks;
      keptEnds = ke;
    }
    keptStarts[kept] = s;
    keptEnds[kept] = end;
    kept++;
  }
  end = s;
}

let cursor = n;
for (let i = 0; i < kept; i++) {
  const s = keptStarts[i];
  const e = keptEnds[i];
  cursor -= e - s;
  if (cursor !== s) buf.copy(buf, cursor, s, e);
}

const outPath = outDir + "/" + name.slice(0, -3) + ".out";
writeFileSync(outPath, buf.subarray(cursor));
try {
  chmodSync(outPath, 0o644);
} catch {}

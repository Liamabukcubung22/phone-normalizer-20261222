// Fastest Phone Normalizer: one pass over the input bytes, no strings
// per line. Each line is scanned once: digits are collected into a
// small reusable array, noise is skipped, a letter or # starts the
// extension tail (validated, then dropped), and at the line end the
// collected digits are read by the seven steps of the rules and the
// answer (+calling code + national number, or INVALID) is written
// straight into the output buffer.
//
// main.ts only imports this file: Node strips types from a .ts file at
// every start, and that cost grows with the file, so the program lives
// in this .mjs file and main.ts stays one line.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

// The 46 calling codes of the table: [code, trunk 0?, length mask],
// where bit L of the mask is set when a national number of L digits is
// allowed. Italy (39) is the one code whose national number may begin
// with 0; that is packed as its own flag below.
const TABLE = [
  [1, 0, 1 << 10],
  [20, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [27, 1, 1 << 9],
  [30, 0, 1 << 10],
  [31, 1, 1 << 9],
  [32, 1, (1 << 8) | (1 << 9)],
  [33, 1, 1 << 9],
  [34, 0, 1 << 9],
  [39, 0, (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11)],
  [40, 1, 1 << 9],
  [41, 1, 1 << 9],
  [44, 1, (1 << 9) | (1 << 10)],
  [45, 0, 1 << 8],
  [46, 1, (1 << 7) | (1 << 8) | (1 << 9)],
  [47, 0, 1 << 8],
  [48, 0, 1 << 9],
  [49, 1, (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11)],
  [51, 1, (1 << 8) | (1 << 9)],
  [52, 0, 1 << 10],
  [55, 1, (1 << 10) | (1 << 11)],
  [56, 0, 1 << 9],
  [60, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [61, 1, 1 << 9],
  [64, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [65, 0, 1 << 8],
  [66, 1, (1 << 8) | (1 << 9)],
  [81, 1, (1 << 9) | (1 << 10)],
  [82, 1, (1 << 8) | (1 << 9) | (1 << 10)],
  [84, 1, (1 << 9) | (1 << 10)],
  [86, 1, (1 << 10) | (1 << 11)],
  [90, 1, 1 << 10],
  [91, 1, 1 << 10],
  [92, 1, (1 << 9) | (1 << 10)],
  [94, 1, 1 << 9],
  [212, 1, 1 << 9],
  [234, 1, (1 << 8) | (1 << 10)],
  [254, 1, 1 << 9],
  [351, 0, 1 << 9],
  [353, 1, (1 << 7) | (1 << 8) | (1 << 9)],
  [380, 1, 1 << 9],
  [420, 0, 1 << 9],
  [852, 0, 1 << 8],
  [886, 1, (1 << 8) | (1 << 9)],
  [966, 1, 1 << 9],
  [971, 1, (1 << 8) | (1 << 9)],
  [972, 1, (1 << 8) | (1 << 9)],
];

// Packed per-code info, indexed by the code's numeric value: code
// length in bits 0-1, trunk flag in bit 2, Italy's leading-zero flag
// in bit 3, the length mask above bit 4. No code of the table begins
// with another, so a two-digit lookup that hits is final and only a
// miss needs the three-digit lookup. Code 1 is the only one-digit
// code and is handled by its own constant.
const BY2 = new Int32Array(100);
const BY3 = new Int32Array(1000);
let INFO1 = 0;
for (const [code, trunk, mask] of TABLE) {
  const len = code < 10 ? 1 : code < 100 ? 2 : 3;
  const info = len | (trunk << 2) | ((code === 39 ? 1 : 0) << 3) | (mask << 4);
  if (len === 1) INFO1 = info;
  else if (len === 2) BY2[code] = info;
  else BY3[code] = info;
}

// Byte classes for the number part of a line. Digits carry their value
// plus one so class 0 stays free for "any other character" (INVALID).
const NOISE = 11; // space, tab, hyphen, dot, slash, brackets
const PLUS = 12;
const TAIL = 13; // a letter or #: the extension tail starts here
const EOL = 14; // LF
const CR = 15;
const CLS = new Uint8Array(128);
for (let d = 0; d <= 9; d++) CLS[48 + d] = d + 1;
for (const b of [32, 9, 45, 46, 47, 40, 41]) CLS[b] = NOISE;
CLS[43] = PLUS;
for (let b = 65; b <= 90; b++) CLS[b] = TAIL;
for (let b = 97; b <= 122; b++) CLS[b] = TAIL;
CLS[35] = TAIL;
CLS[10] = EOL;
CLS[13] = CR;

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inputDir)[0];
const buf = readFileSync(inputDir + "/" + name);
const n = buf.length;

// An answer is at most 16 bytes (+, 3 code digits, 11 national digits,
// LF) and INVALID is 8, while a valid answer's digits all come from
// the input line, so twice the input size covers every realistic test;
// the buffer still grows if a test of mostly empty lines needs more.
let out = Buffer.allocUnsafe(n * 2 + 64);
let o = 0;

const digits = new Uint8Array(72); // a line holds at most 64 characters
let nd = 0; // digits collected on this line
let plus = 0; // a + was seen before any digit
let bad = 0; // this line is already INVALID; skip to its end

function writeInvalid() {
  out[o++] = 73; // I
  out[o++] = 78; // N
  out[o++] = 86; // V
  out[o++] = 65; // A
  out[o++] = 76; // L
  out[o++] = 73; // I
  out[o++] = 68; // D
  out[o++] = 10;
}

// Read the collected digits by steps 3-7 and write the answer.
function finishLine() {
  if (o + 16 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2 + 64);
    out.copy(bigger, 0, 0, o);
    out = bigger;
  }
  if (bad || nd === 0) {
    writeInvalid();
    return;
  }
  let s = 0; // where the calling code starts inside digits
  if (!plus) {
    if (digits[0] === 0) {
      // 00 or 011 is the international prefix; any other leading 0 is
      // a trunk prefix naming no country.
      if (nd >= 2 && digits[1] === 0) s = 2;
      else if (nd >= 3 && digits[1] === 1 && digits[2] === 1) s = 3;
      else {
        writeInvalid();
        return;
      }
    } else if (nd === 10 && digits[0] >= 2) {
      // Ten digits, first 2-9, no prefix: a North American number.
      out[o++] = 43; // +
      out[o++] = 49; // 1
      for (let i = 0; i < 10; i++) out[o++] = digits[i] + 48;
      out[o++] = 10;
      return;
    }
    // Anything else is read as calling code + national number.
  }
  const rem = nd - s;
  let info = 0;
  if (rem >= 1 && digits[s] === 1) info = INFO1;
  else if (rem >= 2) info = BY2[digits[s] * 10 + digits[s + 1]];
  if (!info && rem >= 3) {
    info = BY3[digits[s] * 100 + digits[s + 1] * 10 + digits[s + 2]];
  }
  if (!info) {
    writeInvalid();
    return;
  }
  const ccLen = info & 3;
  let ns = s + ccLen; // where the national number starts
  // One trunk 0 after the calling code is dropped where the table
  // gives the country a trunk prefix.
  if ((info & 4) && ns < nd && digits[ns] === 0) ns++;
  const natLen = nd - ns;
  if (
    natLen > 11 ||
    !((info >> 4) & (1 << natLen)) ||
    (digits[ns] === 0 && !(info & 8)) || // only Italy keeps a leading 0
    (ccLen === 1 && digits[ns] < 2) // North American numbers start 2-9
  ) {
    writeInvalid();
    return;
  }
  out[o++] = 43; // +
  for (let i = s; i < s + ccLen; i++) out[o++] = digits[i] + 48;
  for (let i = ns; i < nd; i++) out[o++] = digits[i] + 48;
  out[o++] = 10;
}

// Validate the extension tail starting at buf[i] (a letter or #):
// marker (x, ext, ext., extension, #, any letter case), blanks, 1-6
// digits, blanks, end of line. Returns the index of the line's LF (or
// n at end of file) when the tail is a good extension, else -1 after
// consuming up to the LF. Either way the caller continues after it.
const ENSION = [101, 110, 115, 105, 111, 110]; // e n s i o n

function scanTail(i) {
  // ASCII letters fold to lower case with | 32.
  const b = buf[i];
  if (b === 35) {
    i++; // # marker
  } else if ((b | 32) === 120) {
    i++; // x marker
  } else if (
    (b | 32) === 101 && // e
    i + 2 < n &&
    (buf[i + 1] | 32) === 120 && // x
    (buf[i + 2] | 32) === 116 // t
  ) {
    i += 3;
    if (i < n && buf[i] === 46) {
      i++; // ext. marker
    } else if (i < n && (buf[i] | 32) === 101) {
      // Only the full word extension may continue with e: ension.
      let ok = i + 6 <= n;
      for (let k = 0; ok && k < 6; k++) {
        if ((buf[i + k] | 32) !== ENSION[k]) ok = false;
      }
      if (!ok) return skipLine(i);
      i += 6;
    }
    // Otherwise the marker was plain ext.
  } else {
    return skipLine(i);
  }
  while (i < n && (buf[i] === 32 || buf[i] === 9)) i++;
  let extDigits = 0;
  while (i < n && buf[i] >= 48 && buf[i] <= 57) {
    i++;
    extDigits++;
  }
  if (extDigits === 0 || extDigits > 6) return skipLine(i);
  while (i < n && (buf[i] === 32 || buf[i] === 9)) i++;
  if (i < n && buf[i] === 13) i++; // CR of a CR LF line end
  if (i >= n || buf[i] === 10) return i;
  return skipLine(i);
}

function skipLine(i) {
  while (i < n && buf[i] !== 10) i++;
  bad = 1;
  return i;
}

let i = 0;
let lineStart = 0; // index just past the last LF seen
while (i < n) {
  const c = CLS[buf[i]];
  if (c >= 1 && c <= 10) {
    digits[nd++] = c - 1;
    i++;
  } else if (c === NOISE) {
    i++;
  } else if (c === PLUS) {
    if (plus || nd > 0) bad = 1; // a second +, or a + after a digit
    plus = 1;
    i++;
  } else if (c === TAIL) {
    i = scanTail(i);
    // scanTail leaves i on the LF (or at n); the shared line-end
    // handling below finishes the line. A bad tail set bad already.
    if (i < n) {
      finishLine();
      nd = 0;
      plus = 0;
      bad = 0;
      i++;
      lineStart = i;
    }
  } else if (c === EOL) {
    finishLine();
    nd = 0;
    plus = 0;
    bad = 0;
    i++;
    lineStart = i;
  } else if (c === CR) {
    // CR belongs to a CR LF line end; the LF finishes the line.
    i++;
  } else {
    // Any other character makes the line INVALID.
    bad = 1;
    i++;
  }
}
// A last line without its LF still gets an answer. (The rules end
// every line with LF, so after a trailing LF lineStart is n and
// there is no partial line pending.)
if (lineStart < n) finishLine();

writeFileSync(outputDir + "/" + name.replace(/\.in$/, ".out"), out.subarray(0, o));

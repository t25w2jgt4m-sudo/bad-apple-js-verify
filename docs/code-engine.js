import {
  BAR_OFF_TOKEN,
  BAR_ON_TOKEN,
  MAX_TOKEN_LEN,
  TOKENS_BY_LEN
} from "./token-bank.js";

export const FNV_OFFSET_BASIS = 0x811c9dc5; // 2166136261

/**
 * Fast deterministic 32-bit integer spatial hash (zero allocations).
 */
function spatialHash(row, col, salt = 0) {
  let h = (0x9e3779b9 ^ (row * 374761393) ^ (col * 668265263) ^ (salt * 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Base length cost curve: strongly discourages 1..3 char fragments inside wide
 * silhouettes while keeping them available for narrow 1..3px fringes.
 */
function baseLengthCost(len, needsBarSlot) {
  if (len === 1) return 56;
  if (len === 2) return 32;
  if (len === 3) return 18;
  if (len <= 6) return 8;
  if (len === 7) return needsBarSlot ? -12 : 4;
  if (len <= 11) return 2;
  if (len <= 30) return 0;
  return 2;
}

/**
 * Stateful/reusable CodeEngine instance (zero per-frame typed-array reallocations).
 */
export class CodeEngine {
  constructor(defaultConfig = {}) {
    this.cols = defaultConfig.cols || 160;
    this.rows = defaultConfig.rows || 60;
    this._allocBuffers(this.cols, this.rows);
    this.cumulativeStatements = 0;
    this.cumulativeOps = 0;
    this.totalErrors = 0;
  }

  _allocBuffers(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.dpCost = new Int32Array(cols + 1);
    this.dpChoice = new Uint8Array(cols + 1);
    this.prevSplits1 = new Uint8Array(cols);
    this.prevSplits2 = new Uint8Array(cols);
    this.curSplits = new Uint8Array(cols);
    this.prevCatGrid = new Uint8Array(cols);
    this.curCatGrid = new Uint8Array(cols);
  }

  resetTotals() {
    this.cumulativeStatements = 0;
    this.cumulativeOps = 0;
    this.totalErrors = 0;
  }

  /**
   * Generate, verify, and execute 100% valid silhouette JS for a single frame.
   *
   * @param {Uint8Array} lumaGrid - Grayscale luminance values (length === cols * rows)
   * @param {number} frameIndex   - 0-based frame index `f`
   * @param {number} totalFrames  - Total video frame count
   * @param {object} opts         - Runtime tuning overrides
   */
  generateFrame(lumaGrid, frameIndex, totalFrames = 6570, opts = {}) {
    const cols = opts.cols || this.cols;
    const rows = opts.rows || this.rows;
    if (cols !== this.cols || rows !== this.rows) {
      this._allocBuffers(cols, rows);
    }
    if (!lumaGrid || lumaGrid.length < cols * rows) {
      throw new Error(
        `Invalid lumaGrid length: expected >= ${cols * rows}, got ${lumaGrid ? lumaGrid.length : 0}`
      );
    }

    const threshold = opts.threshold ?? 128;
    const invert = Boolean(opts.invert);
    const barWidth = opts.barWidth ?? 24;
    const antiMoire = opts.antiMoireWeight ?? 26;

    const safeTotal = Math.max(1, totalFrames - 1);
    const normProgress = Math.min(1, Math.max(0, frameIndex / safeTotal));
    const targetHashes = Math.round(normProgress * barWidth);
    const targetDashes = Math.max(0, barWidth - targetHashes);

    this.prevSplits1.fill(0);
    this.prevSplits2.fill(0);
    this.prevCatGrid.fill(0);

    const colorGrid = new Uint8Array(cols * rows);
    const charCodes = new Uint8Array(cols * rows);
    charCodes.fill(0x20); // Pure ASCII space background everywhere by default

    const lines = new Array(rows);
    let brightChars = 0;
    let runCount = 0;
    let statementCount = 0;
    let barHashesPlaced = 0;
    let barDashesPlaced = 0;

    const dpCost = this.dpCost;
    const dpChoice = this.dpChoice;

    for (let r = 0; r < rows; r++) {
      this.curSplits.fill(0);
      this.curCatGrid.fill(0);
      const rowOffset = r * cols;
      const maxBarThisRow = r < rows - 14 ? 1 : 4;
      let rowBarPlaced = 0;
      let rowStr = "";
      let c = 0;

      while (c < cols) {
        const luma = lumaGrid[rowOffset + c];
        const isBright = invert ? luma < threshold : luma >= threshold;

        if (!isBright) {
          // Dark pixel run -> strictly ASCII 0x20 spaces
          const darkStart = c;
          c++;
          while (c < cols) {
            const l2 = lumaGrid[rowOffset + c];
            if (invert ? l2 < threshold : l2 >= threshold) break;
            c++;
          }
          rowStr += " ".repeat(c - darkStart);
          continue;
        }

        // Bright pixel run [runStart, runEnd)
        const runStart = c;
        c++;
        while (c < cols) {
          const l2 = lumaGrid[rowOffset + c];
          if (!(invert ? l2 < threshold : l2 >= threshold)) break;
          c++;
        }
        const runEnd = c;
        const runLen = runEnd - runStart;
        brightChars += runLen;
        runCount++;

        const needsBarSlot =
          rowBarPlaced < maxBarThisRow &&
          (barHashesPlaced < targetHashes || barDashesPlaced < targetDashes);
        const barTargetOffset = runLen > 7 ? (r * 23) % (runLen - 6) : 0;

        // Forward DP from i = runLen - 1 down to 0 to partition runLen into exact statements
        dpCost[runLen] = 0;
        for (let i = runLen - 1; i >= 0; i--) {
          const maxLen = Math.min(MAX_TOKEN_LEN, runLen - i);
          let bestCost = 0x3fffffff;
          let bestLen = 1;
          const absStart = runStart + i;
          const nudgeBarHere = needsBarSlot && Math.abs(i - barTargetOffset) <= 3;

          for (let len = 1; len <= maxLen; len++) {
            const endCol = absStart + len - 1;
            let cost = baseLengthCost(len, nudgeBarHere) + dpCost[i + len];

            // Anti-moire vertical semicolon alignment penalty (skip on final col of run
            // only insofar as runEnd-1 is forced by silhouette geometry, though interior
            // splits can steer freely around prevSplits1 & prevSplits2!)
            if (i + len < runLen) {
              if (this.prevSplits1[endCol]) cost += antiMoire;
              if (this.prevSplits2[endCol]) cost += antiMoire >> 1;
              if (endCol > 0 && this.prevSplits1[endCol - 1]) cost += antiMoire >> 2;
              if (endCol + 1 < cols && this.prevSplits1[endCol + 1]) cost += antiMoire >> 2;
            }

            // Deterministic spatial brickwork jitter (temporally stable on stationary pixels)
            cost += spatialHash(r, absStart, len) & 7;

            if (cost < bestCost) {
              bestCost = cost;
              bestLen = len;
            }
          }
          dpCost[i] = bestCost;
          dpChoice[i] = bestLen;
        }

        // Reconstruct optimal exact-length statements across [runStart, runEnd)
        let pos = 0;
        let prevTokenCode = "";
        while (pos < runLen) {
          const segLen = dpChoice[pos];
          const absCol = runStart + pos;
          const endCol = absCol + segLen - 1;
          let chosen = null;

          if (
            segLen === 7 &&
            rowBarPlaced < maxBarThisRow &&
            barHashesPlaced < targetHashes
          ) {
            chosen = BAR_ON_TOKEN;
            barHashesPlaced++;
            rowBarPlaced++;
          } else if (
            segLen === 7 &&
            rowBarPlaced < maxBarThisRow &&
            barHashesPlaced >= targetHashes &&
            barDashesPlaced < targetDashes
          ) {
            chosen = BAR_OFF_TOKEN;
            barDashesPlaced++;
            rowBarPlaced++;
          } else {
            const pool = TOKENS_BY_LEN[segLen];
            const poolLen = pool.length;
            const hIdx = spatialHash(r, absCol, segLen) % poolLen;
            chosen = pool[hIdx];
            if (poolLen > 1 && chosen.code === prevTokenCode) {
              chosen = pool[(hIdx + 1) % poolLen];
            }
          }

          prevTokenCode = chosen.code;
          rowStr += chosen.code;
          statementCount++;
          this.curSplits[endCol] = 1;

          // Copy character codes & pre-tokenized VS Code syntax highlight colors
          const tCode = chosen.code;
          const tColors = chosen.colors;
          for (let k = 0; k < segLen; k++) {
            const cellIdx = rowOffset + absCol + k;
            charCodes[cellIdx] = tCode.charCodeAt(k);
            colorGrid[cellIdx] = tColors[k];
          }

          pos += segLen;
        }
      }

      // NON-NEGOTIABLE INVARIANT: Exact line width assertion on every row
      if (rowStr.length !== cols) {
        throw new Error(
          `Invariant violation at frame ${frameIndex}, row ${r}: line.length (${rowStr.length}) !== COLS (${cols})`
        );
      }

      // Strict per-character bijection assertion (0x20 background vs 0x21..0x7E silhouette)
      for (let col = 0; col < cols; col++) {
        const luma = lumaGrid[rowOffset + col];
        const isBright = invert ? luma < threshold : luma >= threshold;
        const cc = rowStr.charCodeAt(col);
        if (!isBright && cc !== 0x20) {
          throw new Error(
            `Whitespace background invariant violated at frame ${frameIndex} (${r},${col}): got 0x${cc.toString(16)}`
          );
        }
        if (isBright && (cc < 0x21 || cc > 0x7e)) {
          throw new Error(
            `Silhouette printable ASCII invariant violated at frame ${frameIndex} (${r},${col}): got 0x${cc.toString(16)}`
          );
        }
      }

      lines[r] = rowStr;

      // Rotate split-tracking buffers for anti-moire on next row
      this.prevSplits2.set(this.prevSplits1);
      this.prevSplits1.set(this.curSplits);
      this.prevCatGrid.set(this.curCatGrid);
    }

    const rawCode = lines.join("\n");

    // NON-NEGOTIABLE INVARIANT: Genuine Per-Frame Compilation & Execution Verification
    let vmResult = { n: 0, h: FNV_OFFSET_BASIS, b: "" };
    let execOk = false;
    let execError = null;
    const t0 = performance.now();

    try {
      const fn = new Function(
        "n",
        "h",
        "b",
        "f",
        "p",
        `${rawCode}\nreturn {n,h,b};`
      );
      vmResult = fn(0, FNV_OFFSET_BASIS, "", frameIndex, targetHashes);
      if (
        !vmResult ||
        typeof vmResult.n !== "number" ||
        !Number.isFinite(vmResult.n) ||
        typeof vmResult.h !== "number" ||
        !Number.isFinite(vmResult.h) ||
        typeof vmResult.b !== "string"
      ) {
        throw new Error(`Invalid VM return state: ${JSON.stringify(vmResult)}`);
      }
      execOk = true;
    } catch (err) {
      execError = err instanceof Error ? err.message : String(err);
      this.totalErrors++;
    }

    const execTimeMs = performance.now() - t0;
    const hashUint32 = (vmResult.h >>> 0);
    const hashHex = "0x" + hashUint32.toString(16).padStart(8, "0").toUpperCase();

    this.cumulativeStatements += statementCount;
    this.cumulativeOps += vmResult.n;

    return {
      frameIndex,
      totalFrames,
      cols,
      rows,
      lines,
      rawCode,
      charCodes,
      colorGrid,
      brightChars,
      totalChars: cols * rows,
      coverage: brightChars / (cols * rows),
      runCount,
      statementCount,
      cumulativeStatements: this.cumulativeStatements,
      execOk,
      execError,
      execTimeMs,
      totalErrors: this.totalErrors,
      vm: {
        n: vmResult.n,
        cumulativeOps: this.cumulativeOps,
        h: hashUint32,
        hashHex,
        b: vmResult.b,
        f: frameIndex,
        p: targetHashes,
        barWidth
      }
    };
  }
}

/**
 * Wrap a generated frame's rawCode into a zero-dependency standalone IIFE
 * suitable for direct copy-pasting into any browser DevTools console or Node REPL.
 * Preserves the exact visual silhouette across lines 2..(rows+1).
 */
export function buildStandaloneIIFE(frame) {
  const { f, p } = frame.vm;
  return (
    `((n=0,h=${FNV_OFFSET_BASIS},b="",f=${f},p=${p})=>{\n` +
    `${frame.rawCode}\n` +
    `return{f,n,h:"0x"+(h>>>0).toString(16).padStart(8,"0"),b};})()`
  );
}

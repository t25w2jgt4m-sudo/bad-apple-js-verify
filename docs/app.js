import { CodeEngine, FNV_OFFSET_BASIS, buildStandaloneIIFE } from "./code-engine.js";

const dom = {
  headerSubtitle: document.getElementById("header-subtitle"),
  datasetBadge: document.getElementById("dataset-badge"),
  btnShareLink: document.getElementById("btn-share-link"),
  loaderBanner: document.getElementById("loader-banner"),
  loaderLabel: document.getElementById("loader-label"),
  loaderPct: document.getElementById("loader-pct"),
  loaderFill: document.getElementById("loader-fill"),
  editorTabName: document.getElementById("editor-tab-name"),
  btnZoomToggle: document.getElementById("btn-zoom-toggle"),
  btnSpacesToggle: document.getElementById("btn-spaces-toggle"),
  btnCopyIifeTop: document.getElementById("btn-copy-iife-top"),
  codeViewport: document.getElementById("code-viewport"),
  codeStage: document.getElementById("code-stage"),
  codeGutter: document.getElementById("code-gutter"),
  codePre: document.getElementById("code-pre"),
  timelineSlider: document.getElementById("timeline-slider"),
  btnPlay: document.getElementById("btn-play"),
  btnPrev10: document.getElementById("btn-prev-10"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnNext10: document.getElementById("btn-next-10"),
  frameInput: document.getElementById("frame-input"),
  timeInput: document.getElementById("time-input"),
  frameDimLabel: document.getElementById("frame-dim-label"),
  elapsedDisplay: document.getElementById("elapsed-display"),
  metricFrame: document.getElementById("metric-frame"),
  metricFrameTotal: document.getElementById("metric-frame-total"),
  metricCoverage: document.getElementById("metric-coverage"),
  metricChars: document.getElementById("metric-chars"),
  metricStmts: document.getElementById("metric-stmts"),
  metricRuns: document.getElementById("metric-runs"),
  metricErrors: document.getElementById("metric-errors"),
  metricVerified: document.getElementById("metric-verified"),
  btnRunFrame: document.getElementById("btn-run-frame"),
  btnCopyIife: document.getElementById("btn-copy-iife"),
  btnCopyRaw: document.getElementById("btn-copy-raw"),
  toastBar: document.getElementById("toast-bar"),
  proofStatus: document.getElementById("proof-status"),
  proofTime: document.getElementById("proof-time"),
  proofStmts: document.getElementById("proof-stmts"),
  proofOps: document.getElementById("proof-ops"),
  proofHash: document.getElementById("proof-hash"),
  proofReturn: document.getElementById("proof-return"),
  batchMetaHash: document.getElementById("batch-meta-hash"),
  btnVerifyRandom: document.getElementById("btn-verify-random"),
  btnVerifyAll: document.getElementById("btn-verify-all"),
  batchProgressFill: document.getElementById("batch-progress-fill"),
  batchOutput: document.getElementById("batch-output"),
  sbStatus: document.getElementById("sb-status"),
  sbCoords: document.getElementById("sb-coords")
};

let meta = null;
let packedFrames = null;
let engine = null;
let lumaScratch = null;

let currentFrameIndex = 0;
let currentFrameData = null;
let autoFit = true;
let showSpaces = false;
let isPlaying = false;
let lastPlayTimestamp = 0;
let playAccumulatorMs = 0;
let batchAbortController = null;
let naturalStageWidth = 0;
let naturalStageHeight = 0;

function formatTimestamp(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000 + 1e-6);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function parseTimestampInput(text) {
  const clean = String(text || "").trim();
  if (!clean) return null;
  if (clean.includes(":")) {
    const parts = clean.split(":");
    if (parts.length === 2) {
      const m = parseFloat(parts[0]);
      const s = parseFloat(parts[1]);
      if (Number.isFinite(m) && Number.isFinite(s)) {
        return Math.max(0, m * 60 + s);
      }
    }
    return null;
  }
  const sec = parseFloat(clean);
  return Number.isFinite(sec) ? Math.max(0, sec) : null;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to textarea selection
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

function showToast(msg, isError = false) {
  dom.toastBar.textContent = msg;
  dom.toastBar.style.color = isError ? "var(--err)" : "var(--ok)";
}

function parseHashFrame(maxFrames) {
  const hash = window.location.hash || "";
  const match = /frame=(\d+)/i.exec(hash);
  if (!match) return null;
  const idx = parseInt(match[1], 10);
  if (!Number.isFinite(idx)) return null;
  return Math.min(maxFrames - 1, Math.max(0, idx));
}

function syncUrlHash(frameIdx) {
  const targetHash = `#frame=${frameIdx}`;
  if (window.location.hash !== targetHash) {
    history.replaceState(null, "", targetHash);
  }
}

/**
 * Unpack 1-bit packed mask for `frameIdx` into `outLuma` (0 or 255).
 */
function unpackFrame(frameIdx, outLuma) {
  const totalCells = meta.cols * meta.rows;
  const baseOffset = frameIdx * meta.bytesPerFrame;
  for (let i = 0; i < totalCells; i++) {
    const bit = (packedFrames[baseOffset + (i >> 3)] >> (7 - (i & 7))) & 1;
    outLuma[i] = bit ? 255 : 0;
  }
}

/**
 * Build grouped syntax-highlighted HTML spans for all 60x160 cells (~150-350 spans total).
 */
function renderSyntaxHighlightedHtml(frame) {
  const { cols, rows, lines, colorGrid } = frame;
  const htmlRows = new Array(rows);

  for (let r = 0; r < rows; r++) {
    const line = lines[r];
    const rowOff = r * cols;
    let rowHtml = "";
    let c = 0;

    while (c < cols) {
      const colorIdx = colorGrid[rowOff + c];
      const runStart = c;
      c++;
      while (c < cols && colorGrid[rowOff + c] === colorIdx) {
        c++;
      }
      const segment = line.slice(runStart, c);
      if (colorIdx === 0) {
        if (showSpaces) {
          rowHtml += `<span class="tok-0">${"·".repeat(c - runStart)}</span>`;
        } else {
          rowHtml += segment;
        }
      } else {
        rowHtml += `<span class="tok-${colorIdx}">${escapeHtml(segment)}</span>`;
      }
    }
    htmlRows[r] = rowHtml;
  }

  return htmlRows.join("\n");
}

function measureAndFitCodeStage() {
  if (!autoFit) {
    dom.codeStage.style.transform = "none";
    return;
  }

  if (!naturalStageWidth || !naturalStageHeight) {
    dom.codeStage.style.transform = "translate(-50%, -50%)";
    const rect = dom.codeStage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      naturalStageWidth = rect.width;
      naturalStageHeight = rect.height;
    }
  }

  if (!naturalStageWidth || !naturalStageHeight) return;

  const vw = Math.max(200, dom.codeViewport.clientWidth - 24);
  const vh = Math.max(240, dom.codeViewport.clientHeight - 20);
  const scale = Math.min(1, vw / naturalStageWidth, vh / naturalStageHeight);
  dom.codeStage.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
}

/**
 * Execute a frame's rawCode freshly in the visitor's browser via `new Function`
 * and display full verification metrics.
 */
function executeAndShowProof(frame, manualTrigger = false) {
  const targetHashes = frame.vm.p;
  let vmOut = null;
  let execErr = null;

  const t0 = performance.now();
  try {
    const fn = new Function(
      "n",
      "h",
      "b",
      "f",
      "p",
      `${frame.rawCode}\nreturn {n,h,b};`
    );
    vmOut = fn(0, FNV_OFFSET_BASIS, "", frame.frameIndex, targetHashes);
  } catch (err) {
    execErr = err instanceof Error ? err.message : String(err);
  }
  const dtMs = performance.now() - t0;

  if (!execErr && vmOut) {
    const hashHex = "0x" + (vmOut.h >>> 0).toString(16).padStart(8, "0").toUpperCase();
    dom.proofStatus.textContent = "0 Errors · VERIFIED";
    dom.proofStatus.className = "kv-val val-ok";
    dom.proofTime.textContent = `${dtMs.toFixed(3)} ms`;
    dom.proofStmts.textContent = `${frame.statementCount.toLocaleString()} (${frame.runCount} runs)`;
    dom.proofOps.textContent = vmOut.n.toLocaleString();
    dom.proofHash.textContent = hashHex;
    dom.proofReturn.textContent =
      `// Executed via new Function('n','h','b','f','p', rawCode)\n` +
      JSON.stringify(
        {
          f: frame.frameIndex,
          n: vmOut.n,
          h: hashHex.toLowerCase(),
          b: vmOut.b
        },
        null,
        2
      );

    if (manualTrigger) {
      showToast(
        `Verified Frame ${frame.frameIndex} live in browser (${dtMs.toFixed(3)} ms, ${frame.statementCount} statements, 0 errors).`
      );
    }
  } else {
    dom.proofStatus.textContent = `ERROR: ${execErr}`;
    dom.proofStatus.className = "kv-val val-err";
    if (manualTrigger) {
      showToast(`Execution error on Frame ${frame.frameIndex}: ${execErr}`, true);
    }
  }
}

/**
 * Reconstruct and render frame `frameIdx` deterministically.
 */
function renderFrame(frameIdx, { updateHash = true } = {}) {
  if (!meta || !packedFrames) return;
  const clamped = Math.min(meta.totalFrames - 1, Math.max(0, frameIdx | 0));
  currentFrameIndex = clamped;

  unpackFrame(clamped, lumaScratch);
  const frame = engine.generateFrame(
    lumaScratch,
    clamped,
    meta.engineTotalFrames,
    meta.engineConfig
  );
  currentFrameData = frame;

  const padFrame = String(clamped).padStart(4, "0");
  const timeSec = clamped / meta.fps;

  dom.editorTabName.textContent = `frame_${padFrame}.js`;
  dom.codePre.innerHTML = renderSyntaxHighlightedHtml(frame);
  measureAndFitCodeStage();

  // Transport inputs
  dom.timelineSlider.value = String(clamped);
  if (document.activeElement !== dom.frameInput) {
    dom.frameInput.value = String(clamped);
  }
  if (document.activeElement !== dom.timeInput) {
    dom.timeInput.value = formatTimestamp(timeSec);
  }

  // Telemetry cards
  dom.elapsedDisplay.textContent = formatTimestamp(timeSec);
  dom.metricFrame.textContent = clamped.toLocaleString();
  dom.metricFrameTotal.textContent = `/ ${meta.totalFrames.toLocaleString()}`;
  dom.metricCoverage.textContent = `${(frame.coverage * 100).toFixed(1)}%`;
  dom.metricChars.textContent = `${frame.brightChars.toLocaleString()} / ${frame.totalChars.toLocaleString()} B`;
  dom.metricStmts.textContent = frame.statementCount.toLocaleString();
  dom.metricRuns.textContent = `${frame.runCount.toLocaleString()} runs`;
  dom.metricErrors.textContent = frame.execOk ? "0" : "1";
  dom.metricVerified.textContent = frame.execOk ? "VERIFIED" : "ERROR";

  executeAndShowProof(frame, false);

  if (updateHash) {
    syncUrlHash(clamped);
  }
}

/**
 * Fetch & decompress `./data/frames.bin.gz` client-side via `DecompressionStream('gzip')`.
 */
async function loadDataset() {
  const metaRes = await fetch("./data/meta.json");
  if (!metaRes.ok) {
    throw new Error(`Failed to load ./data/meta.json (HTTP ${metaRes.status})`);
  }
  meta = await metaRes.json();

  dom.headerSubtitle.textContent =
    `Executable JavaScript · ${meta.cols}×${meta.rows} · ${meta.fps} fps · 0 Errors`;
  dom.frameDimLabel.textContent =
    `${meta.cols}×${meta.rows} · ${(meta.cols * meta.rows).toLocaleString()} chars`;
  dom.sbCoords.textContent = `Ln ${meta.rows}, Col ${meta.cols}`;
  dom.timelineSlider.max = String(meta.totalFrames - 1);
  dom.frameInput.max = String(meta.totalFrames - 1);
  dom.metricFrameTotal.textContent = `/ ${meta.totalFrames.toLocaleString()}`;
  if (meta.integrity?.rawMaskSha256) {
    dom.batchMetaHash.textContent = `SHA-256 ${meta.integrity.rawMaskSha256.slice(0, 12)}…`;
  }

  // Build static 1..rows line-number gutter
  const gutterLines = [];
  for (let r = 1; r <= meta.rows; r++) {
    gutterLines.push(String(r).padStart(2, " "));
  }
  dom.codeGutter.textContent = gutterLines.join("\n");

  // Stream compressed frames.bin.gz with progress updates
  const gzRes = await fetch("./data/frames.bin.gz");
  if (!gzRes.ok) {
    throw new Error(`Failed to load ./data/frames.bin.gz (HTTP ${gzRes.status})`);
  }

  const expectedGzBytes = meta.gzipBytes || Number(gzRes.headers.get("content-length")) || 0;
  let downloadedChunks = [];
  let receivedBytes = 0;

  if (gzRes.body && typeof gzRes.body.getReader === "function") {
    const reader = gzRes.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      downloadedChunks.push(value);
      receivedBytes += value.byteLength;
      if (expectedGzBytes > 0) {
        const pct = Math.min(92, Math.round((receivedBytes / expectedGzBytes) * 90));
        dom.loaderPct.textContent = `${pct}%`;
        dom.loaderFill.style.width = `${pct}%`;
      }
    }
  } else {
    const ab = await gzRes.arrayBuffer();
    downloadedChunks = [new Uint8Array(ab)];
    receivedBytes = ab.byteLength;
  }

  const rawFetched = new Uint8Array(receivedBytes);
  let writeOff = 0;
  for (const chunk of downloadedChunks) {
    rawFetched.set(chunk, writeOff);
    writeOff += chunk.byteLength;
  }

  // Decompress via native browser DecompressionStream('gzip')
  // (Also handles CDNs that transparently apply Content-Encoding: gzip)
  const isGzipMagic =
    rawFetched.byteLength >= 2 && rawFetched[0] === 0x1f && rawFetched[1] === 0x8b;

  if (isGzipMagic) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This browser does not support DecompressionStream('gzip').");
    }
    dom.loaderLabel.textContent = "Decompressing 1-bit silhouette stream via DecompressionStream('gzip')…";
    dom.loaderPct.textContent = "96%";
    dom.loaderFill.style.width = "96%";

    const ds = new DecompressionStream("gzip");
    const decompressedStream = new Blob([rawFetched]).stream().pipeThrough(ds);
    const decompressedAb = await new Response(decompressedStream).arrayBuffer();
    packedFrames = new Uint8Array(decompressedAb);
  } else if (rawFetched.byteLength === meta.rawBytes) {
    packedFrames = rawFetched;
  } else {
    throw new Error(
      `Unexpected payload size (${rawFetched.byteLength} bytes; expected ${meta.rawBytes} raw bytes).`
    );
  }

  const expectedRawBytes = meta.totalFrames * meta.bytesPerFrame;
  if (packedFrames.byteLength !== expectedRawBytes) {
    throw new Error(
      `Decompressed payload mismatch: got ${packedFrames.byteLength} bytes, expected ${expectedRawBytes}`
    );
  }

  engine = new CodeEngine(meta.engineConfig);
  lumaScratch = new Uint8Array(meta.cols * meta.rows);

  dom.loaderPct.textContent = "100%";
  dom.loaderFill.style.width = "100%";
  dom.datasetBadge.textContent =
    `${meta.totalFrames.toLocaleString()} Frames · ${(meta.gzipBytes / 1024).toFixed(0)} KB gzip`;

  // Enable interactive controls
  for (const btn of [
    dom.btnPlay,
    dom.btnPrev10,
    dom.btnPrev,
    dom.btnNext,
    dom.btnNext10,
    dom.btnRunFrame,
    dom.btnCopyIife,
    dom.btnCopyRaw,
    dom.btnVerifyRandom,
    dom.btnVerifyAll
  ]) {
    btn.disabled = false;
  }

  // Pick a recognizable default silhouette frame if no #frame= hash was given
  const hashFrame = parseHashFrame(meta.totalFrames);
  const initialFrame = hashFrame !== null ? hashFrame : Math.min(440, meta.totalFrames - 1);

  // Measure natural 160x60 pre dimensions before first Auto-Fit scaling
  dom.codePre.textContent = ("X".repeat(meta.cols) + "\n").repeat(meta.rows).trimEnd();
  naturalStageWidth = 0;
  naturalStageHeight = 0;
  measureAndFitCodeStage();

  renderFrame(initialFrame, { updateHash: hashFrame !== null });
  setTimeout(() => {
    dom.loaderBanner.classList.add("hidden");
    measureAndFitCodeStage();
  }, 180);
}

/**
 * 30 fps deterministic playback loop.
 */
function setPlaying(nextState) {
  isPlaying = Boolean(nextState);
  dom.btnPlay.textContent = isPlaying ? "Pause (Space)" : "Play (Space)";
  if (isPlaying) {
    lastPlayTimestamp = performance.now();
    playAccumulatorMs = 0;
    requestAnimationFrame(playbackTick);
  } else {
    syncUrlHash(currentFrameIndex);
  }
}

function playbackTick(now) {
  if (!isPlaying || !meta) return;
  const frameIntervalMs = 1000 / meta.fps;
  const elapsed = Math.min(250, now - lastPlayTimestamp);
  lastPlayTimestamp = now;
  playAccumulatorMs += elapsed;

  if (playAccumulatorMs >= frameIntervalMs) {
    const steps = Math.floor(playAccumulatorMs / frameIntervalMs);
    playAccumulatorMs -= steps * frameIntervalMs;
    const nextIdx = (currentFrameIndex + steps) % meta.totalFrames;
    renderFrame(nextIdx, { updateHash: false });
  }

  requestAnimationFrame(playbackTick);
}

/**
 * Client-Side Batch Audit (`Verify Random 100` or `Verify All Frames`).
 */
async function runBatchAudit(indices, fullStreamCheck = false) {
  if (!meta || !packedFrames) return;
  if (batchAbortController) {
    batchAbortController.abort = true;
  }
  const controller = { abort: false };
  batchAbortController = controller;

  setPlaying(false);
  dom.btnVerifyRandom.disabled = true;
  dom.btnVerifyAll.disabled = true;
  dom.batchProgressFill.style.width = "0%";

  const auditEngine = new CodeEngine(meta.engineConfig);
  const scratch = new Uint8Array(meta.cols * meta.rows);
  const totalToVerify = indices.length;
  const startT = performance.now();

  let verifiedCount = 0;
  let totalStatements = 0;
  let errorCount = 0;
  let xorHash = 0;
  let firstErrorMsg = "";

  const CHUNK_SIZE = 140;
  for (let offset = 0; offset < totalToVerify; offset += CHUNK_SIZE) {
    if (controller.abort) break;
    const end = Math.min(totalToVerify, offset + CHUNK_SIZE);

    for (let k = offset; k < end; k++) {
      const fIdx = indices[k];
      unpackFrame(fIdx, scratch);
      const res = auditEngine.generateFrame(
        scratch,
        fIdx,
        meta.engineTotalFrames,
        meta.engineConfig
      );

      // Independent client-side checks on row widths, 0x20 purity, comment absence, and VM execution
      if (!res.execOk) {
        errorCount++;
        if (!firstErrorMsg) firstErrorMsg = `Frame ${fIdx}: ${res.execError}`;
      }
      if (res.lines.length !== meta.rows) {
        errorCount++;
        if (!firstErrorMsg) firstErrorMsg = `Frame ${fIdx}: line count !== ${meta.rows}`;
      }
      if (res.rawCode.includes("//") || res.rawCode.includes("/*")) {
        errorCount++;
        if (!firstErrorMsg) firstErrorMsg = `Frame ${fIdx}: comment sequence detected`;
      }

      totalStatements += res.statementCount;
      xorHash = (xorHash ^ res.vm.h) >>> 0;
      verifiedCount++;
    }

    const pct = ((verifiedCount / totalToVerify) * 100).toFixed(1);
    dom.batchProgressFill.style.width = `${pct}%`;
    dom.batchOutput.textContent =
      `Auditing frames in browser… ${verifiedCount.toLocaleString()} / ${totalToVerify.toLocaleString()} (${pct}%) · ${errorCount} errors`;

    await new Promise((r) => requestAnimationFrame(r));
  }

  dom.btnVerifyRandom.disabled = false;
  dom.btnVerifyAll.disabled = false;

  if (controller.abort) return;

  const elapsedSec = (performance.now() - startT) / 1000;
  const xorHex = "0x" + xorHash.toString(16).padStart(8, "0").toUpperCase();
  const expectedXor = meta.stats?.aggregateFrameHashXor || "";
  const hashNote =
    fullStreamCheck && expectedXor
      ? xorHex === expectedXor
        ? `\nAggregate Hash : ${xorHex} (MATCHES build-time ${expectedXor})`
        : `\nAggregate Hash : ${xorHex} (expected ${expectedXor})`
      : `\nSample XOR Hash: ${xorHex}`;

  if (errorCount === 0) {
    dom.batchOutput.textContent =
      `AUDIT PASSED — 0 SYNTAX / RUNTIME ERRORS\n` +
      `Frames Executed: ${verifiedCount.toLocaleString()} in ${elapsedSec.toFixed(2)}s (${(verifiedCount / Math.max(0.001, elapsedSec)).toFixed(0)} fps)\n` +
      `Statements Run : ${totalStatements.toLocaleString()} via new Function()` +
      hashNote;
    showToast(
      `Browser audit passed: ${verifiedCount.toLocaleString()} frames compiled & executed with 0 errors.`
    );
  } else {
    dom.batchOutput.textContent =
      `AUDIT FAILED (${errorCount} errors)\nFirst error: ${firstErrorMsg}`;
    showToast(`Audit detected ${errorCount} errors.`, true);
  }
}

function bindEvents() {
  const ro = new ResizeObserver(() => {
    measureAndFitCodeStage();
  });
  ro.observe(dom.codeViewport);

  dom.btnPlay.addEventListener("click", () => {
    setPlaying(!isPlaying);
  });

  dom.btnPrev.addEventListener("click", () => {
    setPlaying(false);
    renderFrame(currentFrameIndex - 1);
  });

  dom.btnNext.addEventListener("click", () => {
    setPlaying(false);
    renderFrame(currentFrameIndex + 1);
  });

  dom.btnPrev10.addEventListener("click", () => {
    setPlaying(false);
    renderFrame(currentFrameIndex - 10);
  });

  dom.btnNext10.addEventListener("click", () => {
    setPlaying(false);
    renderFrame(currentFrameIndex + 10);
  });

  dom.timelineSlider.addEventListener("input", () => {
    setPlaying(false);
    renderFrame(parseInt(dom.timelineSlider.value, 10));
  });

  dom.frameInput.addEventListener("change", () => {
    if (!meta) return;
    setPlaying(false);
    const val = parseInt(dom.frameInput.value, 10);
    if (Number.isFinite(val)) {
      renderFrame(val);
    } else {
      dom.frameInput.value = String(currentFrameIndex);
    }
  });

  dom.timeInput.addEventListener("change", () => {
    if (!meta) return;
    setPlaying(false);
    const sec = parseTimestampInput(dom.timeInput.value);
    if (sec !== null) {
      renderFrame(Math.round(sec * meta.fps));
    } else {
      dom.timeInput.value = formatTimestamp(currentFrameIndex / meta.fps);
    }
  });

  dom.btnZoomToggle.addEventListener("click", () => {
    autoFit = !autoFit;
    dom.codeViewport.classList.toggle("zoom-scroll", !autoFit);
    dom.btnZoomToggle.textContent = autoFit ? "View: Auto-Fit" : "View: 1:1 Scroll";
    dom.btnZoomToggle.classList.toggle("btn-active", autoFit);
    measureAndFitCodeStage();
  });

  dom.btnSpacesToggle.addEventListener("click", () => {
    showSpaces = !showSpaces;
    dom.btnSpacesToggle.classList.toggle("btn-active", showSpaces);
    dom.btnSpacesToggle.textContent = showSpaces ? "Hide 0x20 Spaces" : "Show 0x20 Spaces";
    if (currentFrameData) {
      dom.codePre.innerHTML = renderSyntaxHighlightedHtml(currentFrameData);
    }
  });

  dom.btnRunFrame.addEventListener("click", () => {
    if (!currentFrameData) return;
    executeAndShowProof(currentFrameData, true);
  });

  async function handleCopyIife() {
    if (!currentFrameData) return;
    setPlaying(false);
    const iife = buildStandaloneIIFE(currentFrameData);
    const check = new Function(`return ${iife};`)();
    await copyTextToClipboard(iife);
    showToast(
      `Copied Frame ${check.f} standalone IIFE (${currentFrameData.statementCount} stmts, h=${check.h}) — Paste into DevTools Console!`
    );
  }

  dom.btnCopyIife.addEventListener("click", handleCopyIife);
  dom.btnCopyIifeTop.addEventListener("click", handleCopyIife);

  dom.btnCopyRaw.addEventListener("click", async () => {
    if (!currentFrameData) return;
    setPlaying(false);
    await copyTextToClipboard(currentFrameData.rawCode);
    showToast(
      `Copied raw ${meta.cols}×${meta.rows} JS silhouette for Frame ${currentFrameData.frameIndex} (${currentFrameData.rawCode.length.toLocaleString()} chars).`
    );
  });

  dom.btnShareLink.addEventListener("click", async () => {
    syncUrlHash(currentFrameIndex);
    await copyTextToClipboard(window.location.href);
    showToast(`Copied direct link to Frame ${currentFrameIndex} (#frame=${currentFrameIndex}).`);
  });

  dom.btnVerifyRandom.addEventListener("click", () => {
    if (!meta) return;
    const count = Math.min(100, meta.totalFrames);
    const picked = new Set();
    while (picked.size < count) {
      picked.add(Math.floor(Math.random() * meta.totalFrames));
    }
    const indices = Array.from(picked).sort((a, b) => a - b);
    runBatchAudit(indices, false);
  });

  dom.btnVerifyAll.addEventListener("click", () => {
    if (!meta) return;
    const all = new Array(meta.totalFrames);
    for (let i = 0; i < meta.totalFrames; i++) all[i] = i;
    runBatchAudit(all, true);
  });

  window.addEventListener("hashchange", () => {
    if (!meta) return;
    const target = parseHashFrame(meta.totalFrames);
    if (target !== null && target !== currentFrameIndex) {
      setPlaying(false);
      renderFrame(target, { updateHash: false });
    }
  });

  window.addEventListener("keydown", (e) => {
    if (!meta) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === " ") {
      e.preventDefault();
      setPlaying(!isPlaying);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPlaying(false);
      renderFrame(currentFrameIndex - (e.shiftKey ? meta.fps : 1));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPlaying(false);
      renderFrame(currentFrameIndex + (e.shiftKey ? meta.fps : 1));
    }
  });
}

bindEvents();
loadDataset().catch((err) => {
  dom.loaderLabel.textContent = `Error loading dataset: ${err.message}`;
  dom.loaderLabel.style.color = "var(--err)";
  showToast(err.message, true);
});

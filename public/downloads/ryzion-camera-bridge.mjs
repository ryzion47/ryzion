#!/usr/bin/env node
/**
 * Ryzion Camera Bridge
 *
 * Sends photos from a folder on this computer into a Ryzion gallery album while you shoot.
 * Point your camera's tethering software (Canon EOS Utility, Sony Imaging Edge, Nikon NX
 * Tether, Lightroom or Capture One auto-import) at a folder, run this bridge on that folder,
 * and every new photo appears in the album — and in guests' selfie search — within seconds.
 *
 *   node ryzion-camera-bridge.mjs --folder "/path/to/folder" --server https://app.ryzionos.com
 *
 * It asks for the camera token from the album's "Connect a camera" panel (or reads it from the
 * RYZION_CAMERA_TOKEN environment variable). Needs Node.js 18 or newer; nothing else to install.
 *
 * What it guarantees:
 *   - a photo is uploaded only once it has finished saving (its size has stopped changing);
 *   - a photo is never uploaded twice, even if you stop and restart the bridge;
 *   - if the venue internet drops, it keeps retrying (up to once a minute) until it's back;
 *   - it stops with a clear message if the token is revoked/expired or storage is full.
 *
 * Talks only to the three ingest endpoints (sign → PUT to storage → finalize) plus /process,
 * the same flow documented in src/lib/storage/ingest.server.ts.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

export const VERSION = "0.1.0";
export const TOKEN_PREFIX = "ryz_ing_";
const DEFAULT_SERVER = "https://app.ryzionos.com";

// Keep in step with IMAGE_EXT in src/lib/storage/ingest.server.ts — the server rejects anything
// else. Camera RAW goes up as octet-stream; the server recognises it by extension.
const CONTENT_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  tif: "image/tiff",
  tiff: "image/tiff",
};
const RAW_EXT = new Set([
  "cr2",
  "cr3",
  "nef",
  "nrw",
  "arw",
  "sr2",
  "srf",
  "raf",
  "orf",
  "rw2",
  "pef",
  "dng",
  "srw",
  "x3f",
  "3fr",
  "iiq",
]);

/** The content type to upload a file as, or null if it isn't a photo we send. */
export function contentTypeFor(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (CONTENT_TYPES[ext]) return CONTENT_TYPES[ext];
  if (RAW_EXT.has(ext)) return "application/octet-stream";
  return null;
}

/** Photos only, and never hidden files (macOS "._IMG_0001.JPG" sidecars, ".DS_Store"). */
export function isPhoto(file) {
  return !path.basename(file).startsWith(".") && contentTypeFor(file) !== null;
}

/** Wait before retry number `attempt` (1-based): 2s, 4s, 8s … capped at a minute. */
export function retryDelayMs(attempt, baseMs = 2000) {
  return Math.min(60_000, baseMs * 2 ** Math.max(0, attempt - 1));
}

/** The bridge must stop: bad/revoked/expired token, or storage full. */
export class FatalError extends Error {}
/** This file will never upload (e.g. a type the server refuses). Skip it for good. */
class SkipError extends Error {}
/** Worth trying again later: network down, server busy, a hiccup at storage. */
class RetryableError extends Error {}

function expandHome(p) {
  return p === "~" || p.startsWith("~/") ? path.join(os.homedir(), p.slice(1)) : p;
}

async function listFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out; // a subfolder vanished mid-scan; the next scan catches up
  }
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full)));
    else if (e.isFile() && isPhoto(full)) out.push(full);
  }
  return out;
}

/**
 * Create a bridge for one folder → one album.
 *
 * Options (the test-only ones keep the suite fast and deterministic):
 *   server, token, folder        required
 *   concurrency = 2              uploads in flight at once
 *   onlyNew = false              ignore photos already in the folder at start
 *   stateDir                     where the "already sent" list lives (default ~/.ryzion-camera-bridge)
 *   settleMs = 1500              a file must be this old and unchanged across two scans to be sent
 *   retryBaseMs = 2000           first retry delay
 *   processEvery = 5             call /process after this many uploads (and after each busy scan)
 *   fetchImpl = fetch, now = Date.now, log, onStatus
 */
export function createBridge(options) {
  const {
    server,
    token,
    folder,
    concurrency = 2,
    onlyNew = false,
    stateDir = path.join(os.homedir(), ".ryzion-camera-bridge"),
    settleMs = 1500,
    retryBaseMs = 2000,
    processEvery = 5,
    fetchImpl = globalThis.fetch,
    now = Date.now,
    log = () => {},
    onStatus = () => {},
  } = options;

  const base = String(server).replace(/\/+$/, "");
  const root = path.resolve(expandHome(folder));

  // One "already sent" list per folder + server + token, so a new event's token in the same
  // folder starts fresh while a restart with the same token never re-sends.
  const stateKey = createHash("sha256")
    .update(`${base}\n${root}\n${createHash("sha256").update(token).digest("hex")}`)
    .digest("hex")
    .slice(0, 16);
  const stateFile = path.join(stateDir, `sent-${stateKey}.json`);

  /** relative path|size → true. A re-shot file under the same name has a different size. */
  let sent = {};
  let stateLoaded = false;
  let firstScan = true;
  const lastSeen = new Map(); // file → { size, mtimeMs } from the previous scan
  const retries = new Map(); // file → { attempts, nextAt, error }
  const stats = { sent: 0, waiting: 0, retrying: 0, skipped: 0 };
  let uploadsSinceProcess = 0;
  let running = false;

  const keyFor = (file, size) => `${path.relative(root, file)}|${size}`;
  const status = () => onStatus({ ...stats, retrying: retries.size, waiting: stats.waiting });

  async function loadState() {
    if (stateLoaded) return;
    stateLoaded = true;
    try {
      sent = JSON.parse(await fs.readFile(stateFile, "utf8")).sent ?? {};
    } catch {
      sent = {};
    }
  }

  // Uploads run in parallel, so saves are queued one after another: two writes racing on the
  // same file is how a finished upload once got reported as a failure.
  let saving = Promise.resolve();
  let tmpSeq = 0;
  async function writeState() {
    await fs.mkdir(stateDir, { recursive: true });
    const tmp = `${stateFile}.${process.pid}.${++tmpSeq}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ version: 1, folder: root, server: base, sent }));
    await fs.rename(tmp, stateFile); // atomic: a crash mid-write never corrupts the list
  }
  function saveState() {
    saving = saving.then(writeState, writeState);
    return saving;
  }
  /** Save, but never let a save problem be mistaken for a failed upload. */
  async function persist() {
    try {
      await saveState();
    } catch (e) {
      log(`(couldn't save the sent list: ${e.message} — will try again with the next photo)`);
    }
  }

  async function call(endpoint, body) {
    let res;
    try {
      res = await fetchImpl(`${base}/api/public/ingest/${endpoint}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new RetryableError(`can't reach ${base} (${e?.cause?.code ?? e.message})`);
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    const message = data.error || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403 || res.status === 402) {
      throw new FatalError(message);
    }
    if (res.status === 400 || res.status === 415) throw new SkipError(message);
    throw new RetryableError(message); // 404/409 (start the file over), 429, 5xx
  }

  async function uploadFile(file, size) {
    const contentType = contentTypeFor(file);
    const signed = await call("sign", {
      filename: path.basename(file).slice(0, 200),
      contentType,
      size,
    });
    const bytes = await fs.readFile(file);
    let put;
    try {
      put = await fetchImpl(signed.uploadUrl, {
        method: signed.method || "PUT",
        headers: signed.headers || { "content-type": contentType },
        body: bytes,
      });
    } catch (e) {
      throw new RetryableError(`upload interrupted (${e?.cause?.code ?? e.message})`);
    }
    if (!put.ok) throw new RetryableError(`storage refused the upload (HTTP ${put.status})`);
    await call("finalize", { assetId: signed.assetId });
  }

  /** Make photos guest-searchable now rather than at the next daily cron. Best effort. */
  async function kickProcessing() {
    uploadsSinceProcess = 0;
    try {
      await call("process");
    } catch (e) {
      if (e instanceof FatalError) throw e;
      log(`(couldn't trigger indexing right now: ${e.message} — it will run on its own)`);
    }
  }

  /** Files that are fully written, not yet sent, and not waiting out a retry delay. */
  async function scan() {
    await loadState();
    const files = await listFiles(root);
    const ready = [];
    const t = now();
    for (const file of files) {
      let st;
      try {
        st = await fs.stat(file);
      } catch {
        continue;
      }
      const key = keyFor(file, st.size);
      if (sent[key]) continue;
      if (firstScan && onlyNew) {
        sent[key] = "existing";
        continue;
      }
      const prev = lastSeen.get(file);
      lastSeen.set(file, { size: st.size, mtimeMs: st.mtimeMs });
      // Still being written by the tethering software: wait for a quiet scan.
      const settled =
        prev &&
        prev.size === st.size &&
        prev.mtimeMs === st.mtimeMs &&
        st.size > 0 &&
        // mtime has sub-millisecond precision and the clock doesn't, so floor it: otherwise a
        // file written within the current millisecond looks like it's from the future.
        t >= Math.floor(st.mtimeMs) + settleMs;
      if (!settled) continue;
      const retry = retries.get(file);
      if (retry && retry.nextAt > t) continue;
      ready.push({ file, size: st.size });
    }
    if (firstScan && onlyNew) await saveState();
    firstScan = false;
    return ready;
  }

  /**
   * One pass: scan the folder and upload everything that's ready, `concurrency` at a time.
   * Throws FatalError when the bridge has to stop.
   */
  async function runOnce() {
    const ready = await scan();
    stats.waiting = ready.length;
    status();
    let uploadedThisPass = 0;
    let fatal = null;

    const worker = async () => {
      while (ready.length && !fatal) {
        const { file, size } = ready.shift();
        const name = path.relative(root, file);
        let uploadError = null;
        try {
          await uploadFile(file, size);
        } catch (e) {
          uploadError = e;
        }

        if (!uploadError) {
          // Recorded in memory first, so even if saving fails this run never re-sends it.
          sent[keyFor(file, size)] = new Date(now()).toISOString();
          retries.delete(file);
          stats.sent++;
          uploadedThisPass++;
          uploadsSinceProcess++;
          log(`✓ ${name}`);
          await persist();
          if (uploadsSinceProcess >= processEvery) {
            try {
              await kickProcessing();
            } catch (e) {
              fatal = e;
            }
          }
        } else if (uploadError instanceof FatalError) {
          fatal = uploadError;
        } else if (uploadError instanceof SkipError) {
          sent[keyFor(file, size)] = `skipped: ${uploadError.message}`;
          retries.delete(file);
          stats.skipped++;
          log(`– skipped ${name}: ${uploadError.message}`);
          await persist();
        } else {
          const attempts = (retries.get(file)?.attempts ?? 0) + 1;
          const delay = retryDelayMs(attempts, retryBaseMs);
          retries.set(file, { attempts, nextAt: now() + delay, error: uploadError.message });
          log(`↻ ${name}: ${uploadError.message} — retrying in ${Math.round(delay / 1000)}s`);
        }
        stats.waiting = ready.length;
        status();
      }
    };

    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
    if (fatal) throw fatal;
    if (uploadedThisPass > 0 && uploadsSinceProcess > 0) await kickProcessing();
    return uploadedThisPass;
  }

  /** Confirm the token works before watching, so a bad paste fails in seconds, not silently. */
  async function verify() {
    try {
      await call("process");
    } catch (e) {
      if (e instanceof FatalError) throw e;
      throw new FatalError(`Can't connect to ${base}: ${e.message}`);
    }
  }

  async function start({ intervalMs = 2000 } = {}) {
    running = true;
    while (running) {
      await runOnce();
      if (running) await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  function stop() {
    running = false;
  }

  return { runOnce, start, stop, verify, stats, stateFile };
}

// ─── Command line ──────────────────────────────────────────────────────────────────────────

const HELP = `Ryzion Camera Bridge ${VERSION}

Sends photos from a folder into a Ryzion gallery album as they're shot.

  node ryzion-camera-bridge.mjs --folder <path> [--server <url>] [--only-new]

  --folder <path>   Folder your tethering software saves photos into (required)
  --server <url>    Your Ryzion address (default ${DEFAULT_SERVER})
  --only-new        Skip photos already in the folder; send only new shots
  --token <token>   Camera token (safer: paste it when asked, or set RYZION_CAMERA_TOKEN)
  --help            Show this help
`;

export function parseArgs(argv) {
  const opts = { onlyNew: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--folder") opts.folder = argv[++i];
    else if (a === "--server") opts.server = argv[++i];
    else if (a === "--token") opts.token = argv[++i];
    else if (a === "--only-new") opts.onlyNew = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--version") opts.version = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

async function askForToken() {
  const { createInterface } = await import("node:readline/promises");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (
      await rl.question("Paste the camera token from the album's Connect a camera panel: ")
    ).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${e.message}\n\n${HELP}`);
    process.exit(2);
  }
  if (opts.help) return console.log(HELP);
  if (opts.version) return console.log(VERSION);
  if (!opts.folder) {
    console.error(`Tell me which folder to watch with --folder.\n\n${HELP}`);
    process.exit(2);
  }

  const folder = path.resolve(expandHome(opts.folder));
  try {
    if (!(await fs.stat(folder)).isDirectory()) throw new Error();
  } catch {
    console.error(`Folder not found: ${folder}`);
    process.exit(2);
  }

  const token = (opts.token || process.env.RYZION_CAMERA_TOKEN || (await askForToken())).trim();
  if (!token.startsWith(TOKEN_PREFIX)) {
    console.error(`That doesn't look like a camera token (they start with "${TOKEN_PREFIX}").`);
    process.exit(2);
  }

  const server = opts.server || DEFAULT_SERVER;
  let lastLine = "";
  const bridge = createBridge({
    server,
    token,
    folder,
    onlyNew: opts.onlyNew,
    log: (line) => console.log(line),
    onStatus: (s) => {
      const line = `Sent ${s.sent} · Waiting ${s.waiting} · Retrying ${s.retrying}${s.skipped ? ` · Skipped ${s.skipped}` : ""}`;
      if (line !== lastLine) {
        lastLine = line;
        console.log(`  ${line}`);
      }
    },
  });

  console.log(`Ryzion Camera Bridge ${VERSION}`);
  console.log(`Checking the token with ${server} …`);
  try {
    await bridge.verify();
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
  console.log(`✓ Connected. Watching ${folder}`);
  console.log(`  New photos are sent as soon as they finish saving. Press Ctrl+C to stop.\n`);

  process.on("SIGINT", () => {
    console.log("\nStopping — photos not yet sent will go next time you start the bridge.");
    bridge.stop();
    process.exit(0);
  });

  try {
    await bridge.start();
  } catch (e) {
    if (e instanceof FatalError) {
      console.error(`\n✗ Stopped: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

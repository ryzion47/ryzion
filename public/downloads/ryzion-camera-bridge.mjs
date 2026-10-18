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
import { createHash, randomInt } from "node:crypto";
import net from "node:net";
import { pathToFileURL } from "node:url";

export const VERSION = "0.1.0";
export const TOKEN_PREFIX = "ryz_ing_";
const DEFAULT_SERVER = "https://app.ryzionos.com";
const DEFAULT_FTP_FOLDER = "~/Pictures/Ryzion-Event";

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

// ─── Camera FTP ────────────────────────────────────────────────────────────────────────────
//
// Pro cameras (Sony a7 IV / a1 / a9, Nikon Z8 / Z9, Canon R5 / R3 and others) can send every
// shot over Wi-Fi to an FTP server as you shoot. This is a small FTP server built on Node's
// own `net` module (so the bridge stays one file with nothing to install) that only does what
// a camera needs: log in, pick a folder, and upload files. Everything it receives is written
// into the watched folder, where the uploader above sends it to the album.
//
// Deliberately limited:
//   - uploads only — nothing can be downloaded, listed back, or deleted from the laptop;
//   - every file lands flat in the watched folder, whatever directory the camera asks for, so
//     a path in a file name can never escape the folder;
//   - plain FTP on the local network with a random password per run (FTPS/SFTP are not
//     supported; set the camera to plain FTP);
//   - the data connection must come from the same device as the login.

/** A camera's file name, made safe to write into the folder, or null if unusable. */
export function safeFtpFileName(raw) {
  const base = String(raw ?? "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    // control characters and characters Windows/macOS file names can't hold
    .replace(/[\u0000-\u001f<>:"|?*]/g, "")
    .replace(/^\.+/, "") // never a hidden file (the uploader ignores those)
    .trim()
    .slice(0, 200);
  return base && base !== "." && base !== ".." ? base : null;
}

const normaliseIp = (ip) => String(ip ?? "").replace(/^::ffff:/, "");

async function sha1OfFile(file) {
  return createHash("sha1")
    .update(await fs.readFile(file))
    .digest("hex");
}

/** This computer's local network addresses, for the camera's "server" setting. */
export function localIpv4Addresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
}

/**
 * Start the camera FTP server. Resolves to { port, close() } once listening.
 *
 *   root      folder received photos are written into (the bridge's watched folder)
 *   user      login name (default "ryzion")
 *   password  login password (required)
 *   port      0 picks a free port (tests); the CLI uses 2121
 */
export function startFtpServer({
  root,
  user = "ryzion",
  password,
  port = 2121,
  host = "0.0.0.0",
  log = () => {},
  dataTimeoutMs = 30_000,
}) {
  if (!password) throw new Error("startFtpServer needs a password");
  const folder = path.resolve(expandHome(root));
  const sockets = new Set();
  const dataServers = new Set();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    handleSession(socket);
  });

  function handleSession(socket) {
    let pendingUser = null;
    let authed = false;
    let failedLogins = 0;
    let cwd = "/";
    let renameFrom = null;
    /** () => Promise<net.Socket> for the next transfer, set by PASV/EPSV/PORT/EPRT. */
    let openData = null;
    let passiveServer = null;
    const clientIp = normaliseIp(socket.remoteAddress);

    const reply = (code, text) => {
      if (!socket.destroyed) socket.write(`${code} ${text}\r\n`);
    };

    const closePassive = () => {
      if (passiveServer) {
        passiveServer.close();
        dataServers.delete(passiveServer);
        passiveServer = null;
      }
    };

    const withTimeout = (promise, what) =>
      Promise.race([
        promise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`${what} timed out`)), dataTimeoutMs),
        ),
      ]);

    async function startPassive() {
      closePassive();
      const srv = net.createServer();
      dataServers.add(srv);
      let accept;
      const conn = new Promise((resolve) => (accept = resolve));
      srv.on("connection", (s) => {
        // Only the device that logged in may open the data connection.
        if (normaliseIp(s.remoteAddress) !== clientIp) return s.destroy();
        accept(s);
      });
      await new Promise((resolve, reject) => {
        srv.once("error", reject);
        srv.listen(0, host, resolve);
      });
      passiveServer = srv;
      openData = () => conn;
      return srv.address().port;
    }

    function startActive(ip, dataPort) {
      closePassive();
      // Refuse to connect anywhere but the camera itself (no FTP "bounce" through the laptop).
      if (normaliseIp(ip) !== clientIp || !(dataPort > 0 && dataPort < 65536)) return false;
      openData = () =>
        new Promise((resolve, reject) => {
          const s = net.connect(dataPort, ip, () => resolve(s));
          s.once("error", reject);
        });
      return true;
    }

    async function takeData() {
      if (!openData) throw new Error("no data connection");
      const open = openData;
      openData = null;
      const data = await withTimeout(open(), "data connection");
      data.on("error", () => {});
      return data;
    }

    async function receive(fileName) {
      const target = path.join(folder, fileName);
      const part = path.join(folder, `.${fileName}.${process.pid}.${Date.now()}.part`);
      reply(150, "Ok to send data.");
      try {
        const data = await takeData();
        const { pipeline } = await import("node:stream/promises");
        const { createWriteStream } = await import("node:fs");
        await withTimeout(pipeline(data, createWriteStream(part)), "upload");
        closePassive();
        const kept = await keepReceived(part, target);
        reply(226, "Transfer complete.");
        log(`📷 received ${path.basename(kept)}`);
      } catch (e) {
        closePassive();
        await fs.rm(part, { force: true });
        reply(451, `Upload failed: ${e.message}`);
      }
    }

    /**
     * Move a finished upload into place. A camera re-sending a photo it already sent (same name,
     * same bytes) is dropped so it isn't uploaded twice; a different photo with the same name
     * (two cameras both at IMG_0001.JPG) is kept as IMG_0001-2.JPG.
     */
    async function keepReceived(part, target) {
      const ext = path.extname(target);
      const stem = target.slice(0, target.length - ext.length);
      const partHash = await sha1OfFile(part);
      for (let n = 1; ; n++) {
        const candidate = n === 1 ? target : `${stem}-${n}${ext}`;
        let existing = null;
        try {
          existing = await fs.stat(candidate);
        } catch {
          await fs.rename(part, candidate);
          return candidate;
        }
        if (existing.isFile() && (await sha1OfFile(candidate)) === partHash) {
          await fs.rm(part, { force: true });
          return candidate; // identical re-send
        }
      }
    }

    async function sendList(lines) {
      reply(150, "Here comes the listing.");
      try {
        const data = await takeData();
        await new Promise((resolve) => data.end(lines.map((l) => `${l}\r\n`).join(""), resolve));
        closePassive();
        reply(226, "Listing sent.");
      } catch (e) {
        closePassive();
        reply(425, `Can't open data connection: ${e.message}`);
      }
    }

    async function handle(line) {
      const space = line.indexOf(" ");
      const cmd = (space === -1 ? line : line.slice(0, space)).toUpperCase();
      const arg = space === -1 ? "" : line.slice(space + 1);

      // Allowed before login.
      if (cmd === "USER") {
        pendingUser = arg;
        authed = false;
        return reply(331, "Password required.");
      }
      if (cmd === "PASS") {
        if (pendingUser === user && arg === password) {
          authed = true;
          return reply(230, "Logged in. Ready for photos.");
        }
        failedLogins++;
        reply(530, "Login incorrect. Check the user name and password the bridge printed.");
        if (failedLogins >= 5) socket.end();
        return;
      }
      if (cmd === "QUIT") {
        reply(221, "Goodbye.");
        return socket.end();
      }
      if (cmd === "AUTH") {
        return reply(502, "TLS is not supported. Set the camera to plain FTP (not FTPS/SFTP).");
      }
      if (cmd === "FEAT") {
        if (!socket.destroyed) {
          socket.write("211-Features:\r\n PASV\r\n EPSV\r\n SIZE\r\n UTF8\r\n211 End\r\n");
        }
        return;
      }
      if (cmd === "SYST") return reply(215, "UNIX Type: L8");
      if (cmd === "NOOP") return reply(200, "OK.");
      if (cmd === "OPTS") return reply(200, "OK.");
      if (!authed) return reply(530, "Please log in with USER and PASS.");

      switch (cmd) {
        case "PWD":
        case "XPWD":
          return reply(257, `"${cwd}" is the current directory.`);
        case "CWD":
        case "XCWD":
          // Directories are virtual: whatever the camera asks for, photos land in the folder.
          cwd = arg.startsWith("/") ? arg : path.posix.join(cwd, arg || "/");
          return reply(250, "Directory changed.");
        case "CDUP":
        case "XCUP":
          cwd = path.posix.dirname(cwd);
          return reply(250, "Directory changed.");
        case "MKD":
        case "XMKD":
          return reply(257, `"${path.posix.join(cwd, arg)}" created.`);
        case "TYPE":
        case "MODE":
        case "STRU":
          return reply(200, "OK.");
        case "ALLO":
          return reply(202, "No storage allocation necessary.");
        case "PASV": {
          const dataPort = await startPassive();
          const ip = normaliseIp(socket.localAddress).split(".").join(",");
          return reply(
            227,
            `Entering Passive Mode (${ip},${Math.floor(dataPort / 256)},${dataPort % 256}).`,
          );
        }
        case "EPSV": {
          const dataPort = await startPassive();
          return reply(229, `Entering Extended Passive Mode (|||${dataPort}|).`);
        }
        case "PORT": {
          const p = arg.split(",").map(Number);
          const ok = p.length === 6 && startActive(p.slice(0, 4).join("."), p[4] * 256 + p[5]);
          return ok ? reply(200, "PORT command successful.") : reply(501, "Bad PORT address.");
        }
        case "EPRT": {
          const [, , ip, dataPort] = arg.split(arg[0] || "|");
          return startActive(ip, Number(dataPort))
            ? reply(200, "EPRT command successful.")
            : reply(501, "Bad EPRT address.");
        }
        case "STOR": {
          const name = safeFtpFileName(arg);
          if (!name) return reply(553, "File name not allowed.");
          if (!openData) return reply(425, "Use PASV first (turn on passive mode in the camera).");
          return receive(name);
        }
        case "SIZE": {
          const name = safeFtpFileName(arg);
          try {
            const st = await fs.stat(path.join(folder, name ?? ""));
            return st.isFile() ? reply(213, String(st.size)) : reply(550, "Not a file.");
          } catch {
            return reply(550, "No such file.");
          }
        }
        case "LIST":
        case "NLST":
        case "MLSD":
          // Nothing to show: this server only receives. Cameras that check the folder first
          // just see it empty.
          if (!openData) return reply(425, "Use PASV first.");
          return sendList([]);
        case "RNFR": {
          const name = safeFtpFileName(arg);
          try {
            await fs.access(path.join(folder, name ?? ""));
            renameFrom = name;
            return reply(350, "Ready for RNTO.");
          } catch {
            return reply(550, "No such file.");
          }
        }
        case "RNTO": {
          const to = safeFtpFileName(arg);
          if (!renameFrom || !to) return reply(503, "RNFR first.");
          const from = path.join(folder, renameFrom);
          const same = renameFrom === to;
          renameFrom = null;
          // Renaming a file to itself must be a no-op: keepReceived would see an "identical
          // re-send" and remove it.
          if (same) return reply(250, "Renamed.");
          try {
            const kept = await keepReceived(from, path.join(folder, to));
            log(`📷 received ${path.basename(kept)}`);
            return reply(250, "Renamed.");
          } catch (e) {
            return reply(553, `Rename failed: ${e.message}`);
          }
        }
        case "DELE":
        case "RMD":
          return reply(550, "Deleting isn't allowed on the Ryzion bridge.");
        case "REST":
        case "APPE":
          return reply(502, "Resuming uploads isn't supported; the camera will resend the file.");
        case "ABOR":
          closePassive();
          return reply(226, "Aborted.");
        default:
          return reply(502, `${cmd} not supported.`);
      }
    }

    // Commands are handled strictly one after another, as FTP requires.
    let queue = Promise.resolve();
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let nl;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).replace(/\r$/, "");
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        queue = queue.then(() => handle(line)).catch((e) => reply(451, e.message));
      }
      if (buffer.length > 4096) socket.destroy(); // not an FTP client
    });
    socket.on("close", closePassive);
    reply(220, "Ryzion Camera Bridge ready for photos.");
  }

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () =>
      resolve({
        port: server.address().port,
        close: () =>
          new Promise((done) => {
            for (const s of sockets) s.destroy();
            for (const d of dataServers) d.close();
            server.close(() => done());
          }),
      }),
    );
  });
}

// ─── Command line ──────────────────────────────────────────────────────────────────────────

const HELP = `Ryzion Camera Bridge ${VERSION}

Sends photos from a folder into a Ryzion gallery album as they're shot.

  Tethered camera (USB or the camera maker's app saves into a folder):
    node ryzion-camera-bridge.mjs --folder <path> [--server <url>]

  Camera FTP over Wi-Fi (no cable; the camera sends straight to this computer):
    node ryzion-camera-bridge.mjs --ftp [--folder <path>] [--server <url>]

  --folder <path>       Folder to watch (tethered mode, required) or to keep FTP photos in
                        (FTP mode, default ${DEFAULT_FTP_FOLDER})
  --ftp                 Start a camera FTP server; prints the settings to enter in the camera
  --ftp-port <n>        FTP port (default 2121)
  --ftp-password <pw>   FTP password (default: a new random 6-digit one each run)
  --server <url>        Your Ryzion address (default ${DEFAULT_SERVER})
  --only-new            Skip photos already in the folder; send only new shots
  --token <token>       Camera token (safer: paste it when asked, or set RYZION_CAMERA_TOKEN)
  --help                Show this help
`;

export function parseArgs(argv) {
  const opts = { onlyNew: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--folder") opts.folder = argv[++i];
    else if (a === "--server") opts.server = argv[++i];
    else if (a === "--token") opts.token = argv[++i];
    else if (a === "--only-new") opts.onlyNew = true;
    else if (a === "--ftp") opts.ftp = true;
    else if (a === "--ftp-port") opts.ftpPort = Number(argv[++i]);
    else if (a === "--ftp-password") opts.ftpPassword = argv[++i];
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
  if (!opts.folder && !opts.ftp) {
    console.error(`Tell me which folder to watch with --folder.\n\n${HELP}`);
    process.exit(2);
  }

  // In FTP mode the folder is just where received photos are kept, so a sensible default is
  // fine and it's created if missing. In folder mode it must already exist: a typo should fail
  // loudly rather than silently watching an empty new folder.
  const folder = path.resolve(expandHome(opts.folder || DEFAULT_FTP_FOLDER));
  if (opts.ftp) await fs.mkdir(folder, { recursive: true });
  try {
    if (!(await fs.stat(folder)).isDirectory()) throw new Error();
  } catch {
    console.error(`Folder not found: ${folder}`);
    process.exit(2);
  }
  if (opts.ftpPort !== undefined && !(opts.ftpPort > 0 && opts.ftpPort < 65536)) {
    console.error("--ftp-port must be a number between 1 and 65535.");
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

  let ftp = null;
  if (opts.ftp) {
    const password = opts.ftpPassword || String(randomInt(100000, 1000000));
    try {
      ftp = await startFtpServer({
        root: folder,
        password,
        port: opts.ftpPort ?? 2121,
        log: (line) => console.log(line),
      });
    } catch (e) {
      console.error(
        `✗ Couldn't start the camera FTP server: ${e.message}` +
          (e.code === "EADDRINUSE"
            ? " (another program is using that port — try --ftp-port 2122)"
            : ""),
      );
      process.exit(1);
    }
    const ips = localIpv4Addresses();
    console.log(
      `\n📷 Camera FTP is on. Enter these in the camera's FTP / network transfer settings:`,
    );
    console.log(
      `     Server / Host:   ${ips.length ? ips.join("  or  ") : "(this computer's Wi-Fi IP address)"}`,
    );
    console.log(`     Port:            ${ftp.port}`);
    console.log(`     User name:       ryzion`);
    console.log(`     Password:        ${password}`);
    console.log(`     Passive mode:    ON`);
    console.log(`     Secure (FTPS):   OFF  — plain FTP`);
    console.log(`     Directory:       anything (e.g. /)`);
    console.log(`   The camera and this computer must be on the same Wi-Fi or phone hotspot.`);
    console.log(
      `   If your computer asks to allow incoming connections for "node", click Allow.\n`,
    );
  }
  console.log(`  New photos are sent as soon as they finish saving. Press Ctrl+C to stop.\n`);

  process.on("SIGINT", async () => {
    console.log("\nStopping — photos not yet sent will go next time you start the bridge.");
    bridge.stop();
    if (ftp) await ftp.close();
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

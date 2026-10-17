// End-to-end tests for the downloadable camera bridge (public/downloads/ryzion-camera-bridge.mjs).
// They run the real bridge against a stand-in Ryzion server on localhost that implements the
// three ingest endpoints plus a storage PUT target, with real files in a temp folder.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The bridge is a plain-JS file shipped as a download, outside the TS project, so it is loaded
// by path rather than a typed import. This runs the exact file photographers download.
const bridgeModule: any = await import(
  /* @vite-ignore */ pathToFileURL(
    path.resolve(__dirname, "../../public/downloads/ryzion-camera-bridge.mjs"),
  ).href
);
const { createBridge, contentTypeFor, isPhoto, parseArgs, retryDelayMs, FatalError } = bridgeModule;

const TOKEN = "ryz_ing_test_token_for_the_fake_server";

type Calls = {
  sign: { filename: string; contentType: string; size: number }[];
  put: { assetId: string; bytes: number; contentType: string | undefined }[];
  finalize: string[];
  process: number;
};
type Fake = {
  server: http.Server & { base: string };
  calls: Calls;
  state: { putFailures: number; revoked: boolean };
};

function startFakeServer({ putFailures = 0 } = {}): Promise<Fake> {
  const calls: Calls = { sign: [], put: [], finalize: [], process: 0 };
  const state = { putFailures, revoked: false };
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const json = (status: number, data: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const url = new URL(req.url ?? "/", "http://localhost");

    // Stand-in for the presigned storage URL.
    if (url.pathname.startsWith("/put/")) {
      if (state.putFailures > 0) {
        state.putFailures--;
        res.writeHead(500);
        return res.end();
      }
      calls.put.push({
        assetId: url.pathname.slice("/put/".length),
        bytes: body.length,
        contentType: req.headers["content-type"] as string | undefined,
      });
      res.writeHead(200);
      return res.end();
    }

    if (state.revoked || req.headers.authorization !== `Bearer ${TOKEN}`) {
      return json(401, { error: "Invalid ingest token." });
    }
    const endpoint = url.pathname.replace("/api/public/ingest/", "");
    if (endpoint === "sign") {
      const input = JSON.parse(body.toString());
      const assetId = `asset-${calls.sign.length + 1}`;
      calls.sign.push(input);
      return json(200, {
        assetId,
        uploadUrl: `${(server as Fake["server"]).base}/put/${assetId}`,
        method: "PUT",
        headers: { "content-type": input.contentType },
      });
    }
    if (endpoint === "finalize") {
      calls.finalize.push(JSON.parse(body.toString()).assetId);
      return json(200, { ok: true });
    }
    if (endpoint === "process") {
      calls.process++;
      return json(200, { rateLimited: false });
    }
    return json(404, { error: "Not found" });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const s = server as Fake["server"];
      s.base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve({ server: s, calls, state });
    });
  });
}

let tmp: string;
let folder: string;
let stateDir: string;
let fake: Fake | undefined;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ryzion-bridge-test-"));
  folder = path.join(tmp, "shoot");
  stateDir = path.join(tmp, "state");
  await fs.mkdir(folder, { recursive: true });
});

afterEach(async () => {
  const f = fake;
  if (f) await new Promise((r) => f.server.close(() => r(undefined)));
  fake = undefined;
  await fs.rm(tmp, { recursive: true, force: true });
});

const bridgeFor = (overrides: Record<string, unknown> = {}): any =>
  createBridge({
    server: fake!.server.base,
    token: TOKEN,
    folder,
    stateDir,
    settleMs: 0,
    retryBaseMs: 0,
    ...overrides,
  });

// A file is only sent once it looks the same on two scans in a row.
const twoPasses = async (bridge: any) => {
  await bridge.runOnce();
  return bridge.runOnce();
};

describe("camera bridge: uploading", () => {
  it("sends finished photos into the album once, and ignores non-photos and hidden files", async () => {
    fake = await startFakeServer();
    await fs.writeFile(path.join(folder, "IMG_0001.JPG"), Buffer.alloc(1200, 1));
    await fs.writeFile(path.join(folder, "_MG_0002.CR3"), Buffer.alloc(3400, 2));
    await fs.mkdir(path.join(folder, "card2"));
    await fs.writeFile(path.join(folder, "card2", "DSC_0003.jpeg"), Buffer.alloc(500, 3));
    await fs.writeFile(path.join(folder, "notes.txt"), "not a photo");
    await fs.writeFile(path.join(folder, ".hidden.jpg"), Buffer.alloc(10));
    await fs.writeFile(path.join(folder, "._IMG_0001.JPG"), Buffer.alloc(10));

    const bridge = bridgeFor();
    expect(await twoPasses(bridge)).toBe(3);

    const signed = fake!.calls.sign.map((s) => [s.filename, s.contentType, s.size]).sort();
    expect(signed).toEqual([
      ["DSC_0003.jpeg", "image/jpeg", 500],
      ["IMG_0001.JPG", "image/jpeg", 1200],
      ["_MG_0002.CR3", "application/octet-stream", 3400],
    ]);
    // Bytes went to storage with the content type the URL was signed for, then were finalized.
    expect(fake!.calls.put.map((p) => p.bytes).sort((a, b) => a - b)).toEqual([500, 1200, 3400]);
    expect(fake!.calls.put.every((p) => p.contentType)).toBe(true);
    expect(fake!.calls.finalize.sort()).toEqual(["asset-1", "asset-2", "asset-3"]);
    // Asked the server to index right away instead of waiting for the cron.
    expect(fake!.calls.process).toBeGreaterThanOrEqual(1);
    expect(bridge.stats.sent).toBe(3);

    // Nothing new on the next pass.
    expect(await bridge.runOnce()).toBe(0);
    expect(fake!.calls.sign).toHaveLength(3);
  });

  it("never re-sends photos after the bridge is restarted", async () => {
    fake = await startFakeServer();
    await fs.writeFile(path.join(folder, "IMG_0001.JPG"), Buffer.alloc(800, 1));
    await twoPasses(bridgeFor());
    expect(fake!.calls.sign).toHaveLength(1);

    // A fresh bridge on the same folder + token (as after Ctrl+C and starting again).
    await fs.writeFile(path.join(folder, "IMG_0002.JPG"), Buffer.alloc(900, 2));
    const restarted = bridgeFor();
    expect(await twoPasses(restarted)).toBe(1);
    expect(fake!.calls.sign.map((s) => s.filename)).toEqual(["IMG_0001.JPG", "IMG_0002.JPG"]);
  });

  it("waits until a photo has finished saving before sending it", async () => {
    fake = await startFakeServer();
    const file = path.join(folder, "IMG_0100.JPG");
    await fs.writeFile(file, Buffer.alloc(100, 1));
    const bridge = bridgeFor();

    await bridge.runOnce(); // first sighting
    await fs.appendFile(file, Buffer.alloc(900, 1)); // tethering software still writing
    expect(await bridge.runOnce()).toBe(0); // size changed → not settled yet
    expect(await bridge.runOnce()).toBe(1); // quiet now → sent, complete
    expect(fake!.calls.sign).toEqual([
      { filename: "IMG_0100.JPG", contentType: "image/jpeg", size: 1000 },
    ]);
  });

  it("with --only-new, skips photos that were already in the folder", async () => {
    fake = await startFakeServer();
    await fs.writeFile(path.join(folder, "OLD_0001.JPG"), Buffer.alloc(300, 1));
    const bridge = bridgeFor({ onlyNew: true });
    expect(await twoPasses(bridge)).toBe(0);

    await fs.writeFile(path.join(folder, "NEW_0002.JPG"), Buffer.alloc(400, 2));
    expect(await twoPasses(bridge)).toBe(1);
    expect(fake!.calls.sign.map((s) => s.filename)).toEqual(["NEW_0002.JPG"]);
  });
});

describe("camera bridge: bad network and bad tokens", () => {
  it("retries a photo whose upload dropped, and sends it exactly once", async () => {
    fake = await startFakeServer({ putFailures: 1 });
    await fs.writeFile(path.join(folder, "IMG_0200.JPG"), Buffer.alloc(700, 1));
    const logs: string[] = [];
    const bridge = bridgeFor({ log: (l: string) => logs.push(l) });

    expect(await twoPasses(bridge)).toBe(0); // storage returned 500
    expect(logs.some((l) => l.includes("retrying"))).toBe(true);
    expect(await bridge.runOnce()).toBe(1); // retry succeeds

    expect(fake!.calls.put).toHaveLength(1);
    expect(fake!.calls.finalize).toHaveLength(1);
    expect(bridge.stats.sent).toBe(1);
  });

  it("keeps retrying while the server is unreachable instead of losing photos", async () => {
    fake = await startFakeServer();
    await fs.writeFile(path.join(folder, "IMG_0300.JPG"), Buffer.alloc(600, 1));
    // Point at a port nothing listens on (the venue internet is down).
    const offline = bridgeFor({ server: "http://127.0.0.1:9" });
    expect(await twoPasses(offline)).toBe(0);
    expect(offline.stats.sent).toBe(0);
    // The photo was not marked as sent, so a bridge that can reach the server sends it.
    expect(await twoPasses(bridgeFor())).toBe(1);
  });

  it("stops with a clear error when the token is revoked", async () => {
    fake = await startFakeServer();
    fake!.state.revoked = true;
    await fs.writeFile(path.join(folder, "IMG_0400.JPG"), Buffer.alloc(500, 1));
    const bridge = bridgeFor();
    await expect(bridge.verify()).rejects.toBeInstanceOf(FatalError);
    await bridge.runOnce();
    await expect(bridge.runOnce()).rejects.toThrow("Invalid ingest token.");
  });
});

describe("camera bridge: helpers", () => {
  it("knows which files are photos", () => {
    expect(contentTypeFor("a/IMG_0001.JPG")).toBe("image/jpeg");
    expect(contentTypeFor("DSC_1.NEF")).toBe("application/octet-stream");
    expect(contentTypeFor("clip.MP4")).toBeNull();
    expect(isPhoto("/x/._IMG_0001.JPG")).toBe(false);
    expect(isPhoto("/x/IMG_0001.HEIC")).toBe(true);
  });

  it("backs off to at most a minute between retries", () => {
    expect(retryDelayMs(1)).toBe(2000);
    expect(retryDelayMs(2)).toBe(4000);
    expect(retryDelayMs(20)).toBe(60_000);
  });

  it("parses the command line", () => {
    expect(
      parseArgs(["--folder", "~/Shoot", "--server", "https://dev.ryzionos.com", "--only-new"]),
    ).toEqual({
      folder: "~/Shoot",
      server: "https://dev.ryzionos.com",
      onlyNew: true,
    });
    expect(() => parseArgs(["--nope"])).toThrow("Unknown option");
  });
});

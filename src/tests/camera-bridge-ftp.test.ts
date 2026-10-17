/* eslint-disable @typescript-eslint/no-explicit-any */
// Tests for the camera FTP server in the downloadable bridge. A raw FTP client here speaks the
// same command sequence a camera's network-transfer feature does (USER/PASS, TYPE I, PASV or
// PORT, STOR), so this exercises the real protocol, not a mock.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import net from "node:net";
import http from "node:http";
import { once } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const bridgeModule: any = await import(
  /* @vite-ignore */ pathToFileURL(
    path.resolve(__dirname, "../../public/downloads/ryzion-camera-bridge.mjs"),
  ).href
);
const { startFtpServer, safeFtpFileName, createBridge } = bridgeModule;

const PASSWORD = "482913";

/** Minimal FTP client: send a command, read its (possibly multi-line) reply. */
class FtpClient {
  private buffer = "";
  private waiting: ((r: { code: number; text: string }) => void)[] = [];
  private ready: { code: number; text: string }[] = [];
  closed = false;

  constructor(readonly socket: net.Socket) {
    socket.on("data", (c) => {
      this.buffer += c.toString();
      this.drain();
    });
    socket.on("close", () => (this.closed = true));
    socket.on("error", () => {});
  }

  static async connect(port: number) {
    const socket = net.connect(port, "127.0.0.1");
    await once(socket, "connect");
    const client = new FtpClient(socket);
    expect((await client.reply()).code).toBe(220);
    return client;
  }

  private drain() {
    for (;;) {
      const lines = this.buffer.split("\r\n");
      if (lines.length < 2) return;
      const code = lines[0].slice(0, 3);
      let end = 0;
      if (lines[0][3] === "-") {
        end = lines.findIndex((l, i) => i > 0 && l.startsWith(`${code} `));
        if (end === -1) return; // multi-line reply not complete yet
      }
      const text = lines.slice(0, end + 1).join("\n");
      this.buffer = lines.slice(end + 1).join("\r\n");
      const reply = { code: Number(code), text };
      const w = this.waiting.shift();
      if (w) w(reply);
      else this.ready.push(reply);
    }
  }

  reply(): Promise<{ code: number; text: string }> {
    const r = this.ready.shift();
    if (r) return Promise.resolve(r);
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  cmd(line: string) {
    this.socket.write(`${line}\r\n`);
    return this.reply();
  }

  async login(user = "ryzion", password = PASSWORD) {
    expect((await this.cmd(`USER ${user}`)).code).toBe(331);
    return this.cmd(`PASS ${password}`);
  }

  /** Upload like a camera in passive mode: PASV, open data, STOR, send, close. */
  async storPassive(name: string, bytes: Buffer, { extended = false } = {}) {
    const r = await this.cmd(extended ? "EPSV" : "PASV");
    const port = extended
      ? Number(/\|\|\|(\d+)\|/.exec(r.text)![1])
      : (() => {
          const n = /\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(r.text)!.slice(1).map(Number);
          return n[4] * 256 + n[5];
        })();
    const data = net.connect(port, "127.0.0.1");
    await once(data, "connect");
    expect((await this.cmd(`STOR ${name}`)).code).toBe(150);
    data.end(bytes);
    return this.reply();
  }

  close() {
    this.socket.destroy();
  }
}

let tmp: string;
let folder: string;
let ftp: { port: number; close: () => Promise<void> };
let clients: FtpClient[];

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ryzion-ftp-test-"));
  folder = path.join(tmp, "event");
  await fs.mkdir(folder);
  ftp = await startFtpServer({ root: folder, password: PASSWORD, port: 0, host: "127.0.0.1" });
  clients = [];
});

afterEach(async () => {
  for (const c of clients) c.close();
  await ftp.close();
  await fs.rm(tmp, { recursive: true, force: true });
});

const connect = async () => {
  const c = await FtpClient.connect(ftp.port);
  clients.push(c);
  return c;
};

const photo = (n: number, size = 4000) => Buffer.alloc(size, n);

describe("camera FTP: login", () => {
  it("refuses uploads until the camera logs in with the right password", async () => {
    const c = await connect();
    expect((await c.cmd("PASV")).code).toBe(530);
    expect((await c.login("ryzion", "000000")).code).toBe(530);
    expect((await c.login()).code).toBe(230);
  });

  it("drops the connection after 5 wrong passwords", async () => {
    const c = await connect();
    for (let i = 0; i < 5; i++) await c.login("ryzion", `wrong${i}`);
    await new Promise((r) => setTimeout(r, 50));
    expect(c.closed).toBe(true);
  });

  it("tells the camera to use plain FTP when it asks for TLS", async () => {
    const c = await connect();
    const r = await c.cmd("AUTH TLS");
    expect(r.code).toBe(502);
    expect(r.text).toContain("plain FTP");
  });
});

describe("camera FTP: receiving photos", () => {
  it("saves a passive-mode upload intact into the watched folder", async () => {
    const c = await connect();
    await c.login();
    expect((await c.cmd("TYPE I")).code).toBe(200);
    expect((await c.cmd("CWD /DCIM/100MSDCF")).code).toBe(250); // virtual — any folder is fine
    expect((await c.storPassive("DSC00042.JPG", photo(7))).code).toBe(226);

    expect(await fs.readFile(path.join(folder, "DSC00042.JPG"))).toEqual(photo(7));
    // Nothing half-written left behind, and nothing in a DCIM subfolder.
    expect(await fs.readdir(folder)).toEqual(["DSC00042.JPG"]);
    expect((await c.cmd("SIZE DSC00042.JPG")).text).toContain("4000");
  });

  it("works with extended passive mode (EPSV)", async () => {
    const c = await connect();
    await c.login();
    expect((await c.storPassive("DSC_0001.NEF", photo(1, 9000), { extended: true })).code).toBe(
      226,
    );
    expect((await fs.stat(path.join(folder, "DSC_0001.NEF"))).size).toBe(9000);
  });

  it("works with active mode (PORT) back to the camera, and only to the camera", async () => {
    const c = await connect();
    await c.login();

    // The camera listens; the server connects to it for the transfer.
    const cameraSide = net.createServer();
    cameraSide.listen(0, "127.0.0.1");
    await once(cameraSide, "listening");
    const p = (cameraSide.address() as net.AddressInfo).port;
    expect((await c.cmd(`PORT 127,0,0,1,${Math.floor(p / 256)},${p % 256}`)).code).toBe(200);
    const incoming = once(cameraSide, "connection");
    expect((await c.cmd("STOR IMG_0009.JPG")).code).toBe(150);
    const [dataSocket] = (await incoming) as [net.Socket];
    dataSocket.end(photo(9));
    expect((await c.reply()).code).toBe(226);
    cameraSide.close();
    expect(await fs.readFile(path.join(folder, "IMG_0009.JPG"))).toEqual(photo(9));

    // It refuses to connect anywhere else (no FTP "bounce" through the laptop).
    expect((await c.cmd("PORT 10,0,0,1,4,1")).code).toBe(501);
  });

  it("supports cameras that upload under a temp name and then rename", async () => {
    const c = await connect();
    await c.login();
    expect((await c.storPassive("IMG_0010.JPG.tmp", photo(10))).code).toBe(226);
    expect((await c.cmd("RNFR IMG_0010.JPG.tmp")).code).toBe(350);
    expect((await c.cmd("RNTO IMG_0010.JPG")).code).toBe(250);
    expect(await fs.readdir(folder)).toEqual(["IMG_0010.JPG"]);
  });

  it("drops an identical re-send but keeps a different photo with the same name", async () => {
    const c = await connect();
    await c.login();
    await c.storPassive("IMG_0001.JPG", photo(1));
    await c.storPassive("IMG_0001.JPG", photo(1)); // camera re-sent the same shot
    await c.storPassive("IMG_0001.JPG", photo(2)); // second camera, same counter
    expect((await fs.readdir(folder)).sort()).toEqual(["IMG_0001-2.JPG", "IMG_0001.JPG"]);
    expect(await fs.readFile(path.join(folder, "IMG_0001-2.JPG"))).toEqual(photo(2));
  });
});

describe("camera FTP: safety", () => {
  it("never writes outside the watched folder, whatever the file name says", async () => {
    const c = await connect();
    await c.login();
    expect((await c.storPassive("../../escape.jpg", photo(3))).code).toBe(226);
    expect((await c.storPassive("..\\..\\win-escape.jpg", photo(4))).code).toBe(226);
    expect((await fs.readdir(folder)).sort()).toEqual(["escape.jpg", "win-escape.jpg"]);
    expect((await fs.readdir(tmp)).sort()).toEqual(["event"]);
  });

  it("refuses deletes", async () => {
    const c = await connect();
    await c.login();
    await c.storPassive("IMG_0005.JPG", photo(5));
    expect((await c.cmd("DELE IMG_0005.JPG")).code).toBe(550);
    expect(await fs.readdir(folder)).toEqual(["IMG_0005.JPG"]);
  });

  it("cleans camera file names", () => {
    expect(safeFtpFileName("/DCIM/100CANON/IMG_0001.JPG")).toBe("IMG_0001.JPG");
    expect(safeFtpFileName("..\\..\\a.jpg")).toBe("a.jpg");
    expect(safeFtpFileName(".hidden.jpg")).toBe("hidden.jpg");
    expect(safeFtpFileName("..")).toBeNull();
    expect(safeFtpFileName("")).toBeNull();
  });
});

describe("camera FTP → album, end to end", () => {
  it("a photo the camera sends over FTP is uploaded into the album", async () => {
    // Stand-in Ryzion server: sign → PUT → finalize → process.
    const received: string[] = [];
    const api = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const body = Buffer.concat(chunks).toString();
      const send = (data: unknown) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(data));
      };
      if (req.url?.startsWith("/put/")) {
        res.writeHead(200);
        return res.end();
      }
      if (req.url?.endsWith("/sign")) {
        received.push(JSON.parse(body).filename);
        const port = (api.address() as net.AddressInfo).port;
        return send({ assetId: "a1", uploadUrl: `http://127.0.0.1:${port}/put/a1`, method: "PUT" });
      }
      return send({ ok: true });
    });
    api.listen(0, "127.0.0.1");
    await once(api, "listening");

    try {
      const c = await connect();
      await c.login();
      await c.storPassive("DSC09999.JPG", photo(9, 6000));

      const bridge = createBridge({
        server: `http://127.0.0.1:${(api.address() as net.AddressInfo).port}`,
        token: "ryz_ing_ftp_e2e",
        folder,
        stateDir: path.join(tmp, "state"),
        settleMs: 0,
        retryBaseMs: 0,
      });
      await bridge.runOnce();
      expect(await bridge.runOnce()).toBe(1);
      expect(received).toEqual(["DSC09999.JPG"]);
    } finally {
      await new Promise((r) => api.close(() => r(undefined)));
    }
  });
});

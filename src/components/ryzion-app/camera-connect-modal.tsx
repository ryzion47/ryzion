import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Camera, Check, Copy, Download, Loader2, X } from "lucide-react";
import {
  createIngestToken,
  listIngestTokens,
  revokeIngestToken,
} from "@/lib/ingest-tokens.functions";
import { useConfirm } from "@/components/ui/confirm";

type TokenRow = Awaited<ReturnType<typeof listIngestTokens>>[number];

const VALIDITY_OPTIONS = [
  { hours: 12, label: "12 hours" },
  { hours: 24, label: "1 day" },
  { hours: 48, label: "2 days" },
  { hours: 24 * 7, label: "7 days" },
];

function tokenStatus(t: TokenRow): "active" | "expired" | "revoked" {
  if (t.revoked_at) return "revoked";
  if (new Date(t.expires_at).getTime() <= Date.now()) return "expired";
  return "active";
}

function relative(iso: string | null): string {
  if (!iso) return "never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-white/90"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {copied ? "Copied" : label}
    </button>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] font-semibold text-emerald-300">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-white/85">{title}</div>
        <div className="mt-0.5">{children}</div>
      </div>
    </li>
  );
}

/**
 * "Connect a camera" for one album: create a per-camera upload token, see each token's usage,
 * and revoke it. A camera bridge uses the token to push photos straight into the album
 * (src/lib/storage/ingest.server.ts).
 */
export function CameraConnectModal({
  album,
  onClose,
}: {
  album: { id: string; name: string };
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const _list = useServerFn(listIngestTokens);
  const _create = useServerFn(createIngestToken);
  const _revoke = useServerFn(revokeIngestToken);

  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("Camera 1");
  const [validHours, setValidHours] = useState(48);
  // The plaintext of the token just created. Shown once; gone when the modal closes.
  const [fresh, setFresh] = useState<{ label: string; token: string } | null>(null);
  // Camera Wi-Fi first: it's the cable-free setup that suits photographers moving around a
  // live event. Tethering is the fallback for cameras without built-in FTP.
  const [mode, setMode] = useState<"ftp" | "tether">("ftp");

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const endpoint = `${origin}/api/public/ingest`;
  // The command matches the computer viewing this page, which is usually the one at the venue.
  // The token is deliberately left out: the bridge asks for it, so it never lands in shell history.
  const isWindows = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
  // Windows paths are relative to the home folder rather than %USERPROFILE%, which only
  // Command Prompt expands — PowerShell (the default terminal now) would pass it literally.
  // Both open in the home folder, so the relative paths work in either.
  const bridgePath = isWindows
    ? "Downloads\\ryzion-camera-bridge.mjs"
    : "~/Downloads/ryzion-camera-bridge.mjs";
  const startCommand =
    mode === "ftp"
      ? `node ${bridgePath} --server ${origin} --ftp`
      : `node ${bridgePath} --server ${origin} --folder ${isWindows ? "Pictures\\Ryzion-Event" : "~/Pictures/Ryzion-Event"}`;
  const terminalName = isWindows ? "PowerShell or Command Prompt" : "Terminal";

  const commandBox = (
    <>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          readOnly
          value={startCommand}
          className="w-full select-all rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[10.5px] text-white/90 focus:outline-none"
        />
        <CopyButton value={startCommand} />
      </div>
      {mode === "tether" && (
        <span className="mt-1 block text-white/40">
          Change the folder at the end if your camera saves somewhere else.
        </span>
      )}
    </>
  );

  const steps: { title: string; body: ReactNode }[] = [
    ...(mode === "tether"
      ? [
          {
            title: "Tether the camera to a laptop",
            body: (
              <>
                Use your camera’s app (Canon EOS Utility, Sony Imaging Edge, Nikon NX Tether) or
                Lightroom / Capture One tethered capture, and set it to save every shot into one
                folder, for example <code className="text-white/80">Pictures/Ryzion-Event</code>.
              </>
            ),
          },
        ]
      : []),
    {
      title: "Install Node.js on the laptop (one time)",
      body: (
        <>
          Download the LTS version from{" "}
          <a
            href="https://nodejs.org"
            target="_blank"
            rel="noreferrer"
            className="text-emerald-300 underline underline-offset-2"
          >
            nodejs.org
          </a>{" "}
          and install it.
        </>
      ),
    },
    {
      title: "Download the Ryzion Camera Bridge",
      body: (
        <a
          href="/downloads/ryzion-camera-bridge.mjs"
          download="ryzion-camera-bridge.mjs"
          className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-white/90"
        >
          <Download className="h-3.5 w-3.5" />
          Download bridge
        </a>
      ),
    },
    { title: `Open a new ${terminalName} window and run`, body: commandBox },
    {
      title: "Paste this camera’s token",
      body:
        mode === "ftp"
          ? "When the bridge asks, paste the token you created above. It then prints the FTP settings to enter in the camera: this laptop’s address, port 2121, user name ryzion and a password."
          : "When the bridge asks, paste the token you created above.",
    },
    ...(mode === "ftp"
      ? [
          {
            title: "Enter those settings in the camera",
            body: (
              <>
                In the camera’s network menu (Sony: <em>Network → FTP Transfer</em>; Nikon:{" "}
                <em>Network → Connect to FTP server</em>; Canon: <em>Network → FTP transfer</em>
                ), add a server with what the bridge printed. Set{" "}
                <strong className="text-white/80">Passive mode ON</strong> and{" "}
                <strong className="text-white/80">secure/FTPS OFF</strong>, then turn on automatic
                transfer while shooting. The camera and laptop must be on the same Wi-Fi or phone
                hotspot. If the laptop asks to allow incoming connections for “node”, click Allow.
              </>
            ),
          },
        ]
      : []),
    {
      title: "Shoot",
      body: "Photos appear in this album within seconds, and the bridge shows how many are sent, waiting or retrying. If the internet drops it keeps retrying, and nothing is sent twice.",
    },
  ];

  const refresh = async () => {
    try {
      setTokens(await _list({ data: { albumId: album.id } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load camera tokens.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album.id]);

  const onCreate = async () => {
    setCreating(true);
    try {
      const row = await _create({ data: { albumId: album.id, label, validHours } });
      setFresh({ label: row.label, token: row.token });
      setLabel(`Camera ${tokens.length + 2}`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the token.");
    } finally {
      setCreating(false);
    }
  };

  const onRevoke = async (t: TokenRow) => {
    if (
      !(await confirm({
        title: `Disconnect "${t.label}"?`,
        description:
          "Uploads using this token will stop immediately. Photos already uploaded stay.",
        confirmLabel: "Disconnect",
        destructive: true,
      }))
    )
      return;
    try {
      await _revoke({ data: { id: t.id } });
      toast.success(`${t.label} disconnected.`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke the token.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 bg-[#0d0d16] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-400">
              <Camera className="h-4 w-4" />
            </div>
            <h3 className="text-base font-semibold text-white">Connect a camera</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-white/60">
          Photos uploaded with a camera token go straight into{" "}
          <strong className="text-white">{album.name}</strong> while you shoot, and guests can find
          them with a selfie within seconds. Create one token per camera. Tokens expire on their own
          and you can disconnect them anytime.
        </p>

        {fresh && (
          <div className="mb-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <div className="mb-1 text-xs font-semibold text-emerald-300">
              Token for {fresh.label}
            </div>
            <p className="mb-3 text-[11px] text-white/60">
              Copy it now and paste it into the camera uploader. It won’t be shown again.
            </p>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={fresh.token}
                className="w-full select-all rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-white/90 focus:outline-none"
              />
              <CopyButton value={fresh.token} />
            </div>
          </div>
        )}

        <div className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="mb-3 text-[11px] font-mono uppercase tracking-wider text-white/40">
            New camera token
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
              placeholder="Camera name, e.g. Ravi – Canon R6"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:border-emerald-500 focus:outline-none"
            />
            <select
              value={validHours}
              onChange={(e) => setValidHours(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {VALIDITY_OPTIONS.map((o) => (
                <option key={o.hours} value={o.hours}>
                  Valid {o.label}
                </option>
              ))}
            </select>
            <button
              onClick={onCreate}
              disabled={creating || !label.trim()}
              className="inline-flex flex-shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-60"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create token
            </button>
          </div>
        </div>

        <div className="mb-5">
          <div className="mb-2 text-[11px] font-mono uppercase tracking-wider text-white/40">
            Cameras
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-3 text-xs text-white/50">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
            </div>
          ) : tokens.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-white/40">
              No cameras connected yet.
            </div>
          ) : (
            <div className="space-y-2">
              {tokens.map((t) => {
                const status = tokenStatus(t);
                return (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold text-white">{t.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            status === "active"
                              ? "bg-emerald-500/10 text-emerald-300"
                              : "bg-white/10 text-white/50"
                          }`}
                        >
                          {status === "active"
                            ? "Active"
                            : status === "expired"
                              ? "Expired"
                              : "Disconnected"}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-white/40">
                        {t.token_prefix}… · {t.upload_count} photos · last used{" "}
                        {relative(t.last_used_at)}
                      </div>
                    </div>
                    {status === "active" && (
                      <button
                        onClick={() => onRevoke(t)}
                        className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white/70 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white/90">
              How to connect a camera at the event
            </div>
            <div className="inline-flex rounded-xl border border-white/10 bg-black/30 p-0.5 text-[11px]">
              {(
                [
                  ["ftp", "Camera Wi-Fi (FTP)"],
                  ["tether", "Tethered / camera app"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    mode === m ? "bg-white text-black" : "text-white/60 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-white/45">
            {mode === "ftp"
              ? "For cameras with built-in FTP transfer (Sony a7 IV / a1 / a9, Nikon Z8 / Z9, Canon R5 / R3 and similar). No cable: the camera sends each shot to the laptop over Wi-Fi."
              : "Works with almost any camera: a cable or the camera maker’s app saves each shot into a folder on the laptop."}
          </p>
          <ol className="space-y-3 text-[11px] leading-relaxed text-white/60">
            {steps.map((s, i) => (
              <Step key={s.title} n={i + 1} title={s.title}>
                {s.body}
              </Step>
            ))}
          </ol>
          <p className="mt-3 border-t border-white/10 pt-3 text-[11px] text-white/40">
            {mode === "ftp"
              ? "Two photographers? Both cameras can send to the same laptop and token. "
              : "Two photographers? Give each their own laptop and token, both pointing at this album. "}
            A phone hotspot is a good backup if the venue Wi-Fi is weak.
          </p>
        </div>

        <details className="mb-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <summary className="cursor-pointer text-xs font-semibold text-white/60">
            Technical details (for custom uploaders)
          </summary>
          <div className="mt-3 space-y-2 text-[11px] leading-relaxed text-white/60">
            <p>
              Every request sends{" "}
              <code className="text-white/80">Authorization: Bearer &lt;token&gt;</code>. For each
              photo:
            </p>
            <ol className="list-decimal space-y-1 pl-4 font-mono text-[10.5px] text-white/70">
              <li>POST /sign &#123; filename, contentType, size &#125; → uploadUrl, assetId</li>
              <li>PUT the photo bytes to uploadUrl</li>
              <li>POST /finalize &#123; assetId &#125;</li>
            </ol>
            <p>Every few photos, POST /process so they become searchable right away.</p>
            <div className="flex items-center gap-2 pt-1">
              <input
                readOnly
                value={endpoint}
                className="w-full select-all rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-white/90 focus:outline-none"
              />
              <CopyButton value={endpoint} label="Copy URL" />
            </div>
          </div>
        </details>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/15"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

import { createFileRoute, useParams } from "@tanstack/react-router";
import { useState, useEffect, useRef, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getClientProjectDetails,
  getClientAlbumPhotos,
  getClientDownloadUrls,
  getClientPortalPreview,
  setClientPhotoPick,
  toggleClientPhotoStar,
} from "@/lib/projects.functions";
import {
  matchesPick,
  pickCounts,
  picksOf,
  PICK_FILTER_LABEL,
  withPick,
  type PickFilter,
  type PickWho,
} from "@/lib/photo-picks";
import {
  createUrlBatcher,
  fetchPhoto,
  formatSize,
  planZipParts,
  savePhoto,
  totalBytes,
  zipPartLimit,
} from "@/lib/client-download";
import { downloadZip } from "@/lib/zip-download";
import { clientPortalMeta } from "@/lib/client-portal-meta";
import { computePaymentBreakdown } from "@/lib/gst";
import {
  Heart,
  Calendar,
  FolderOpen,
  Image as ImageIcon,
  Star,
  Loader2,
  ArrowLeft,
  FileText,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  Lock,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { LazyImage } from "@/components/ui/lazy-image";
import { JustifiedGrid } from "@/components/ui/justified-grid";
import { formatDisplayDate } from "@/lib/format-date";

const PORTAL_TABS = ["photos", "schedule", "quote", "deliverables", "payments"] as const;
type PortalTab = (typeof PORTAL_TABS)[number];

// A couple reopening the link (often from WhatsApp, in a fresh tab) isn't asked for the PIN
// again for 30 days (QA 24 Dec, ISSUE-022). What the device keeps is a signed pass from the
// server, not the PIN: it expires 30 days after the PIN was typed (visits don't extend it), a
// changed PIN cancels it, and "Lock" removes it (QA 25 Dec, ISSUE-070).
const passKey = (projectId: string) => `ryzion:portal-pass:${projectId}`;
const legacyPinKey = (projectId: string) => `ryzion:portal-pin:${projectId}`;
function readSavedPass(projectId: string): string | null {
  try {
    // Earlier builds kept the raw PIN here; never read it back, just remove it.
    window.localStorage.removeItem(legacyPinKey(projectId));
    const pass = window.localStorage.getItem(passKey(projectId));
    return pass && pass.startsWith("pt1.") ? pass : null;
  } catch {
    return null;
  }
}
function savePass(projectId: string, pass: string | null) {
  try {
    if (pass) window.localStorage.setItem(passKey(projectId), pass);
    else window.localStorage.removeItem(passKey(projectId));
  } catch {
    // Private mode or storage full: the couple just types the PIN next time.
  }
}

export const Route = createFileRoute("/client/$projectId")({
  // The link-preview card (couple's names, studio, a cover photo) is read from the server-rendered
  // head, so it has to be loaded before render. A failure only costs the card, never the page.
  loader: async ({ params, context }) => {
    const host = (context as { host?: string } | undefined)?.host;
    const origin = host ? `https://${host}` : null;
    const preview = await getClientPortalPreview({ data: { projectId: params.projectId } }).catch(
      () => null,
    );
    return { preview, origin };
  },
  head: ({ loaderData, params }) => ({
    meta: clientPortalMeta(
      loaderData?.preview ?? null,
      loaderData?.origin ?? null,
      params.projectId,
    ),
  }),
  component: ClientProjectPortalPage,
});

/** How many photos we sign + reveal per scroll step (Pixieset fetches 8; 24 fits our 5-col grid). */
const PAGE_SIZE = 24;

/** Signed URLs for one photo, fetched a page at a time as the viewer scrolls. */
type SignedPhoto = {
  url: string | null;
  thumbUrl: string | null;
  previewUrl: string | null;
  hasThumb: boolean;
};

/** A file name safe on every OS: no path separators or reserved characters. */
function safeFileName(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim() || "Photos"
  );
}

function parseProjectNotes(notesStr: string | null) {
  try {
    if (!notesStr) return null;
    const parsed = JSON.parse(notesStr);
    if (parsed && typeof parsed === "object" && ("schedule" in parsed || "quote_url" in parsed)) {
      return parsed;
    }
  } catch {
    // notes is free-form text; unparseable content just means "no structured notes"
  }
  return null;
}

function ClientProjectPortalPage() {
  const { projectId } = useParams({ from: "/client/$projectId" });
  const [pin, setPin] = useState("");
  // What the portal's reads send: the signed pass once unlocked (or the PIN, if no pass came back).
  const [access, setAccess] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  // True until we know whether this device has a saved pass, so the PIN screen doesn't flash
  // up for a moment on every visit before the portal opens (ISSUE-070).
  const [restoring, setRestoring] = useState(true);
  const [pinError, setPinError] = useState<string | null>(null);
  const [project, setProject] = useState<any>(null);
  const [albums, setAlbums] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [studio, setStudio] = useState<{ name: string; logoUrl: string | null } | null>(null);
  const [activeAlbum, setActiveAlbum] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>("photos");

  const getDetails = useServerFn(getClientProjectDetails);
  const getAlbumPhotos = useServerFn(getClientAlbumPhotos);
  const setPickFn = useServerFn(setClientPhotoPick);
  const toggleStarFn = useServerFn(toggleClientPhotoStar);
  // Bride and groom picks, when the studio switched them on for this project (photo-picks.ts);
  // otherwise the couple select with one star, as before.
  const [picksOn, setPicksOn] = useState(false);
  const getDownloadUrlsFn = useServerFn(getClientDownloadUrls);

  // Full-resolution downloads (studio request, 26 Dec). Shown only when the server says the studio
  // allows them AND they travel through the media Worker (zero B2 egress).
  const [downloadsOn, setDownloadsOn] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const zipAbort = useRef<AbortController | null>(null);

  // Signed URLs arrive a page at a time, keyed by asset id. The initial load (getClientProjectDetails)
  // returns only lightweight metadata, so a thousand-photo album paints instantly; we sign + reveal
  // PAGE_SIZE photos at a time as the viewer scrolls, the way Pixieset streams its grid.
  const [signed, setSigned] = useState<Record<string, SignedPhoto>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const requestedPages = useRef<Set<string>>(new Set());
  // Photos already signed or on their way, by id — a pick filter signs its photos by id.
  const requestedIds = useRef<Set<string>>(new Set());
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const loadAlbumPage = useCallback(
    async (albumId: string, page: number) => {
      if (page < 0) return;
      const key = `${albumId}:${page}`;
      if (requestedPages.current.has(key)) return;
      requestedPages.current.add(key);
      try {
        const res = await getAlbumPhotos({
          data: { projectId, pin: access, albumId, offset: page * PAGE_SIZE, limit: PAGE_SIZE },
        });
        for (const p of res.photos) requestedIds.current.add(p.id);
        setSigned((prev) => {
          const next = { ...prev };
          for (const p of res.photos) next[p.id] = p;
          return next;
        });
      } catch {
        // Let the next scroll retry this page rather than leaving a permanent gap.
        requestedPages.current.delete(key);
      }
    },
    [getAlbumPhotos, projectId, access],
  );

  // A pick filter ("Bride's picks") shows photos from all over the folder, so their pages may not
  // be signed yet: sign exactly those photos, by id, at most 60 per request.
  const loadPhotosById = useCallback(
    async (albumId: string, ids: string[]) => {
      const todo = ids.filter((id) => !requestedIds.current.has(id));
      for (const id of todo) requestedIds.current.add(id);
      for (let i = 0; i < todo.length; i += 60) {
        const chunk = todo.slice(i, i + 60);
        try {
          const res = await getAlbumPhotos({
            data: { projectId, pin: access, albumId, ids: chunk },
          });
          setSigned((prev) => {
            const next = { ...prev };
            for (const p of res.photos) next[p.id] = p;
            return next;
          });
        } catch {
          for (const id of chunk) requestedIds.current.delete(id);
        }
      }
    },
    [getAlbumPhotos, projectId, access],
  );

  const unlockMutation = useMutation({
    mutationFn: async (vars?: { pin: string; silent?: boolean }) => {
      const res = await getDetails({ data: { projectId, pin: vars?.pin ?? pin } });
      return res;
    },
    onSuccess: (data, vars) => {
      const used = vars?.pin ?? pin;
      setProject(data.project);
      setAlbums(data.albums);
      setAssets(data.assets);
      setStudio(data.studio ?? null);
      setDownloadsOn(!!data.downloads);
      setPicksOn(!!data.pickMode);
      setAccess(data.pass ?? used);
      setPin("");
      setPinError(null);
      setUnlocked(true);
      setRestoring(false);
      if (data.pass) savePass(projectId, data.pass);
      // Links from the studio's invoice share open straight on Payments (?tab=payments).
      const wanted = new URLSearchParams(window.location.search).get("tab");
      if (wanted && (PORTAL_TABS as readonly string[]).includes(wanted)) {
        setActiveTab(wanted as PortalTab);
      }
      if (!vars?.silent) toast.success("Welcome to your project portal!");
    },
    onError: (err: any, vars) => {
      setRestoring(false);
      if (vars?.silent) {
        // A saved pass that expired or was cancelled by a new PIN: show the PIN screen quietly.
        savePass(projectId, null);
        setPin("");
        return;
      }
      const message = String(err?.message ?? "");
      if (message.includes("INVALID_PIN")) {
        // The server says how many tries are left before a pause (ISSUE-070).
        const left = Number(message.split("INVALID_PIN:")[1]);
        setPinError(
          Number.isFinite(left) && left <= 3
            ? left <= 0
              ? "Incorrect PIN. That was the last try for now; wait 15 minutes or ask your studio."
              : `Incorrect PIN. ${left} ${left === 1 ? "try" : "tries"} left before a 15-minute pause.`
            : "Incorrect PIN. Please check it and try again.",
        );
        setPin("");
      } else if (message.includes("TOO_MANY_ATTEMPTS")) {
        setPinError(message.replace(/^.*TOO_MANY_ATTEMPTS:\s*/, ""));
      } else if (message.includes("PIN_NOT_SET")) {
        setPinError("This project has no access PIN yet. Please contact your studio.");
      } else {
        setPinError("Couldn't open the portal. Check your connection and try again.");
      }
    },
  });

  // The couple's star, on a project without bride and groom picks. Taking it off also clears any
  // picks the photo kept from a time picks were on (the server does the same).
  const handleStarToggle = async (asset: PickablePhoto) => {
    const updatedStarred = !asset.starred;
    const starOnly = <T extends PickablePhoto>(a: T, starred: boolean): T =>
      starred ? { ...a, starred } : { ...a, starred, bride_pick: false, groom_pick: false };
    setAssets((prev) => prev.map((a) => (a.id === asset.id ? starOnly(a, updatedStarred) : a)));
    try {
      await toggleStarFn({
        data: { assetId: asset.id, starred: updatedStarred, projectId, pin: access },
      });
    } catch (err) {
      // Roll the optimistic change back so the star reflects the true server state.
      setAssets((prev) =>
        prev.map((a) =>
          a.id === asset.id
            ? {
                ...a,
                starred: asset.starred,
                bride_pick: asset.bride_pick,
                groom_pick: asset.groom_pick,
              }
            : a,
        ),
      );
      toast.error("Failed to update selection: " + errorText(err));
    }
  };

  // The bride's or the groom's pick on a photo (photo-picks.ts). They share one PIN, so each
  // photo has a button for each of them; a photo both picked shows "Both".
  const handlePickToggle = async (asset: PickablePhoto, who: PickWho) => {
    const picked = !picksOf(asset)[who];
    setAssets((prev) => prev.map((a) => (a.id === asset.id ? withPick(a, who, picked) : a)));
    try {
      const res = await setPickFn({
        data: { assetId: asset.id, who, picked, projectId, pin: access },
      });
      // The server's copy, so a pick made meanwhile on the other phone shows here too.
      setAssets((prev) =>
        prev.map((a) =>
          a.id === asset.id
            ? {
                ...a,
                bride_pick: res.bride_pick,
                groom_pick: res.groom_pick,
                starred: res.bride_pick || res.groom_pick,
              }
            : a,
        ),
      );
    } catch (err) {
      // Undo only this person's pick: the other one's may have changed in the meantime.
      setAssets((prev) => prev.map((a) => (a.id === asset.id ? withPick(a, who, !picked) : a)));
      toast.error("Couldn't save your pick: " + errorText(err));
    }
  };

  // Which picks the open folder shows. The photos in a filtered view are fixed when it's chosen,
  // so taking a pick off a photo there doesn't make it vanish under the finger (or out of the
  // lightbox); choosing the filter again refreshes it.
  const [pickFilter, setPickFilter] = useState<PickFilter>("all");
  const [pickView, setPickView] = useState<Set<string> | null>(null);

  // Lightbox — full-image viewer with next/prev over the photos in the open folder.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    unlockMutation.mutate({ pin });
  };

  // Reopen with the pass saved on this device, if any.
  const triedSavedPass = useRef(false);
  useEffect(() => {
    if (triedSavedPass.current) return;
    triedSavedPass.current = true;
    const saved = readSavedPass(projectId);
    if (saved) unlockMutation.mutate({ pin: saved, silent: true });
    else setRestoring(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  /** Sign this device out: forget the pass and go back to the PIN screen. */
  const lockPortal = () => {
    zipAbort.current?.abort();
    setDownloadsOn(false);
    setPicksOn(false);
    savePass(projectId, null);
    setAccess("");
    setUnlocked(false);
    setProject(null);
    setAlbums([]);
    setAssets([]);
    setSigned({});
    requestedPages.current = new Set();
    requestedIds.current = new Set();
    setActiveAlbum(null);
    setLightboxIndex(null);
    toast.success("Portal locked on this device");
  };

  /** Original download URLs for these photos (at most 60), signed on the Worker. */
  const signDownloads = useCallback(
    async (ids: string[]) =>
      (await getDownloadUrlsFn({ data: { projectId, pin: access, assetIds: ids } })).urls,
    [getDownloadUrlsFn, projectId, access],
  );

  /** What to tell the client when a download is refused or fails. */
  const downloadProblem = (err: unknown): string => {
    const message = String((err as { message?: string })?.message ?? "");
    if (message.includes("DOWNLOADS_OFF")) {
      setDownloadsOn(false);
      return "Downloads are turned off for this project. Please ask your studio.";
    }
    if (message.includes("DOWNLOADS_PAUSED")) return message.replace(/^.*DOWNLOADS_PAUSED:\s*/, "");
    if (message.includes("PASS_EXPIRED")) {
      return "Your access on this device has expired. Tap Lock, then enter your PIN again.";
    }
    return "Couldn't download. Check your connection and try again.";
  };

  /** One photo at full resolution: the share sheet on a phone, a file download elsewhere. */
  const downloadPhoto = async (asset: { id: string; original_name?: string | null }) => {
    if (savingId) return;
    const name = asset.original_name || `${asset.id}.jpg`;
    const toastId = `download-${asset.id}`;
    setSavingId(asset.id);
    try {
      const url = (await signDownloads([asset.id]))[asset.id];
      if (!url) {
        toast.error("This photo isn't available to download yet.", { id: toastId });
        return;
      }
      toast.loading(`Downloading ${name}…`, { id: toastId });
      let shown = 0;
      const blob = await fetchPhoto(url, (f) => {
        const pct = Math.floor(f * 100);
        if (pct >= shown + 5) {
          shown = pct;
          toast.loading(`Downloading ${name} · ${pct}%`, { id: toastId });
        }
      });
      const outcome = await savePhoto(blob, name);
      if (outcome === "needs-tap") {
        // The phone only opens the share sheet straight from a tap, and the download took a moment.
        toast.success("Photo ready", {
          id: toastId,
          description: name,
          duration: 60_000,
          action: { label: "Save", onClick: () => void savePhoto(blob, name, { fromTap: true }) },
        });
      } else if (outcome === "saved") {
        toast.success("Photo downloaded", { id: toastId, description: name });
      } else {
        toast.dismiss(toastId);
      }
    } catch (err) {
      toast.error(downloadProblem(err), { id: toastId });
    } finally {
      setSavingId(null);
    }
  };

  /**
   * A folder (or its selected photos) as a ZIP. One archive where the browser streams to disk;
   * otherwise parts small enough to hold in memory, each started by a tap on the toast.
   */
  const downloadFolder = (
    items: { id: string; original_name?: string | null; bytes?: number | null }[],
    label: string,
  ) => {
    if (zipBusy || items.length === 0) return;
    const parts = planZipParts(items, zipPartLimit());
    let signError: unknown = null;
    const getUrl = createUrlBatcher(
      items.map((a) => a.id),
      async (ids) => {
        try {
          return await signDownloads(ids);
        } catch (err) {
          signError = err;
          // Refused (switched off, paused, access expired): stop rather than skip every photo.
          zipAbort.current?.abort();
          throw err;
        }
      },
    );
    const base = safeFileName(
      `${project?.name ?? "Photos"} - ${activeAlbum?.name ?? "Folder"}${label}`,
    );
    const toastId = "portal-zip";
    // Updating a toast keeps its earlier options, so a finished one would still offer "Cancel".
    const finished = { action: undefined, description: undefined, duration: 6000 };

    const runPart = async (i: number) => {
      const part = parts[i]!;
      const partLabel = parts.length > 1 ? ` (part ${i + 1} of ${parts.length})` : "";
      const controller = new AbortController();
      zipAbort.current = controller;
      setZipBusy(true);
      try {
        const result = await downloadZip(
          `${base}${partLabel}.zip`,
          part.map((a) => ({
            name: a.original_name || `${a.id}.jpg`,
            getUrl: () => getUrl(a.id),
          })),
          ({ done, total, bytes }) =>
            toast.loading(
              `Downloading ${Math.min(done + 1, total)} of ${total}${partLabel} · ${formatSize(bytes)}`,
              {
                id: toastId,
                description:
                  i === 0 && parts.length > 1
                    ? `This folder is split into ${parts.length} ZIPs so your browser can hold each one. On a computer with Chrome or Edge it saves in one go.`
                    : "Keep this tab open until the ZIP is saved.",
                action: { label: "Cancel", onClick: () => controller.abort() },
              },
            ),
          { signal: controller.signal },
        );
        if (signError) {
          toast.error(downloadProblem(signError), { id: toastId, ...finished });
        } else if (result.status === "cancelled") {
          toast("Download cancelled", { id: toastId, ...finished });
        } else if (result.status === "empty") {
          toast.error("None of these photos could be downloaded. Try again in a moment.", {
            id: toastId,
            ...finished,
          });
        } else {
          const missing = result.skipped.length;
          const skippedNote = missing
            ? `${missing} couldn't be downloaded and ${missing === 1 ? "was" : "were"} left out.`
            : undefined;
          if (i + 1 < parts.length) {
            toast.success(`Part ${i + 1} of ${parts.length} saved`, {
              id: toastId,
              description: skippedNote,
              duration: Number.POSITIVE_INFINITY,
              action: { label: `Download part ${i + 2}`, onClick: () => void runPart(i + 1) },
            });
          } else {
            toast.success(`ZIP saved · ${result.saved} photo${result.saved === 1 ? "" : "s"}`, {
              id: toastId,
              ...finished,
              description: skippedNote,
            });
          }
        }
      } catch (err) {
        toast.error(downloadProblem(signError ?? err), { id: toastId, ...finished });
      } finally {
        if (zipAbort.current === controller) zipAbort.current = null;
        setZipBusy(false);
      }
    };
    void runPart(0);
  };

  const notesData = project
    ? parseProjectNotes(project.notes) || {
        legacyText: project.notes || "",
        schedule: [],
        quote_url: "",
        deliverables: [],
        payments: {
          total_amount: project.budget_inr || 0,
          tax_pct: 0,
          gst_type: "none",
          splits: [],
        },
      }
    : null;
  // Notes with a schedule but no payment plan yet still render the Payments tab.
  if (notesData && !Array.isArray(notesData.payments?.splits)) {
    notesData.payments = {
      total_amount: project?.budget_inr || 0,
      ...(notesData.payments ?? {}),
      splits: [],
    };
  }

  const filteredAssets = assets.filter((a) => a.album_id === activeAlbum?.id);
  const pickedHere = pickCounts(filteredAssets);
  // The photos on screen: the whole folder, or the chosen pick filter's photos.
  const shownAssets =
    pickFilter === "all" || !pickView
      ? filteredAssets
      : filteredAssets.filter((a) => pickView.has(a.id));
  const shownRef = useRef(shownAssets);
  shownRef.current = shownAssets;
  // What "Download selected" saves: every photo picked by either of them, or the filter's picks
  // as they are now.
  const toDownload = !picksOn
    ? filteredAssets.filter((a) => a.starred)
    : pickFilter === "all"
      ? filteredAssets.filter((a) => picksOf(a).bride || picksOf(a).groom)
      : filteredAssets.filter((a) => matchesPick(a, pickFilter));

  const choosePickFilter = (f: PickFilter) => {
    const view = f === "all" ? null : filteredAssets.filter((a) => matchesPick(a, f));
    setPickFilter(f);
    setPickView(view ? new Set(view.map((a) => a.id)) : null);
    setVisibleCount(PAGE_SIZE);
    if (view && activeAlbum) {
      void loadPhotosById(
        activeAlbum.id,
        view.slice(0, PAGE_SIZE).map((a) => a.id),
      );
    }
  };

  const lightboxMeta = lightboxIndex === null ? null : (shownAssets[lightboxIndex] ?? null);
  // Metadata (name, star, order) is already loaded; the signed URLs are merged in from whichever
  // page has been fetched. A photo whose page hasn't loaded yet shows the lightbox's own spinner.
  const lightboxAsset = lightboxMeta
    ? { ...lightboxMeta, ...(signed[lightboxMeta.id] ?? {}) }
    : null;

  // Opening an album: clear the previous album's signed URLs, reset the scroll window, and fetch
  // the first page so the top of the grid fills immediately.
  useEffect(() => {
    if (!activeAlbum) return;
    setSigned({});
    requestedPages.current = new Set();
    requestedIds.current = new Set();
    setPickFilter("all");
    setPickView(null);
    setVisibleCount(PAGE_SIZE);
    loadAlbumPage(activeAlbum.id, 0);
  }, [activeAlbum, loadAlbumPage]);

  // Infinite scroll: when the sentinel nears the viewport, reveal and sign the next page.
  useEffect(() => {
    if (!activeAlbum) return;
    const el = loadMoreRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setVisibleCount((c) => {
          const shown = shownRef.current;
          if (c >= shown.length) return c;
          const next = Math.min(c + PAGE_SIZE, shown.length);
          if (pickFilter === "all")
            loadAlbumPage(activeAlbum.id, Math.floor((next - 1) / PAGE_SIZE));
          else
            void loadPhotosById(
              activeAlbum.id,
              shown.slice(c, next).map((a) => a.id),
            );
          return next;
        });
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [activeAlbum, shownAssets.length, pickFilter, loadAlbumPage, loadPhotosById]);

  // Make sure the open photo's page (and its neighbours, for ←/→) are signed even if the viewer
  // jumped straight into the lightbox before scrolling that far.
  useEffect(() => {
    if (lightboxIndex === null || !activeAlbum) return;
    if (pickFilter !== "all") {
      const shown = shownRef.current;
      const n = shown.length;
      if (n === 0) return;
      void loadPhotosById(
        activeAlbum.id,
        [lightboxIndex, lightboxIndex + 1, lightboxIndex - 1 + n].map((i) => shown[i % n].id),
      );
      return;
    }
    const page = Math.floor(lightboxIndex / PAGE_SIZE);
    loadAlbumPage(activeAlbum.id, page);
    loadAlbumPage(activeAlbum.id, page + 1);
    loadAlbumPage(activeAlbum.id, page - 1);
  }, [lightboxIndex, activeAlbum, pickFilter, loadAlbumPage, loadPhotosById]);
  const showNext = () => setLightboxIndex((i) => (i === null ? i : (i + 1) % shownAssets.length));
  const showPrev = () =>
    setLightboxIndex((i) => (i === null ? i : (i - 1 + shownAssets.length) % shownAssets.length));

  // Keyboard nav while the lightbox is open: ← → to move, Esc to close.
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      else if (e.key === "ArrowRight") showNext();
      else if (e.key === "ArrowLeft") showPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightboxIndex, shownAssets.length]);

  // Preload the neighbouring previews so left/right navigation is instant.
  useEffect(() => {
    if (lightboxIndex === null || shownAssets.length === 0) return;
    const neighbours = [
      shownAssets[(lightboxIndex + 1) % shownAssets.length],
      shownAssets[(lightboxIndex - 1 + shownAssets.length) % shownAssets.length],
    ];
    for (const a of neighbours) {
      // Preload only the generated preview — never the full original, which for a camera RAW can be
      // 100 MB and would be fetched silently just by hovering near it in the lightbox.
      const href = a ? signed[a.id]?.previewUrl : null;
      if (href) {
        const img = new Image();
        img.src = href;
      }
    }
  }, [lightboxIndex, shownAssets, signed]);

  if (!unlocked && restoring) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-neutral-950 text-white"
        aria-busy="true"
      >
        <Loader2 className="h-6 w-6 animate-spin text-white/40" aria-label="Opening your portal" />
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 text-white p-4">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02] p-8 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-400 to-orange-300 text-black/70 mb-4 shadow-lg shadow-rose-500/20">
              <Heart className="h-6 w-6" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight">Access Your Client Portal</h1>
            <p className="mt-2 text-sm text-white/40">
              Enter the PIN provided by your photographer or studio.
            </p>
          </div>

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div className="relative flex justify-center">
              {/* Up to 6 digits: new projects get a 6-digit PIN, but studio-set legacy PINs
                  may still be 4, so accept either rather than forcing a length. */}
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={4}
                maxLength={6}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                  if (pinError && !pinError.includes("minute")) setPinError(null);
                }}
                placeholder="••••••"
                aria-label="Portal PIN"
                aria-invalid={!!pinError}
                aria-describedby={pinError ? "portal-pin-error" : undefined}
                className="w-60 text-center tracking-[0.6em] text-2xl font-mono rounded-xl border border-white/10 bg-white/5 px-3 py-3 focus:border-white focus:outline-none"
              />
            </div>
            {pinError && (
              <p id="portal-pin-error" role="alert" className="text-center text-xs text-rose-300">
                {pinError}
              </p>
            )}
            <button
              type="submit"
              disabled={unlockMutation.isPending}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-3 text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
            >
              {unlockMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>Verify PIN</>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Payments — computed through the shared breakdown so the client sees the SAME numbers the
  // studio Payments tab shows (respecting gst_type: none / inclusive / exclusive), instead of
  // the old hard-coded 18%.
  // No rate on the plan means no GST, the same rule as the studio's Payments tab and Finance.
  const portalTaxPct = Number(notesData.payments?.tax_pct ?? notesData.gst_rate ?? 0);
  const payBreakdown = computePaymentBreakdown(
    notesData.payments?.total_amount ?? project.budget_inr ?? 0,
    portalTaxPct,
    notesData.payments?.gst_type ?? notesData.gst_type ?? (portalTaxPct > 0 ? "exclusive" : "none"),
  );

  const calcBalance = () => {
    const received = notesData.payments.splits
      .filter((s: any) => s.status === "Received")
      .reduce((acc: number, s: any) => acc + s.amount, 0);
    return payBreakdown.totalWithTax - received;
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white p-4 sm:p-6 md:p-10">
      {/* Photos get the width of the screen (up to 1600px); the other tabs stay readable. */}
      <div className={`mx-auto ${activeTab === "photos" ? "max-w-[1600px]" : "max-w-6xl"}`}>
        {/* Whose studio this is. The client came here through the studio's own link, so the
            studio is named above their event rather than Ryzion OS being named at all. */}
        {studio?.name && (
          <div className="mb-6 flex items-center gap-2.5 border-b border-white/[0.07] pb-5">
            {studio.logoUrl ? (
              <img
                src={studio.logoUrl}
                alt={studio.name}
                className="h-8 w-8 rounded-lg object-contain"
              />
            ) : (
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-[13px] font-semibold">
                {studio.name.trim().charAt(0).toUpperCase() || "S"}
              </span>
            )}
            <span className="text-sm font-medium tracking-tight text-white/80">{studio.name}</span>
          </div>
        )}

        {/* Header */}
        <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-400 to-orange-300 text-black/70">
              <Heart className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">{project.name}</h1>
              <p className="mt-1 text-sm text-white/50">
                {project.type} · {project.event_date ? formatDisplayDate(project.event_date) : ""}
              </p>
            </div>
          </div>
          {/* Shared phones and family computers: sign this device out (ISSUE-070). */}
          <button
            type="button"
            onClick={lockPortal}
            title="Ask for the PIN again on this device"
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-white/10 px-3 py-2 text-xs text-white/60 hover:bg-white/5 hover:text-white sm:self-auto"
          >
            <Lock className="h-3.5 w-3.5" /> Lock
          </button>
        </div>

        {/* Tabs */}
        <div className="mb-8 flex border-b border-white/10 overflow-x-auto scrollbar-none">
          {PORTAL_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 capitalize whitespace-nowrap ${
                activeTab === tab
                  ? "border-white text-white"
                  : "border-transparent text-white/40 hover:text-white/70"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tab Panels */}
        <div>
          {activeTab === "photos" && (
            <div>
              {!activeAlbum ? (
                <div>
                  <h3 className="mb-6 text-sm font-medium text-white/40">
                    Select a Folder to View Photos
                  </h3>
                  {albums.length === 0 ? (
                    <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                      <FolderOpen className="h-10 w-10 mb-2 opacity-50" />
                      <p className="text-sm">
                        No photo folders have been uploaded to this project yet.
                      </p>
                    </div>
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {albums.map((album) => {
                        const albumAssets = assets.filter((a) => a.album_id === album.id);
                        const picks = pickCounts(albumAssets);
                        return (
                          <div
                            key={album.id}
                            onClick={() => setActiveAlbum(album)}
                            className="group relative cursor-pointer overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02] p-6 hover:border-white/20 hover:bg-white/[0.04] transition-all"
                          >
                            <div
                              className={`absolute -top-16 -right-16 h-36 w-36 rounded-full bg-gradient-to-br ${album.cover_tint} opacity-15 blur-2xl group-hover:opacity-25`}
                            />
                            <h4 className="font-semibold text-lg text-white/85 group-hover:text-white">
                              {album.name}
                            </h4>
                            <p className="mt-2 text-xs text-white/40">
                              {albumAssets.length} Photos
                              {picksOn
                                ? picks.bride + picks.groom > 0 &&
                                  ` · Bride ${picks.bride} · Groom ${picks.groom} · Both ${picks.both}`
                                : ` · ${albumAssets.filter((a) => a.starred).length} Starred`}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  {/* Gallery View */}
                  <div className="mb-6">
                    <button
                      onClick={() => setActiveAlbum(null)}
                      className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Back to Folders
                    </button>
                    <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-xl font-bold">{activeAlbum.name}</h2>
                        <p className="text-xs text-white/40 mt-1">
                          {picksOn
                            ? "Tap Bride or Groom on a photo to pick it for your album. Photos you both pick are marked Both."
                            : "Click the Star icon to select photos for your album."}
                          {downloadsOn && " Use the download icon to save a photo in full quality."}
                        </p>
                      </div>
                      {downloadsOn && filteredAssets.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {toDownload.length > 0 && (
                            <button
                              type="button"
                              disabled={zipBusy}
                              onClick={() =>
                                downloadFolder(
                                  toDownload,
                                  pickFilter === "all"
                                    ? " - selected"
                                    : ` - ${PICK_FILTER_LABEL[pickFilter].toLowerCase()}`,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white disabled:opacity-50"
                            >
                              {picksOn ? (
                                <Heart className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              ) : (
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              )}
                              Download {DOWNLOAD_WHAT[pickFilter]} ({toDownload.length})
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={zipBusy}
                            onClick={() => downloadFolder(filteredAssets, "")}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                          >
                            {zipBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            Download all ({filteredAssets.length}) ·{" "}
                            {formatSize(totalBytes(filteredAssets))}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {picksOn && filteredAssets.length > 0 && (
                    // Whose picks to show. Counts are live; the photos in a filtered view stay
                    // put until another filter is chosen.
                    <div
                      role="group"
                      aria-label="Show photos"
                      className="mb-5 flex flex-wrap gap-2"
                    >
                      {(["all", "bride", "groom", "both"] as const).map((f) => {
                        const n =
                          f === "all"
                            ? filteredAssets.length
                            : f === "both"
                              ? pickedHere.both
                              : pickedHere[f];
                        const on = pickFilter === f;
                        return (
                          <button
                            key={f}
                            type="button"
                            aria-pressed={on}
                            onClick={() => choosePickFilter(f)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                              on
                                ? "bg-white text-black"
                                : "border border-white/15 text-white/70 hover:border-white/30 hover:text-white"
                            }`}
                          >
                            {f !== "all" && (
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 rounded-full ${PICK_DOT[f]}`}
                              />
                            )}
                            {PICK_FILTER_LABEL[f]} ({n})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredAssets.length === 0 ? (
                    <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                      <ImageIcon className="h-10 w-10 mb-2 opacity-50" />
                      <p className="text-sm">No photos inside this folder.</p>
                    </div>
                  ) : shownAssets.length === 0 ? (
                    <div className="flex h-[24vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                      <Heart className="h-9 w-9 mb-2 opacity-50" />
                      <p className="text-sm">No photos here yet.</p>
                      <p className="mt-1 text-xs text-white/30">
                        Tap Bride or Groom on a photo in All to pick it.
                      </p>
                    </div>
                  ) : (
                    // Justified rows: every photo keeps its own shape (portraits used to be cropped
                    // to squares, cutting off faces) — see components/ui/justified-grid.tsx.
                    <JustifiedGrid
                      items={shownAssets.slice(0, visibleCount)}
                      renderTile={(asset, tile, idx) => {
                        // Three tile states: a thumbnail is signed and ready; the photo's page is
                        // still being fetched (shimmer); or a derivative genuinely doesn't exist yet
                        // — a big file or camera RAW the pipeline hasn't processed — which shows
                        // "Processing". We never load the full original into the grid.
                        const s = signed[asset.id];
                        const picked = picksOf(asset);
                        return (
                          <div
                            key={asset.id}
                            {...tile}
                            className={`group relative cursor-pointer overflow-hidden rounded-md bg-white/5 ${
                              picksOn && picked.both ? "ring-2 ring-amber-400 ring-inset" : ""
                            }`}
                            onClick={() => setLightboxIndex(idx)}
                          >
                            {s?.thumbUrl ? (
                              <LazyImage
                                src={s.thumbUrl}
                                alt={asset.original_name ?? ""}
                                className="group-hover:scale-[1.03]"
                              />
                            ) : !s ? (
                              <div className="absolute inset-0 animate-pulse bg-white/[0.06]" />
                            ) : (
                              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/[0.03] text-white/30">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                <span className="text-[10px] font-medium tracking-wide uppercase">
                                  Processing
                                </span>
                              </div>
                            )}

                            {picksOn ? (
                              <>
                                {/* Bride and groom picks — always visible, bottom-left so they
                                    never sit under the download button on a narrow portrait
                                    tile; they wrap onto two lines when the tile is too narrow.
                                    Each stops propagation so a tap picks without opening the
                                    lightbox. */}
                                {picked.both && (
                                  <span className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-black shadow-md">
                                    <Heart className="h-3 w-3 fill-current" /> Both
                                  </span>
                                )}
                                <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1">
                                  {(["bride", "groom"] as const).map((who) => (
                                    <PickButton
                                      key={who}
                                      who={who}
                                      on={picked[who]}
                                      onToggle={() => handlePickToggle(asset, who)}
                                    />
                                  ))}
                                </div>
                              </>
                            ) : (
                              // Select toggle — always visible (previously a hover overlay sat
                              // under a separate badge at the same corner, so clicking to DESELECT
                              // hit the badge and did nothing). One button, stops propagation so
                              // tapping the star selects without opening the lightbox.
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStarToggle(asset);
                                }}
                                title={
                                  asset.starred ? "Deselect this photo" : "Select for your album"
                                }
                                className={`absolute top-2 left-2 rounded-md p-1.5 shadow-md backdrop-blur transition ${
                                  asset.starred
                                    ? "bg-black/40 text-amber-400"
                                    : "bg-black/35 text-white/90 opacity-80 hover:bg-black/60 group-hover:opacity-100"
                                }`}
                              >
                                <Star
                                  className={`h-4 w-4 ${asset.starred ? "fill-amber-400 text-amber-400" : ""}`}
                                />
                              </button>
                            )}

                            {downloadsOn && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void downloadPhoto(asset);
                                }}
                                disabled={savingId === asset.id}
                                aria-label={`Download ${asset.original_name ?? "photo"} in full quality`}
                                title="Download full quality"
                                className="absolute top-2 right-2 rounded-md bg-black/35 p-1.5 text-white/90 opacity-80 shadow-md backdrop-blur transition hover:bg-black/60 group-hover:opacity-100"
                              >
                                {savingId === asset.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Download className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      }}
                    />
                  )}

                  {/* Sentinel: as it nears the viewport the next page is signed and revealed. */}
                  {visibleCount < shownAssets.length && (
                    <div
                      ref={loadMoreRef}
                      className="flex items-center justify-center py-10 text-white/30"
                    >
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "schedule" && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-semibold text-white/80 mb-6">Your Event Schedule</h3>
              <div className="space-y-4">
                {notesData.schedule.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">
                    Your studio hasn't added the event schedule yet.
                  </p>
                )}
                {notesData.schedule.map((event: any, idx: number) => (
                  <div key={idx} className="rounded-2xl border border-white/5 bg-white/[0.01] p-5">
                    <h4 className="font-bold text-white/90">{event.name}</h4>
                    <p className="text-xs text-white/40 mt-1 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-amber-400" /> {event.time}
                    </p>
                    <p className="text-sm text-white/60 mt-3">{event.details}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "quote" && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-semibold text-white/80 mb-4">Quote Document</h3>
              {notesData.quote_url ? (
                <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4">
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-5 w-5 text-emerald-400" />
                    <div>
                      <span className="text-sm font-medium text-emerald-400">
                        Quote document available
                      </span>
                      <a
                        href={notesData.quote_url}
                        target="_blank"
                        rel="noreferrer"
                        className="block text-xs text-white/55 hover:underline mt-0.5"
                      >
                        View & Download Quote Document
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-white/40">No quote document uploaded yet.</div>
              )}
            </div>
          )}

          {activeTab === "deliverables" && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-semibold text-white/80 mb-6">Deliverables</h3>
              <div className="divide-y divide-white/5">
                {notesData.deliverables.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">
                    Your studio hasn't listed the deliverables yet.
                  </p>
                )}
                {notesData.deliverables.map((item: string, idx: number) => (
                  <div key={idx} className="py-3 flex items-center gap-2 text-sm text-white/70">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    {item}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "payments" && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-semibold text-white/80 mb-6">Payments Summary</h3>
              <div className="grid gap-4 grid-cols-2 md:grid-cols-4 mb-8">
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">Total Amount</span>
                  <span className="font-bold text-lg">
                    ₹{Number(notesData.payments.total_amount).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">
                    {payBreakdown.gstType === "none"
                      ? "Tax (No GST)"
                      : `Tax (${payBreakdown.taxPct}%${payBreakdown.gstType === "inclusive" ? " incl." : ""})`}
                  </span>
                  <span className="font-bold text-lg">
                    ₹{Number(payBreakdown.taxAmount).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">Total Incl. Tax</span>
                  <span className="font-bold text-lg">
                    ₹{Number(payBreakdown.totalWithTax).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">Balance Due</span>
                  <span className="font-bold text-lg text-amber-400">
                    {/* Never negative for the couple: an overpayment reads as ₹0 due. */}
                    {`₹${Math.max(0, Number(calcBalance())).toLocaleString("en-IN")}`}
                  </span>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-white/5">
                <table className="w-full text-sm text-left">
                  <thead className="bg-white/5 text-xs text-white/40 uppercase">
                    <tr>
                      <th className="px-5 py-3">Split Label</th>
                      <th className="px-5 py-3">Amount</th>
                      <th className="px-5 py-3">Due Date</th>
                      <th className="px-5 py-3">Mode</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {notesData.payments.splits.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-5 py-6 text-center text-xs text-white/40">
                          No payments scheduled yet.
                        </td>
                      </tr>
                    )}
                    {notesData.payments.splits.map((split: any, idx: number) => (
                      <tr key={idx} className="hover:bg-white/[0.02] transition">
                        <td className="px-5 py-3 font-medium text-white/80">{split.label}</td>
                        <td className="px-5 py-3">₹{split.amount.toLocaleString("en-IN")}</td>
                        <td className="px-5 py-3 text-white/40">
                          {formatDisplayDate(split.due_date) || "To be confirmed"}
                        </td>
                        <td className="px-5 py-3 text-white/40">{split.mode}</td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              split.status === "Received"
                                ? "bg-emerald-500/10 text-emerald-400"
                                : "bg-amber-500/10 text-amber-400"
                            }`}
                          >
                            {split.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox — full image with prev/next and keyboard nav. The client can also
          select/deselect from here. Clicking the backdrop closes it. */}
      {lightboxAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            onClick={() => setLightboxIndex(null)}
            title="Close (Esc)"
            className="absolute right-5 top-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>

          {shownAssets.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                showPrev();
              }}
              title="Previous (←)"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:left-6"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          <div className="flex max-h-[90vh] max-w-[92vw] flex-col items-center gap-4">
            {lightboxAsset.previewUrl ? (
              <LightboxImage
                // Remount per photo so the placeholder/loaded state resets cleanly.
                key={lightboxAsset.id}
                thumb={lightboxAsset.thumbUrl ?? undefined}
                full={lightboxAsset.previewUrl}
                alt={lightboxAsset.original_name}
              />
            ) : (
              // No web preview yet (camera RAW or a very large file still being processed). We do
              // NOT load the original into an <img> — a 100 MB RAW can't be displayed by the browser
              // and would just freeze it. Offer the original as a download instead.
              <div
                className="flex h-64 w-80 max-w-[90vw] flex-col items-center justify-center gap-3 rounded-xl bg-white/5 px-6 text-center text-white/50"
                onClick={(e) => e.stopPropagation()}
              >
                <Loader2 className="h-7 w-7 animate-spin text-white/40" />
                <p className="text-sm">A web preview for this photo is still being generated.</p>
                {downloadsOn && (
                  // A real save: <a download> is ignored on another origin's URL (it opened the file).
                  <button
                    type="button"
                    onClick={() => void downloadPhoto(lightboxAsset)}
                    disabled={savingId === lightboxAsset.id}
                    className="rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
                  >
                    Download original
                  </button>
                )}
              </div>
            )}
            <div
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-white/70"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="max-w-[50vw] truncate">{lightboxAsset.original_name}</span>
              <span className="text-white/30">
                {(lightboxIndex ?? 0) + 1} / {shownAssets.length}
              </span>
              {picksOn ? (
                <>
                  {(["bride", "groom"] as const).map((who) => (
                    <PickButton
                      key={who}
                      who={who}
                      size="md"
                      on={picksOf(lightboxAsset)[who]}
                      onToggle={() => handlePickToggle(lightboxAsset, who)}
                    />
                  ))}
                  {picksOf(lightboxAsset).both && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-black">
                      <Heart className="h-3 w-3 fill-current" /> Both chose
                    </span>
                  )}
                </>
              ) : (
                <button
                  onClick={() => handleStarToggle(lightboxAsset)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    lightboxAsset.starred
                      ? "bg-amber-400/20 text-amber-400"
                      : "bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${lightboxAsset.starred ? "fill-amber-400" : ""}`}
                  />
                  {lightboxAsset.starred ? "Selected" : "Select"}
                </button>
              )}
              {downloadsOn && (
                <button
                  type="button"
                  onClick={() => void downloadPhoto(lightboxAsset)}
                  disabled={savingId === lightboxAsset.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  {savingId === lightboxAsset.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download
                </button>
              )}
            </div>
          </div>

          {shownAssets.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                showNext();
              }}
              title="Next (→)"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:right-6"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Lightbox image with a progressive load: the already-cached thumbnail shows instantly (blurred)
 * while the screen-sized preview loads, then the preview fades in sharp. Avoids staring at a blank
 * while a large image downloads. Remount via `key` per photo to reset state.
 */
function LightboxImage({ thumb, full, alt }: { thumb?: string; full?: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="relative flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
      {thumb && (
        <img
          src={thumb}
          alt=""
          aria-hidden="true"
          className={`max-h-[80vh] max-w-[92vw] rounded-xl object-contain shadow-2xl ${
            loaded ? "invisible" : "blur-md"
          }`}
        />
      )}
      {full && (
        <img
          src={full}
          alt={alt}
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full rounded-xl object-contain shadow-2xl transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}

/** A photo as the pick and star toggles need it. */
type PickablePhoto = {
  id: string;
  starred?: boolean | null;
  bride_pick?: boolean | null;
  groom_pick?: boolean | null;
};

/** An error's message, for a toast. */
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What the "Download …" button saves under each filter. */
const DOWNLOAD_WHAT: Record<PickFilter, string> = {
  all: "selected",
  bride: "bride's picks",
  groom: "groom's picks",
  both: "photos you both chose",
};

/** The filter chips' colour dots: rose for the bride, sky for the groom, amber for both. */
const PICK_DOT: Record<Exclude<PickFilter, "all">, string> = {
  bride: "bg-rose-400",
  groom: "bg-sky-400",
  both: "bg-amber-400",
};

/**
 * One person's pick on a photo: "Bride" or "Groom", filled in their colour once picked. Used on
 * every grid tile (small) and in the lightbox (md). Stops propagation so a tap on a tile picks
 * the photo without opening the lightbox.
 */
function PickButton({
  who,
  on,
  onToggle,
  size = "sm",
}: {
  who: PickWho;
  on: boolean;
  onToggle: () => void;
  size?: "sm" | "md";
}) {
  const name = who === "bride" ? "Bride" : "Groom";
  const onColour = who === "bride" ? "bg-rose-500 text-white" : "bg-sky-500 text-white";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove the ${who}'s pick` : `Pick for the ${who}`}
      title={on ? `Picked by the ${who}. Tap to remove.` : `Pick for the ${who}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`inline-flex items-center gap-1 rounded-full font-semibold shadow-md backdrop-blur transition ${
        size === "md" ? "px-3 py-1.5 text-xs" : "px-2 py-1 text-[10px]"
      } ${on ? onColour : "bg-black/45 text-white/90 hover:bg-black/70"}`}
    >
      <Heart
        className={`${size === "md" ? "h-3.5 w-3.5" : "h-3 w-3"} ${on ? "fill-current" : ""}`}
      />
      {name}
    </button>
  );
}

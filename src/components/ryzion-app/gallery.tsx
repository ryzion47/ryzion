import { motion } from "motion/react";
import { Layout, useIsStaff } from "./shell";
import {
  Upload,
  Star,
  Trash2,
  Loader2,
  Plus,
  X,
  ImageIcon,
  ArrowLeft,
  FolderPlus,
  Sparkles,
  CheckCircle2,
  Share2,
  Copy,
  Check,
  Camera,
  Lock,
  FileText,
} from "lucide-react";
import { JustifiedGrid } from "@/components/ui/justified-grid";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  listGalleryOverview,
  createAlbum,
  deleteAlbum,
  listGalleryAssets,
  toggleStar,
  registerUploadedAsset,
  signAssetUrls,
  deleteAsset,
} from "@/lib/gallery.functions";
import { triggerAlbumFaceIndex } from "@/lib/face-search.functions";
import { processFaceIndexNow } from "@/lib/storage.functions";
import { getSubscriptionDetails } from "@/lib/settings.functions";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { CameraConnectModal } from "./camera-connect-modal";
import { useUpload, GALLERY_UPLOADED_EVENT } from "./upload-context";
import { PhotoViewer } from "./photo-viewer";
import { useModalA11y } from "@/hooks/use-modal-a11y";
import { isPhotoFile, fileExtLabel } from "@/lib/storage/photo-kind";

type Overview = Awaited<ReturnType<typeof listGalleryOverview>>;
type Album = Overview["albums"][number];
type ClientCard = Overview["projects"][number];
type CoverRef = NonNullable<Album["cover"]>;
type Asset = Awaited<ReturnType<typeof listGalleryAssets>>[number];

/** The photos on screen: one folder's, or the unsorted ones. The front page has no photo grid. */
type PhotoView = { albumId: string } | { unsorted: true };
const viewKey = (v: PhotoView | null) => (!v ? null : "albumId" in v ? v.albumId : "unsorted");
const assetQuery = (v: PhotoView) =>
  "albumId" in v ? { albumId: v.albumId } : { unsorted: true as const };

const UNSORTED_TINT = "from-zinc-300 via-slate-300 to-zinc-400";

const eventDay = (d: string | null) =>
  d
    ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

const TINTS = [
  "from-amber-300 via-orange-300 to-rose-400",
  "from-rose-300 via-fuchsia-300 to-violet-400",
  "from-sky-300 via-indigo-300 to-violet-400",
  "from-emerald-300 via-teal-300 to-cyan-400",
  "from-fuchsia-300 via-pink-300 to-rose-400",
  "from-teal-300 via-sky-300 to-blue-400",
];

const photoCount = (n: number) => `${n.toLocaleString()} photo${n === 1 ? "" : "s"}`;
/** "5 photos · 1 other file": a stray notes.txt isn't a photo (QA 26 Dec, ISSUE-086). */
const photoAndFileCount = (photos: number, files = 0) =>
  files > 0
    ? `${photoCount(photos)} · ${files.toLocaleString()} other file${files === 1 ? "" : "s"}`
    : photoCount(photos);
const folderCount = (n: number) => `${n} folder${n === 1 ? "" : "s"}`;

const fmtBytes = (b: number) => {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
};

// Tiles fetched per page. Small on purpose: the browser has to download AND decode every image,
// so pulling hundreds of full-res originals at once is what freezes the tab. Load the rest on
// demand instead.
const PAGE_SIZE = 40;

export function GalleryPage() {
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const _overview = useServerFn(listGalleryOverview);
  const _createAlbum = useServerFn(createAlbum);
  const _deleteAlbum = useServerFn(deleteAlbum);
  const _assets = useServerFn(listGalleryAssets);
  const _toggleStar = useServerFn(toggleStar);
  const _register = useServerFn(registerUploadedAsset);
  const _signMany = useServerFn(signAssetUrls);
  const _delAsset = useServerFn(deleteAsset);
  const _triggerFaceIndex = useServerFn(triggerAlbumFaceIndex);
  const _processFaceIndex = useServerFn(processFaceIndexNow);

  // One upload path for the whole app: the Gallery module and a project's Photos tab both hand
  // files to the app-wide UploadProvider, so the progress UI (the floating popup) and behaviour
  // are identical everywhere, and an upload keeps running if the user navigates away mid-upload.
  const { startUpload, uploading, queue: uploadQueue } = useUpload();
  const _subscription = useServerFn(getSubscriptionDetails);
  // AI Face Scan runs on Growth and Enterprise only (the server enforces it). Knowing the plan up
  // front means other plans see a locked button instead of a fake "Scanning Faces…" that ends
  // in an upgrade error, and no guest link that can never match a selfie (QA 24 Dec, ISSUE-024).
  // null = not known yet: let the click through and the server decide.
  const [plan, setPlan] = useState<string | null>(null);
  useEffect(() => {
    void _subscription()
      .then((s: { plan?: string }) => setPlan((s?.plan || "FREE").toUpperCase()))
      .catch(() => setPlan(null));
  }, [_subscription]);
  const faceScanLocked = plan !== null && plan !== "GROWTH" && plan !== "ENTERPRISE";
  const explainFaceScanLock = () =>
    toast.info(
      "AI Face Scan comes with the Growth plan, launching soon. Guests will then find their own photos with a selfie.",
    );

  const [albums, setAlbums] = useState<Album[]>([]);
  const [clients, setClients] = useState<ClientCard[]>([]);
  const [looseAlbumIds, setLooseAlbumIds] = useState<string[]>([]);
  const [unsorted, setUnsorted] = useState({ count: 0, bytes: 0 });
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});
  const [activeClientId, setActiveClientId] = useState<string | null>(null);
  const [unsortedOpen, setUnsortedOpen] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [activeAlbum, setActiveAlbum] = useState<Album | null>(null);
  const [modal, setModal] = useState(false);
  const [shareModal, setShareModal] = useState(false);
  const [cameraModal, setCameraModal] = useState(false);
  const shareDialog = useModalA11y(shareModal, () => setShareModal(false), {
    label: "Guest face scan link",
  });
  const [copiedLink, setCopiedLink] = useState(false);
  const [indexingAI, setIndexingAI] = useState(false);
  const [faceProgress, setFaceProgress] = useState<{ done: number; total: number } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Cover thumbnails, signed once per photo (again only when its thumbnail becomes ready). A cover
  // that fails to load (its link expired while the page sat open) is re-signed once.
  const coverSigned = useRef<Map<string, string>>(new Map());
  const coverRetried = useRef<Set<string>>(new Set());
  const signCovers = async (refs: CoverRef[]) => {
    const items = new Map<string, "thumb" | "original">();
    for (const r of refs) {
      const variant = r.thumbReady ? "thumb" : "original";
      if (coverSigned.current.get(r.id) !== variant) items.set(r.id, variant);
    }
    if (items.size === 0) return;
    for (const [id, variant] of items) coverSigned.current.set(id, variant);
    const all = [...items].map(([id, variant]) => ({ id, variant }));
    for (let i = 0; i < all.length; i += 200) {
      const chunk = all.slice(i, i + 200);
      try {
        const { urls: signed } = await _signMany({ data: { items: chunk, ttl: 900, width: 400 } });
        setCoverUrls((prev) => ({ ...prev, ...signed }));
      } catch (err) {
        console.error("Failed to sign album covers:", err);
        for (const it of chunk) coverSigned.current.delete(it.id);
      }
    }
  };
  const onCoverError = (cover: CoverRef) => {
    setCoverUrls((prev) => {
      const next = { ...prev };
      delete next[cover.id];
      return next;
    });
    if (coverRetried.current.has(cover.id)) return; // gradient from now on
    coverRetried.current.add(cover.id);
    coverSigned.current.delete(cover.id);
    void signCovers([cover]);
  };

  const refreshAlbums = async () => {
    const o = await _overview();
    setAlbums(o.albums);
    setClients(o.projects);
    // A client whose last folder was just deleted is gone: don't reopen it if it comes back.
    setActiveClientId((prev) => (prev && o.projects.some((p) => p.id === prev) ? prev : null));
    setLooseAlbumIds(o.looseAlbumIds);
    setUnsorted(o.unsorted);
    const refs = [...o.projects.map((p) => p.cover), ...o.albums.map((a) => a.cover)].filter(
      (c): c is CoverRef => Boolean(c),
    );
    // The covers come back already signed, so the cards show them in the same render. Only a
    // cover that's new, or whose thumbnail has just become ready, takes the new link: an unchanged
    // one keeps the link it has, so a refresh after an upload doesn't reload every cover image.
    // No links at all (signing failed on the server): sign them here instead.
    if (!o.coverUrls) {
      void signCovers(refs);
      return;
    }
    const fresh: Record<string, string> = {};
    for (const r of refs) {
      const variant = r.thumbReady ? "thumb" : "original";
      if (coverSigned.current.get(r.id) === variant) continue;
      coverSigned.current.set(r.id, variant);
      const url = o.coverUrls[r.id];
      if (url) fresh[r.id] = url;
    }
    setCoverUrls((prev) => ({ ...prev, ...fresh }));
  };

  // Sign a page of tiles at ~400px in one batched round-trip. `merge` keeps the URLs already
  // signed for earlier pages (used when paginating) instead of replacing the whole map. Ask the
  // CDN for a downscaled rendition so a tile pulls tens of KB, not a multi-megabyte original.
  const signInto = async (list: Asset[], merge: boolean) => {
    if (list.length === 0) {
      if (!merge) setUrls({});
      return;
    }
    const items = list.map((a) => ({
      id: a.id,
      variant: (a.thumb_status === "ready" ? "thumb" : "original") as "thumb" | "original",
    }));
    try {
      const { urls: signed } = await _signMany({ data: { items, ttl: 900, width: 400 } });
      setUrls((prev) => (merge ? { ...prev, ...signed } : signed));
    } catch (err) {
      console.error("Failed to sign gallery URLs:", err);
    }
  };

  const photoView: PhotoView | null = activeAlbum
    ? { albumId: activeAlbum.id }
    : unsortedOpen
      ? { unsorted: true }
      : null;

  const refreshAssets = async (view: PhotoView) => {
    // Only the first page up front — the grid renders immediately and URLs stream in. The browser
    // then only has to download/decode a screenful of images instead of the entire album at once.
    const list = await _assets({
      data: { ...assetQuery(view), limit: PAGE_SIZE, offset: 0 },
    });
    setAssets(list);
    setHasMore(list.length === PAGE_SIZE);
    void signInto(list, false);
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore || !photoView) return;
    setLoadingMore(true);
    try {
      const page = await _assets({
        data: { ...assetQuery(photoView), limit: PAGE_SIZE, offset: assets.length },
      });
      setAssets((prev) => [...prev, ...page]);
      setHasMore(page.length === PAGE_SIZE);
      void signInto(page, true);
    } finally {
      setLoadingMore(false);
    }
  };

  // The upload listener below is registered once, so it reads the open view and loaded tiles
  // through refs rather than the values captured when it was registered.
  const viewKeyRef = useRef<string | null>(null);
  const assetsRef = useRef<Asset[]>([]);
  const urlsRef = useRef<Record<string, string>>({});
  const currentViewKey = viewKey(photoView);
  useEffect(() => {
    viewKeyRef.current = currentViewKey;
  }, [currentViewKey]);
  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);
  useEffect(() => {
    urlsRef.current = urls;
  }, [urls]);

  // Refresh the open view while uploads land, without disturbing it: keep as many tiles as are
  // already loaded, and sign only tiles that are new or whose thumbnail just became ready, so the
  // photos already on screen don't all reload every few seconds.
  const refreshAssetsQuiet = async (view: PhotoView) => {
    const loaded = assetsRef.current.length;
    if (loaded > 200) return; // scrolled deep; the listing caps a page at 200
    const limit = Math.max(PAGE_SIZE, loaded);
    const list = await _assets({ data: { ...assetQuery(view), limit, offset: 0 } });
    if (viewKeyRef.current !== viewKey(view)) return; // the user opened another view meanwhile
    const before = new Map(assetsRef.current.map((a) => [a.id, a.thumb_status]));
    const changed = list.filter(
      (a) => !urlsRef.current[a.id] || before.get(a.id) !== a.thumb_status,
    );
    setAssets(list);
    setHasMore(list.length === limit);
    void signInto(changed, true);
  };

  // Album counts are recounted at most every few seconds while a batch uploads: the engine fires
  // an event every few files, and recounting reads every album photo.
  const albumsRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshAlbumsSoon = () => {
    if (albumsRefreshTimer.current) return;
    albumsRefreshTimer.current = setTimeout(() => {
      albumsRefreshTimer.current = null;
      void refreshAlbums();
    }, 3000);
  };
  useEffect(
    () => () => {
      if (albumsRefreshTimer.current) clearTimeout(albumsRefreshTimer.current);
    },
    [],
  );

  // The upload engine fires this every few files and after each thumbnail pass, so new photos
  // (and then their thumbnails) appear while a batch is still uploading, as in a project's Photos
  // tab. It used to refresh only once the whole batch had finished, so a 62-photo upload showed
  // "0 photos" until the end.
  useEffect(() => {
    const onUploaded = (e: Event) => {
      const albumId = (e as CustomEvent<{ albumId?: string }>).detail?.albumId;
      refreshAlbumsSoon(); // photo counts, sizes and covers
      // A batch of files names its album (none = unsorted); a thumbnail pass names none and may
      // have finished tiles in whichever view is open. The front page has no photo grid.
      const key = viewKeyRef.current;
      if (!key) return;
      if (albumId === undefined || albumId === key) {
        void refreshAssetsQuiet(key === "unsorted" ? { unsorted: true } : { albumId: key });
      }
    };
    window.addEventListener(GALLERY_UPLOADED_EVENT, onUploaded);
    return () => window.removeEventListener(GALLERY_UPLOADED_EVENT, onUploaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        await refreshAlbums();
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPhotos = async (view: PhotoView) => {
    setAssets([]);
    setUrls({});
    setLoading(true);
    try {
      await refreshAssets(view);
    } finally {
      setLoading(false);
    }
  };

  const openAlbum = async (a: Album) => {
    setUnsortedOpen(false);
    setActiveAlbum(a);
    await openPhotos({ albumId: a.id });
  };

  const openUnsorted = async () => {
    setActiveAlbum(null);
    setUnsortedOpen(true);
    await openPhotos({ unsorted: true });
  };

  // The client whose folders are open: picked on the front page, or the one an open folder belongs
  // to. If its last folder was deleted it's no longer listed, and the front page shows instead.
  const activeClient =
    clients.find((c) => c.id === (activeAlbum ? activeAlbum.project_id : activeClientId)) ?? null;
  const albumById = useMemo(() => new Map(albums.map((a) => [a.id, a])), [albums]);
  const clientFolders = activeClient
    ? activeClient.albumIds.map((id) => albumById.get(id)).filter((a): a is Album => Boolean(a))
    : [];
  const looseAlbums = looseAlbumIds
    .map((id) => albumById.get(id))
    .filter((a): a is Album => Boolean(a));

  // Back one level: folder → its client's folders (or the front page), client / unsorted → front.
  const goBack = () => {
    if (activeAlbum) {
      setActiveClientId(activeClient ? activeClient.id : null);
      setActiveAlbum(null);
    } else {
      setActiveClientId(null);
      setUnsortedOpen(false);
    }
    setAssets([]);
    setUrls({});
    setHasMore(false);
  };
  // An album with no client goes back to the Gallery, not "All clients" (ISSUE-086).
  const backLabel =
    activeAlbum && activeClient ? activeClient.name : activeAlbum ? "Gallery" : "All clients";

  const openAlbumStats = activeAlbum
    ? (albums.find((a) => a.id === activeAlbum.id) ?? activeAlbum)
    : null;
  const loadedPhotos = assets.filter((a) => isPhotoFile(a.mime, a.original_name)).length;
  const albumPhotoTotal = Math.max(openAlbumStats?.count ?? 0, loadedPhotos);
  const albumFileTotal = Math.max(openAlbumStats?.files ?? 0, assets.length - loadedPhotos);
  // Every tile in the open view, for the viewer's "n / total" and "Load more".
  const viewTotal = activeAlbum
    ? albumPhotoTotal + albumFileTotal
    : Math.max(unsorted.count, assets.length);

  const totals = useMemo(() => {
    const bytes = albums.reduce((s, a) => s + a.bytes, 0) + unsorted.bytes;
    const count = albums.reduce((s, a) => s + a.count, 0) + unsorted.count;
    const starred = albums.reduce((s, a) => s + a.starred, 0);
    return { bytes, count, starred };
  }, [albums, unsorted]);

  const handleUpload = (files: FileList | null) => {
    if (!files || !files.length) return;
    // Hand off to the app-wide upload context: it runs the upload loop, shows the shared progress
    // popup, drains thumbnails/face-index, and fires GALLERY_UPLOADED_EVENT so the grid below
    // refreshes progressively. We don't await it — the page stays responsive and the upload keeps
    // going even if the user navigates away. No album → general-gallery upload (albums list).
    void startUpload(Array.from(files), { albumId: activeAlbum?.id });
    if (fileRef.current) fileRef.current.value = "";
  };

  const onToggleStar = async (a: Asset) => {
    setAssets((prev) => prev.map((x) => (x.id === a.id ? { ...x, starred: !x.starred } : x)));
    try {
      await _toggleStar({ data: { id: a.id, starred: !a.starred } });
    } catch (err) {
      // The star was shown straight away; a refused save used to leave it looking saved.
      setAssets((prev) => prev.map((x) => (x.id === a.id ? { ...x, starred: a.starred } : x)));
      toast.error(`Couldn't save the star: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const onDeleteAsset = async (id: string) => {
    if (
      !(await confirm({ title: "Delete this photo?", confirmLabel: "Delete", destructive: true }))
    )
      return;
    try {
      await _delAsset({ data: { id } });
    } catch (err) {
      toast.error(`Couldn't delete the photo: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    setAssets((prev) => prev.filter((a) => a.id !== id));
    await refreshAlbums();
  };

  const onDeleteAlbum = async (a: Album) => {
    if (
      !(await confirm({
        title: `Delete album "${a.name}"?`,
        // deleteAlbum removes every photo in it and frees their storage; this used to promise
        // the photos would "remain unfiled".
        description:
          "This permanently deletes the album and every photo inside it, and frees their storage. This can't be undone.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    try {
      await _deleteAlbum({ data: { id: a.id } });
    } catch (err) {
      // Was unhandled: a refused delete showed nothing at all.
      toast.error(`Couldn't delete the album: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    setAlbums((prev) => prev.filter((x) => x.id !== a.id));
    await refreshAlbums(); // the client's totals and cover
  };

  const onAIFaceScan = async () => {
    if (!activeAlbum) return;
    if (assets.length === 0) {
      toast.error("Upload some photos to this album before running AI Face Scan.");
      return;
    }
    setIndexingAI(true);
    setFaceProgress(null);
    try {
      // Queues every not-yet-indexed photo and indexes a first batch of 8.
      const res = await _triggerFaceIndex({ data: { albumId: activeAlbum.id } });
      if (res.photosCount === 0) {
        toast.success(`✨ ${res.message}`);
        return;
      }
      if (!res.serviceConfigured) {
        toast.error(
          "Photos are queued, but the face-scan service isn't set up on this server yet. They'll be indexed once it is.",
        );
        return;
      }

      // Keep indexing batches of 8 until the queue is empty, instead of leaving everything after
      // the first batch to the daily cron. Capped so a stuck queue can't loop forever: a failing
      // photo is retried at most 3 times, so 3 passes per batch plus slack is always enough.
      const total = res.photosCount;
      let done = res.indexedNow;
      setFaceProgress({ done: Math.min(done, total), total });
      const maxPasses = Math.ceil(total / 8) * 3 + 5;
      let passes = 0;
      let finished = false;
      let stopped = false;
      // Three batches in flight at once. Safe because each claim takes different photos (the
      // queue claims with FOR UPDATE SKIP LOCKED), and Modal scales out to serve them in parallel.
      const FACE_INDEX_CONCURRENCY = 3;
      const drainWorker = async () => {
        while (!finished && !stopped && passes < maxPasses) {
          passes++;
          let r: Awaited<ReturnType<typeof _processFaceIndex>>;
          try {
            r = await _processFaceIndex({ data: { limit: 8 } });
          } catch {
            stopped = true; // transient failure — the cron picks up the rest
            return;
          }
          if (r.rateLimited) {
            stopped = true;
            return;
          }
          if (!r.claimed) {
            finished = true; // nothing left to claim; other workers finish their batch and exit
            return;
          }
          // The queue is shared, so a batch can include other albums' photos; cap the display.
          done += r.indexed;
          setFaceProgress({ done: Math.min(done, total), total });
        }
      };
      await Promise.all(Array.from({ length: FACE_INDEX_CONCURRENCY }, drainWorker));

      if (finished) {
        toast.success(
          `✨ Face indexing finished for ${total} photo(s). Guests can now find themselves with a selfie.`,
        );
      } else {
        toast.success(
          `✨ Indexed ${Math.min(done, total)} of ${total} photos so far. The rest will finish in the background.`,
        );
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes("Growth Plan") || msg.includes("exclusively available")) {
        toast.error(
          "AI Face Scan is exclusive to the Growth Plan. Upgrade under Studio → Settings → Plan & Billing.",
        );
      } else {
        toast.error(`Face Scan notice: ${msg}`);
      }
    } finally {
      setIndexingAI(false);
      setFaceProgress(null);
      await refreshAlbums().catch(() => {});
    }
  };

  return (
    <Layout
      activePath="/app/gallery"
      breadcrumb={[
        "Studio",
        "Gallery",
        ...(activeClient ? [activeClient.name] : []),
        ...(activeAlbum ? [activeAlbum.name] : unsortedOpen ? ["Unsorted photos"] : []),
      ]}
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {(activeAlbum || activeClient || unsortedOpen) && (
            <button
              onClick={goBack}
              className="mb-2 inline-flex max-w-full items-center gap-1 text-xs text-white/50 hover:text-white"
            >
              <ArrowLeft className="h-3 w-3 shrink-0" />
              <span className="truncate">{backLabel}</span>
            </button>
          )}
          <h1 className="truncate text-4xl font-semibold tracking-tight">
            {activeAlbum
              ? activeAlbum.name
              : activeClient
                ? activeClient.name
                : unsortedOpen
                  ? "Unsorted photos"
                  : "Gallery"}
          </h1>
          <p className="mt-2 text-sm text-white/50">
            {activeAlbum
              ? // The album's real total, not the page of tiles loaded so far (that said "40"),
                // but never fewer than the photos already on screen: during an upload the stored
                // count lags and the header said "0 photos" over a filling grid (ISSUE-085).
                photoAndFileCount(albumPhotoTotal, albumFileTotal) + " in this album"
              : activeClient
                ? `${photoCount(activeClient.count)} · ${fmtBytes(activeClient.bytes)} · ${folderCount(activeClient.albumIds.length)}`
                : unsortedOpen
                  ? `${photoCount(unsorted.count)} · ${fmtBytes(unsorted.bytes)} · not in any folder`
                  : `${photoCount(totals.count)} · ${fmtBytes(totals.bytes)} · ${totals.starred} starred`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeAlbum && (
            <>
              <button
                onClick={() => (faceScanLocked ? explainFaceScanLock() : setShareModal(true))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/90 hover:bg-white/10 transition-colors shadow-sm"
                title="Get shareable link for event guests to scan selfie and find their photos"
              >
                <Share2 className="h-3.5 w-3.5 text-white/70" />
                Share Guest Link
              </button>
              {/* Owners and admins only: useIsStaff() means the restricted 'staff' role, which
                  createIngestToken rejects, same as album delete below. */}
              {!isStaff && (
                <button
                  onClick={() => setCameraModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-500/50 transition-colors shadow-sm"
                  title="Let a camera upload photos straight into this album while you shoot"
                >
                  <Camera className="h-3.5 w-3.5 text-emerald-400" />
                  Connect a camera
                </button>
              )}
              <button
                onClick={faceScanLocked ? explainFaceScanLock : onAIFaceScan}
                disabled={indexingAI || (!faceScanLocked && assets.length === 0)}
                aria-label={faceScanLocked ? "AI Face Scan (Growth plan)" : undefined}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20 hover:border-indigo-500/50 disabled:opacity-60 transition-colors shadow-sm"
                title="Batch index faces on serverless GPU for instant guest selfie matching"
              >
                {indexingAI ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                    {faceProgress
                      ? `Indexing ${faceProgress.done}/${faceProgress.total}…`
                      : "Scanning Faces…"}
                  </>
                ) : faceScanLocked ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-indigo-400/70" />
                    AI Face Scan
                    <span className="rounded bg-indigo-500/20 px-1 py-px text-[9px] uppercase tracking-wider">
                      Growth
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                    AI Face Scan
                  </>
                )}
              </button>
            </>
          )}
          {!activeAlbum && !unsortedOpen && (
            <button
              onClick={() => setModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs text-white/70 hover:border-white/20"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {activeClient ? "New folder" : "New album"}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
          {/* A client's page lists folders: photos go into a folder, so open one to upload. */}
          {(activeAlbum || !activeClient) && (
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading > 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-60"
            >
              {uploading > 0 ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {uploading}…
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-24 text-white/40">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}

      {!loading && !activeAlbum && !unsortedOpen && !activeClient && (
        <>
          {albums.length === 0 && unsorted.count === 0 && (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.02] py-20 text-center">
              <ImageIcon className="mb-3 h-8 w-8 text-white/30" />
              <div className="text-sm font-medium text-white/80">No photos yet</div>
              <div className="mt-1 text-xs text-white/40">
                Create an album or upload photos to get started.
              </div>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-4 py-2 text-xs text-white/80"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  New album
                </button>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </button>
              </div>
            </div>
          )}

          {/* One card per client: a folder is named after the day ("Wedding", "Reception"), so the
              front page shows whose photos they are, with a cover and how much they hold. */}
          {clients.length > 0 && (
            <div className="mb-10">
              <h2 className="mb-3 text-sm font-medium text-white/80">Clients</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {clients.map((c, i) => {
                  const day = eventDay(c.event_date);
                  return (
                    <CoverCard
                      key={c.id}
                      index={i}
                      title={c.name}
                      meta={[day, photoAndFileCount(c.count, c.files), fmtBytes(c.bytes)]
                        .filter(Boolean)
                        .join(" · ")}
                      badge={folderCount(c.albumIds.length)}
                      tint={albumById.get(c.albumIds[0])?.cover_tint ?? TINTS[0]}
                      coverUrl={c.cover ? coverUrls[c.cover.id] : undefined}
                      onCoverError={c.cover ? () => onCoverError(c.cover!) : undefined}
                      onOpen={() => setActiveClientId(c.id)}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {(looseAlbums.length > 0 || unsorted.count > 0) && (
            <div className="mb-10">
              <h2 className="mb-3 text-sm font-medium text-white/80">
                {clients.length > 0 ? "Other albums" : "Albums"}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {looseAlbums.map((a, i) => (
                  <AlbumCard
                    key={a.id}
                    index={i}
                    album={a}
                    coverUrl={a.cover ? coverUrls[a.cover.id] : undefined}
                    onCoverError={a.cover ? () => onCoverError(a.cover!) : undefined}
                    onOpen={() => openAlbum(a)}
                    onDelete={isStaff ? undefined : () => onDeleteAlbum(a)}
                  />
                ))}
                {unsorted.count > 0 && (
                  <CoverCard
                    index={looseAlbums.length}
                    title="Unsorted photos"
                    meta={`${photoCount(unsorted.count)} · ${fmtBytes(unsorted.bytes)}`}
                    tint={UNSORTED_TINT}
                    onOpen={openUnsorted}
                  />
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* A client's folders, each with its own cover. */}
      {!loading && !activeAlbum && activeClient && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clientFolders.map((a, i) => (
            <AlbumCard
              key={a.id}
              index={i}
              album={a}
              coverUrl={a.cover ? coverUrls[a.cover.id] : undefined}
              onCoverError={a.cover ? () => onCoverError(a.cover!) : undefined}
              onOpen={() => openAlbum(a)}
              onDelete={isStaff ? undefined : () => onDeleteAlbum(a)}
            />
          ))}
        </div>
      )}

      {!loading && photoView && (
        <>
          {assets.length === 0 &&
          uploadQueue.some(
            (u) =>
              u.albumId === activeAlbum?.id && (u.status === "pending" || u.status === "uploading"),
          ) ? (
            // Its own photos are on the way: not an "Empty album" (QA ISSUE-008).
            <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-white/10 bg-white/[0.02] py-20 text-center text-white/60">
              <Loader2 className="h-6 w-6 animate-spin opacity-70" />
              <div className="text-sm">Uploading. Photos appear here as they finish.</div>
            </div>
          ) : assets.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.02] py-20 text-center">
              <ImageIcon className="mb-3 h-8 w-8 text-white/30" />
              <div className="text-sm font-medium text-white/80">
                {activeAlbum ? "Empty album" : "No unsorted photos"}
              </div>
              <div className="mt-1 text-xs text-white/40">
                {activeAlbum
                  ? `Upload photos into "${activeAlbum.name}".`
                  : "Photos uploaded here without choosing a folder show up in this list."}
              </div>
              <button
                onClick={() => fileRef.current?.click()}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload photos
              </button>
            </div>
          ) : (
            <>
              <AssetGrid
                key={currentViewKey ?? "none"}
                assets={assets}
                urls={urls}
                onStar={onToggleStar}
                onDelete={isStaff ? undefined : onDeleteAsset}
                total={viewTotal}
                onLoadMore={hasMore ? loadMore : undefined}
              />
              <LoadMore
                hasMore={hasMore}
                loading={loadingMore}
                shown={assets.length}
                total={viewTotal}
                onClick={loadMore}
              />
            </>
          )}
        </>
      )}

      {modal && (
        <AlbumModal
          title={activeClient ? `New folder for ${activeClient.name}` : "New album"}
          onClose={() => setModal(false)}
          onCreate={async (payload) => {
            // On a client's page the folder belongs to that client's project.
            await _createAlbum({ data: { ...payload, project_id: activeClient?.id ?? null } });
            await refreshAlbums();
            setModal(false);
          }}
        />
      )}

      {cameraModal && activeAlbum && (
        <CameraConnectModal album={activeAlbum} onClose={() => setCameraModal(false)} />
      )}

      {shareModal && activeAlbum && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div
            ref={shareDialog.ref}
            {...shareDialog.dialogProps}
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#0d0d16] p-6 shadow-2xl focus:outline-none"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
                  <Share2 className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold text-white">Guest Face Scan Link</h3>
              </div>
              <button
                onClick={() => setShareModal(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-white/60 mb-4 leading-relaxed">
              Share this link with event guests. When guests open this link, they will see the event
              banner and take a quick selfie to unlock{" "}
              <strong className="text-white">only their photos</strong>.
            </p>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-4 flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl bg-gradient-to-br ${activeAlbum.cover_tint || "from-rose-300 via-fuchsia-300 to-violet-400"} flex-shrink-0 flex items-center justify-center text-black/80 font-bold text-sm shadow-sm`}
              >
                📸
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-white truncate">{activeAlbum.name}</div>
                <div className="text-[11px] text-white/40">
                  {assets.length} photos in this folder
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-white/40 font-mono">
                Public Guest URL (No Login Required)
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={`${typeof window !== "undefined" ? window.location.origin : ""}/events/gallery/${activeAlbum.id}`}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-xs text-white/90 font-mono select-all focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => {
                    const url = `${window.location.origin}/events/gallery/${activeAlbum.id}`;
                    navigator.clipboard.writeText(url);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-white/90 transition-all flex-shrink-0 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedLink ? "Copied!" : "Copy Link"}
                </button>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <a
                href={`/events/gallery/${activeAlbum.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                Open in New Tab
              </a>
              <button
                onClick={() => setShareModal(false)}
                className="rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

/** How many tiles to mount initially, and how many more each time the sentinel scrolls in. */
const GRID_PAGE = 30;

/**
 * A Gallery card: a cover photo (the tint while there's none, or it's still being signed), a
 * name, and what it holds.
 */
function CoverCard({
  index,
  title,
  meta,
  badge,
  tint,
  coverUrl,
  onCoverError,
  onOpen,
  onDelete,
}: {
  index: number;
  title: string;
  meta: string;
  badge?: string;
  tint: string;
  coverUrl?: string;
  onCoverError?: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 12) * 0.04 }}
      className="group relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl transition hover:border-white/20"
    >
      <button onClick={onOpen} className="block w-full text-left">
        <div className={`relative h-40 overflow-hidden rounded-2xl bg-gradient-to-br ${tint}`}>
          {coverUrl ? (
            <img
              src={coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onError={onCoverError}
              className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.35),transparent_60%)]">
              <ImageIcon className="h-7 w-7 text-black/25" />
            </div>
          )}
          {badge && (
            <span className="absolute left-2 top-2 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white backdrop-blur">
              {badge}
            </span>
          )}
        </div>
        <div className="mt-3 min-w-0">
          <div className="truncate text-sm font-medium" title={title}>
            {title}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-white/40">{meta}</div>
        </div>
      </button>
      {onDelete && (
        <button
          onClick={onDelete}
          aria-label={`Delete ${title}`}
          className="absolute right-3 top-3 rounded-lg border border-white/10 bg-black/40 p-1.5 text-white/60 opacity-0 backdrop-blur transition hover:border-rose-400/40 hover:text-rose-300 group-hover:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </motion.div>
  );
}

/** A folder's card: its name, photos and size (and starred count, when any). */
function AlbumCard({
  album,
  ...rest
}: {
  album: Album;
  index: number;
  coverUrl?: string;
  onCoverError?: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  return (
    <CoverCard
      {...rest}
      title={album.name}
      meta={[
        photoAndFileCount(album.count, album.files),
        fmtBytes(album.bytes),
        album.starred > 0 ? `${album.starred} starred` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      tint={album.cover_tint || TINTS[0]}
    />
  );
}

function LoadMore({
  hasMore,
  loading,
  shown,
  total,
  onClick,
}: {
  hasMore: boolean;
  loading: boolean;
  shown: number;
  total?: number;
  onClick: () => void;
}) {
  if (!hasMore) return null;
  return (
    <div className="mt-6 flex justify-center">
      <button
        onClick={onClick}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-4 py-2 text-xs text-white/70 hover:border-white/20 disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading…
          </>
        ) : (
          `Load more · ${shown.toLocaleString()}${total && total > shown ? ` of ${total.toLocaleString()}` : ""} shown`
        )}
      </button>
    </div>
  );
}

function AssetGrid({
  assets,
  urls,
  onStar,
  onDelete,
  total,
  onLoadMore,
}: {
  assets: Asset[];
  urls: Record<string, string>;
  onStar: (a: Asset) => void;
  /** Omitted for staff, who can't delete — the button is hidden when this is absent. */
  onDelete?: (id: string) => void;
  /** Every photo in the view, loaded or not, for the viewer's counter. */
  total?: number;
  /** Loads the next page; the viewer calls it when stepping past the last loaded photo. */
  onLoadMore?: () => Promise<void>;
}) {
  // Only mount a window of tiles at a time. A wedding album is hundreds of photos; rendering
  // them all at once mounts hundreds of <img> nodes whose in-viewport members all fetch and
  // decode together, which is what stalls the tab. `loading="lazy"` defers off-screen *loads*
  // but the nodes still exist; not mounting them at all is the stronger guard and keeps a
  // 2,000-photo album as light as a 30-photo one until the reader actually scrolls. The parent
  // remounts this component per album (via `key`), so the window resets on album change without
  // resetting on the content-preserving refreshes the post-upload drain loop triggers.
  const [visible, setVisible] = useState(GRID_PAGE);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  // Full-size viewer over this album's photos (QA 25 Dec, ISSUE-071).
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible((v) => Math.min(v + GRID_PAGE, assets.length));
        }
      },
      // Grow a screenful early so tiles are already loading by the time they scroll into view.
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [assets.length]);

  const shown = assets.slice(0, visible);

  return (
    <>
      {/* Justified rows: each photo in its own shape (no square crops). */}
      <JustifiedGrid
        items={shown}
        density="compact"
        renderTile={(a, tile, i) => (
          <motion.div
            key={a.id}
            {...tile}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            // Only stagger the first window; later pages appear on scroll and a per-index delay
            // there would leave tiles blank for seconds after they're already on screen.
            transition={{ delay: i < GRID_PAGE ? i * 0.015 : 0 }}
            className="group relative overflow-hidden rounded-md bg-white/[0.03]"
          >
            <button
              type="button"
              onClick={() => setViewerIndex(i)}
              aria-label={`Open ${a.original_name || "photo"}`}
              className="absolute inset-0 z-0 cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
            />
            {urls[a.id] && !failed[a.id] ? (
              <img
                src={urls[a.id]}
                alt={a.original_name ?? ""}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                loading="lazy"
                decoding="async"
                // A signed URL can expire or 404 between signing and load; without this the tile
                // shows a broken-image glyph instead of the neutral placeholder.
                onError={() => setFailed((f) => ({ ...f, [a.id]: true }))}
              />
            ) : !isPhotoFile(a.mime, a.original_name) ? (
              // A stray non-photo (e.g. notes.txt from before uploads were limited to images)
              // was a blank tile; name it so it can be found and deleted (ISSUE-071).
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-white/40">
                <FileText className="h-5 w-5" />
                <span className="text-[10px] font-semibold">
                  {fileExtLabel(a.original_name)} · not a photo
                </span>
              </div>
            ) : (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/20">
                <ImageIcon className="h-5 w-5" />
              </div>
            )}
            <button
              onClick={() => onStar(a)}
              className="absolute right-1.5 top-1.5 z-10 rounded-md bg-black/40 p-1 text-white/70 backdrop-blur hover:text-amber-300"
              title="Star"
              aria-label={a.starred ? "Unstar" : "Star"}
            >
              <Star className={`h-3.5 w-3.5 ${a.starred ? "fill-amber-300 text-amber-300" : ""}`} />
            </button>
            {onDelete && (
              <button
                onClick={() => onDelete(a.id)}
                className="absolute left-1.5 top-1.5 z-10 rounded-md bg-black/40 p-1 text-white/70 opacity-0 backdrop-blur transition hover:text-rose-300 focus:opacity-100 group-hover:opacity-100"
                title="Delete"
                aria-label={`Delete ${a.original_name || "photo"}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent p-1.5">
              <span className="truncate text-[9px] text-white/80">{a.original_name}</span>
              <span className="rounded bg-white/10 px-1 text-[9px] text-white/80">
                {fmtBytes(Number(a.bytes || 0))}
              </span>
            </div>
          </motion.div>
        )}
      />
      {visible < assets.length && (
        <div ref={sentinelRef} className="flex items-center justify-center py-8 text-white/30">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      )}
      {viewerIndex !== null && assets.length > 0 && (
        <PhotoViewer
          items={assets}
          index={Math.min(viewerIndex, assets.length - 1)}
          thumbUrls={urls}
          total={total}
          onLoadMore={onLoadMore}
          onIndex={setViewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </>
  );
}

function AlbumModal({
  title,
  onClose,
  onCreate,
}: {
  title: string;
  onClose: () => void;
  onCreate: (p: { name: string; cover_tint: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [tint, setTint] = useState(TINTS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Escape, focus in the name box, announced as a dialog: the run-3 dialog fix missed this one
  // (QA 26 Dec, ISSUE-078).
  const { ref: dialogRef, dialogProps } = useModalA11y(true, onClose, {
    labelledBy: "album-modal-title",
  });

  const submit = async () => {
    // Enter while a create is in flight would otherwise make a second folder with the same name.
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate({ name: name.trim(), cover_tint: tint });
    } catch (err) {
      // A failure used to be an unhandled rejection: the modal just stayed open. Said here, where
      // the eye is, and in a toast (2 Jan 2027).
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(`Couldn't create the album: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        {...dialogProps}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b12] p-6 focus:outline-none"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 id="album-modal-title" className="truncate text-lg font-semibold">
            {title}
          </h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-white/60 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3">
          <label className="block">
            <div className="mb-1 text-[11px] uppercase tracking-widest text-white/40">
              Album name
            </div>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
              placeholder="Aarav × Sneha · Haldi"
              className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
            />
          </label>
          <label className="block">
            <div className="mb-1 text-[11px] uppercase tracking-widest text-white/40">Cover</div>
            <div className="flex flex-wrap gap-2">
              {TINTS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTint(t)}
                  aria-label={`Cover colour ${TINTS.indexOf(t) + 1}`}
                  aria-pressed={tint === t}
                  className={`h-9 w-14 rounded-lg bg-gradient-to-br ${t} ${tint === t ? "ring-2 ring-white" : ""}`}
                />
              ))}
            </div>
          </label>
          {error && (
            <p role="alert" className="text-xs text-rose-300">
              Couldn't create the album: {error}
            </p>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xl border border-[var(--op-line-strong)] px-4 py-2 text-xs text-white/70"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving || !name.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Create album
          </button>
        </div>
      </div>
    </div>
  );
}

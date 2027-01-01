import { useParams, useSearch, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { isWeakClientPin } from "@/lib/client-pin";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Layout, useIsStaff } from "./shell";
import {
  ArrowLeft,
  Calendar,
  Users,
  Briefcase,
  Lock,
  Plus,
  Trash2,
  FolderPlus,
  Upload,
  Download,
  Star,
  Heart,
  ChevronDown,
  Loader2,
  X,
  Copy,
  FolderOpen,
  Image as ImageIcon,
  Check,
  FileText,
  CreditCard,
  Edit2,
  PlusCircle,
  ImagePlus,
  RotateCcw,
  ArrowUpDown,
} from "lucide-react";
import {
  getProjectDetails,
  allocateTeamMemberToProject,
  deallocateTeamMember,
  updateProject,
  setProjectPickMode,
} from "@/lib/projects.functions";
import { listTeamMembers } from "@/lib/team.functions";
import {
  createAlbum,
  deleteAlbum,
  listGalleryAssets,
  getAlbumPickCounts,
  signAssetUrl,
  signAssetUrls,
  deleteAsset,
} from "@/lib/gallery.functions";
import { picksOf, PICK_FILTER_LABEL, PICK_MODE_KEY, type PickFilter } from "@/lib/photo-picks";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUpload, GALLERY_UPLOADED_EVENT } from "@/components/ryzion-app/upload-context";
import { requestUploadUrl, finalizeUpload } from "@/lib/storage.functions";
import { prepareCoverImage } from "@/lib/cover-image";
import { getSubscriptionDetails } from "@/lib/settings.functions";
import { createEvent, deleteEvent } from "@/lib/calendar.functions";
// fflate instead of jszip: jszip pulls in the setimmediate polyfill, whose
// `new Function("" + cb)` forced 'unsafe-eval' into the site CSP. fflate is eval-free
// (and smaller/faster), so the zip download no longer depends on that CSP relaxation.
import { downloadZip } from "@/lib/zip-download";
import { toast } from "sonner";
import { formatDisplayDate, todayIso } from "@/lib/format-date";
import { useConfirm } from "@/components/ui/confirm";
import { LazyImage } from "@/components/ui/lazy-image";
import { JustifiedGrid } from "@/components/ui/justified-grid";
import { A11yDialog } from "@/components/ui/a11y-dialog";
import { PhotoViewer } from "./photo-viewer";
import { isPhotoFile, fileExtLabel } from "@/lib/storage/photo-kind";
import { FOLDER_SORTS, isFolderSort, sortFolders, type FolderSort } from "@/lib/storage/file-order";

/** localStorage key for the Photo Folders sort choice. */
const FOLDER_SORT_KEY = "ryzion.folderSort";

const TINTS = [
  "from-amber-300 via-orange-300 to-rose-400",
  "from-rose-300 via-fuchsia-300 to-violet-400",
  "from-sky-300 via-indigo-300 to-violet-400",
  "from-emerald-300 via-teal-300 to-cyan-400",
  "from-fuchsia-300 via-pink-300 to-rose-400",
  "from-teal-300 via-sky-300 to-blue-400",
];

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

/** Formats a link cover can be made from (the cover endpoint turns them into a JPEG). */
const isCoverable = (mime?: string | null) => /^image\/(jpeg|jpg|png|webp)$/i.test(mime ?? "");

/** Photos fetched per page in a folder. */
const ASSET_PAGE_SIZE = 100;

export function ProjectDetailsPage() {
  const { projectId } = useParams({ from: "/app/projects/$projectId" });
  const { tab: initialTab } = useSearch({ from: "/app/projects/$projectId" });
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const [activeTab, setActiveTab] = useState<
    "overview" | "schedule" | "quote" | "deliverables" | "payments" | "photos" | "team" | "calendar"
  >(initialTab ?? "overview");

  // Server functions
  const detailsFn = useServerFn(getProjectDetails);
  const teamListFn = useServerFn(listTeamMembers);
  const allocateFn = useServerFn(allocateTeamMemberToProject);
  const deallocateFn = useServerFn(deallocateTeamMember);
  const updateProjectFn = useServerFn(updateProject);
  const setPickModeFn = useServerFn(setProjectPickMode);
  const subscriptionFn = useServerFn(getSubscriptionDetails);
  // Quoting is a Studio-tier feature. Creator and Free see an upgrade panel in its place
  // rather than a document field they are not entitled to use.
  const [plan, setPlan] = useState<string>("FREE");
  const canUseQuotes = ["STUDIO", "GROWTH", "ENTERPRISE"].includes(plan.toUpperCase());
  useEffect(() => {
    void subscriptionFn()
      .then((s: { plan?: string }) => setPlan(s?.plan || "FREE"))
      .catch(() => setPlan("FREE"));
  }, [subscriptionFn]);

  const createAlbumFn = useServerFn(createAlbum);
  const deleteAlbumFn = useServerFn(deleteAlbum);
  const listAssetsFn = useServerFn(listGalleryAssets);
  const pickCountsFn = useServerFn(getAlbumPickCounts);
  const signUrlFn = useServerFn(signAssetUrl);
  const signUrlsFn = useServerFn(signAssetUrls);
  const createEventFn = useServerFn(createEvent);
  const deleteEventFn = useServerFn(deleteEvent);
  const deleteAssetFn = useServerFn(deleteAsset);

  // Queries
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["project-details", projectId],
    queryFn: () => detailsFn({ data: { projectId } }),
  });

  const { data: allTeam = [] } = useQuery({
    queryKey: ["team-members"],
    queryFn: () => teamListFn(),
  });

  // State for Photos Tab
  const [activeAlbum, setActiveAlbum] = useState<any | null>(null);
  const [assets, setAssets] = useState<any[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // The folder is loaded a page at a time. It used to load the first 100 photos and stop, so a
  // 144-photo folder showed 100 in the studio while the client portal showed all 144.
  const [hasMoreAssets, setHasMoreAssets] = useState(false);
  const [loadingMoreAssets, setLoadingMoreAssets] = useState(false);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const loadingMoreRef = useRef(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [newAlbumModal, setNewAlbumModal] = useState(false);
  // How the Photo Folders list is ordered. Remembered on this device for every project; read after
  // mount so the server render and the first client render agree.
  const [folderSort, setFolderSort] = useState<FolderSort>("name-asc");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(FOLDER_SORT_KEY);
      if (isFolderSort(saved)) setFolderSort(saved);
    } catch {
      // Storage blocked (private mode): keep the default.
    }
  }, []);
  const chooseFolderSort = (mode: FolderSort) => {
    setFolderSort(mode);
    try {
      window.localStorage.setItem(FOLDER_SORT_KEY, mode);
    } catch {
      // Storage blocked: the choice still applies until the page is left.
    }
  };
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [albumName, setAlbumName] = useState("");
  const [albumError, setAlbumError] = useState<string | null>(null);
  const [selectedTint, setSelectedTint] = useState(TINTS[0]);
  const [zipping, setZipping] = useState(false);
  // How many photos of the open folder the bride, the groom and both of them picked, for the
  // download menu. Null while loading or when the counts can't be read.
  const [pickCountsHere, setPickCountsHere] = useState<{
    selected: number;
    bride: number;
    groom: number;
    both: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Uploads run app-wide (upload-context) so progress survives navigating away from this page.
  const { startUpload, uploading, queue: uploadQueue } = useUpload();
  // A folder refresh triggered by finished uploads is in flight: the grid says "adding" rather
  // than "No images" in the second between the "uploaded" toast and the tiles (QA ISSUE-008).
  const [addingPhotos, setAddingPhotos] = useState(false);

  // State for sharing/PIN
  const [copied, setCopied] = useState(false);
  // Link-preview cover (the photo WhatsApp shows for the portal link). coverBust re-fetches the
  // preview image after a change; coverMissing means the project has no usable photo yet.
  const [coverBust, setCoverBust] = useState(0);
  const [coverMissing, setCoverMissing] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const reqUploadUrlFn = useServerFn(requestUploadUrl);
  const finalizeUploadFn = useServerFn(finalizeUpload);
  const [pin, setPin] = useState("");
  const [editingPin, setEditingPin] = useState(false);

  // Form states for stubs
  const [notesData, setNotesData] = useState<any>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [schedName, setSchedName] = useState("");
  const [schedDate, setSchedDate] = useState("");
  const [schedStartTime, setSchedStartTime] = useState("");
  const [schedEndTime, setSchedEndTime] = useState("");
  const [schedDetails, setSchedDetails] = useState("");

  const [showDelivModal, setShowDelivModal] = useState(false);
  const [delivText, setDelivText] = useState("");

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [payLabel, setPayLabel] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDueDate, setPayDueDate] = useState("");
  // "Mark Received" asks how and when the money came in instead of assuming UPI on the due date.
  const [receiveIdx, setReceiveIdx] = useState<number | null>(null);
  const [receiveMode, setReceiveMode] = useState("UPI");
  const [receiveDate, setReceiveDate] = useState("");

  // Initialize data
  useEffect(() => {
    if (data?.project) {
      const parsed = parseProjectNotes(data.project.notes);
      if (parsed) {
        setNotesData(parsed);
        // Show the real server-generated PIN. Empty (legacy projects predating the backfill)
        // renders as "not set" rather than suggesting a guessable "0000".
        setPin(parsed.client_pin || "");
      } else {
        // Defaults
        const defaultNotes = {
          legacyText: data.project.notes || "",
          client_pin: "",
          schedule: [],
          quote_url: "",
          deliverables: [],
          // No plan means no GST, as Finance reads it. Assuming 18% here made a project signed
          // with GST off show ₹82,600 against a ₹70,000 quote (QA 25 Dec, ISSUE-051).
          payments: {
            total_amount: data.project.budget_inr || 0,
            tax_pct: 0,
            gst_type: "none",
            splits: [],
          },
        };
        setNotesData(defaultNotes);
        setPin("");
      }
    }
  }, [data]);

  const saveNotesData = async (updated: any) => {
    setNotesData(updated);
    try {
      await updateProjectFn({
        data: {
          id: data!.project.id,
          notes: JSON.stringify(updated),
        },
      });
      toast.success("Changes saved!");
      refetch();
    } catch (err: any) {
      toast.error("Failed to save: " + err.message);
    }
  };

  // Bride and groom picks for this project's client gallery (photo-picks.ts). Off by default: the
  // couple select with one star. On: each photo has a Bride and a Groom button.
  const picksOn = notesData?.[PICK_MODE_KEY] === true;
  const [savingPickMode, setSavingPickMode] = useState(false);
  const togglePickMode = async () => {
    if (savingPickMode || !data?.project) return;
    const enabled = !picksOn;
    const before = notesData;
    const next = { ...notesData };
    if (enabled) next[PICK_MODE_KEY] = true;
    else delete next[PICK_MODE_KEY];
    setNotesData(next);
    setSavingPickMode(true);
    try {
      const res = await setPickModeFn({ data: { projectId: data.project.id, enabled } });
      toast.success(enabled ? "Bride & groom picks are on" : "Bride & groom picks are off", {
        description: enabled
          ? res.carried > 0
            ? `${res.carried} photo${res.carried === 1 ? "" : "s"} the couple already starred now count as picked by both.`
            : "Each photo in the client gallery now has a Bride and a Groom button."
          : "The client gallery is back to one star per photo. Their picks are kept as stars.",
      });
      refetch();
      if (activeAlbumIdRef.current) {
        void refreshAssetsQuiet(activeAlbumIdRef.current);
        loadPickCounts(activeAlbumIdRef.current);
      }
    } catch (err) {
      setNotesData(before);
      toast.error(
        "Couldn't change bride & groom picks: " +
          (err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setSavingPickMode(false);
    }
  };

  const handleSavePin = async () => {
    // The portal is unauthenticated and RLS-bypassing — the PIN is its only lock. Reject
    // guessable PINs here with a clear message; the server also rejects them (harden mode),
    // so this is UX, not the security boundary.
    if (isWeakClientPin(pin)) {
      toast.error("Choose a stronger PIN — at least 4 digits, not 0000 or 1234.");
      return;
    }
    try {
      const updated = {
        ...notesData,
        client_pin: pin,
      };
      await saveNotesData(updated);
      setEditingPin(false);
    } catch (err: any) {
      toast.error("Failed to save PIN: " + err.message);
    }
  };

  // Keeps the latest opened folder id available inside async callbacks, so a background task that
  // finishes after the user has navigated away doesn't overwrite the new folder's state.
  const activeAlbumIdRef = useRef<string | null>(null);

  // Only the fields the thumbnail helpers read off a gallery asset row.
  type GalleryAssetRow = {
    id: string;
    thumb_status?: string | null;
    original_name?: string | null;
    starred?: boolean | null;
    bride_pick?: boolean | null;
    groom_pick?: boolean | null;
  };

  // Sign a downscaled thumb URL for every asset in one batched request (vs. one round-trip per
  // photo). Runs on folder open and again after a background thumbnail pass, so the grid swaps
  // CDN-downscaled originals for real thumbnails once they exist.
  const signThumbUrls = async (albumId: string, list: GalleryAssetRow[]) => {
    if (list.length === 0) return;
    const { urls: signed } = await signUrlsFn({
      data: {
        items: list.map((a) => ({ id: a.id, variant: "thumb" as const })),
        ttl: 900,
        // CDN-downscale the originals we fall back to while a thumb derivative isn't ready; 400
        // must stay on the media proxy's ALLOWED_WIDTHS allowlist or the CDN serves the original.
        width: 400,
      },
    });
    // Merge: later pages add their tiles' URLs to the ones already on screen.
    if (activeAlbumIdRef.current === albumId) setUrls((prev) => ({ ...prev, ...(signed ?? {}) }));
  };

  /** `count` photos of a folder from `offset`, newest first, in requests of at most 200. */
  const fetchAssetRange = async (
    albumId: string,
    offset: number,
    count: number,
    starredOnly = false,
    pick?: Exclude<PickFilter, "all">,
  ) => {
    const rows: GalleryAssetRow[] = [];
    while (rows.length < count) {
      const limit = Math.min(200, count - rows.length);
      const page = await listAssetsFn({
        data: { albumId, limit, offset: offset + rows.length, starredOnly, pick },
      });
      rows.push(...page);
      if (page.length < limit) break;
    }
    return rows;
  };

  const loadMoreAssets = async () => {
    const albumId = activeAlbumIdRef.current;
    if (!albumId || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMoreAssets(true);
    try {
      const page = await fetchAssetRange(albumId, assetsRef.current.length, ASSET_PAGE_SIZE);
      if (activeAlbumIdRef.current !== albumId) return;
      setAssets((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...page.filter((a) => !seen.has(a.id))];
      });
      setHasMoreAssets(page.length === ASSET_PAGE_SIZE);
      await signThumbUrls(albumId, page);
    } catch (err) {
      toast.error("Couldn't load more photos: " + (err instanceof Error ? err.message : err));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMoreAssets(false);
    }
  };

  // NOTE: thumbnails are NOT generated from the browser on folder open. Draining the derivative
  // queue renders images with Sharp and takes ~110s per batch, which exceeds Cloudflare's 100s
  // limit (→ 524) and, under load, starved the sign-URLs call so galleries went blank on prod.
  // The grid instead shows CDN-downscaled originals immediately (via width=400) and real thumbnails
  // are produced by the per-upload trigger and the scheduled cron. LazyImage falls back to the
  // original if a thumb 404s, so nothing stays blank.

  // Load assets when the active album changes — i.e. on folder open.
  const loadPickCounts = (albumId: string) => {
    pickCountsFn({ data: { albumId } })
      .then((c) => {
        if (activeAlbumIdRef.current === albumId) setPickCountsHere(c);
      })
      .catch(() => {
        /* the menu just shows no counts */
      });
  };

  const loadAssets = async (albumId: string | null) => {
    activeAlbumIdRef.current = albumId;
    setPickCountsHere(null);
    if (albumId) loadPickCounts(albumId);
    if (!albumId) {
      setAssets([]);
      setUrls({});
      setViewerIndex(null);
      return;
    }
    setAssetsLoading(true);
    // Clear the previous folder's tiles so switching folders shows the skeleton grid for the new
    // one instead of briefly flashing the old folder's photos.
    setAssets([]);
    setUrls({});
    setViewerIndex(null);
    setHasMoreAssets(false);
    try {
      const list = await fetchAssetRange(albumId, 0, ASSET_PAGE_SIZE);
      if (activeAlbumIdRef.current !== albumId) return; // user switched folders mid-load
      setAssets(list);
      setHasMoreAssets(list.length === ASSET_PAGE_SIZE);
      await signThumbUrls(albumId, list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to load images: " + msg);
    } finally {
      if (activeAlbumIdRef.current === albumId) setAssetsLoading(false);
    }
  };

  // Re-list and re-sign WITHOUT clearing the grid first — used while an upload is in progress so
  // new photos appear in place (Google-Drive style) instead of the grid flashing to empty on each
  // incremental refresh.
  const refreshAssetsQuiet = async (albumId: string) => {
    try {
      // As many as are already on screen (at least a page), so a refresh never drops pages the
      // user has scrolled through.
      const want = Math.max(assetsRef.current.length, ASSET_PAGE_SIZE);
      const list = await fetchAssetRange(albumId, 0, want);
      if (activeAlbumIdRef.current !== albumId) return;
      setAssets(list);
      setHasMoreAssets(list.length === want);
      await signThumbUrls(albumId, list);
    } catch {
      // Keep showing whatever is already on screen.
    }
  };

  // Load the next page as the user nears the end of the grid (the button below is the fallback).
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || !hasMoreAssets) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMoreAssets();
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // loadMoreAssets reads refs, so re-observing on these is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMoreAssets, assets.length]);

  useEffect(() => {
    if (activeAlbum) {
      loadAssets(activeAlbum.id);
    }
  }, [activeAlbum]);

  // Refresh the open album's grid as its uploads land. Uploads run in the app-wide context (which
  // fires this event every few files), so photos appear progressively; the page may also have been
  // navigated away and back since the upload began.
  useEffect(() => {
    const onUploaded = (e: Event) => {
      const albumId = (e as CustomEvent<{ albumId: string }>).detail?.albumId;
      if (albumId && activeAlbumIdRef.current === albumId) {
        setAddingPhotos(true);
        void refreshAssetsQuiet(albumId).finally(() => setAddingPhotos(false));
        refetch();
      }
    };
    window.addEventListener(GALLERY_UPLOADED_EVENT, onUploaded);
    return () => window.removeEventListener(GALLERY_UPLOADED_EVENT, onUploaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading || !data || !notesData) {
    return (
      <Layout activePath="/app/projects" breadcrumb={["Studio", "Projects", "Details"]}>
        <div className="flex h-[60vh] items-center justify-center text-white/50">
          <Loader2 className="mr-2 h-6 w-6 animate-spin" /> Loading project details…
        </div>
      </Layout>
    );
  }

  const { project, albums = [], team = [] } = data;
  const sortedAlbums = sortFolders(albums, folderSort);

  const handleCopyLink = () => {
    const link = `${window.location.origin}/client/${project.id}`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    toast.success("Client portal link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  /** The cover the studio chose for the portal link card, if any (else it's picked automatically). */
  const portalCover: { asset_id: string; source: "photo" | "upload" } | null = notesData
    ?.portal_cover?.asset_id
    ? notesData.portal_cover
    : null;

  /** Save the link cover (null = back to automatic). An old uploaded cover is removed with it. */
  const savePortalCover = async (next: { asset_id: string; source: "photo" | "upload" } | null) => {
    const previous = portalCover;
    const updated = { ...notesData };
    if (next) updated.portal_cover = { ...next, at: new Date().toISOString() };
    else delete updated.portal_cover;
    await saveNotesData(updated);
    setCoverMissing(false);
    setCoverBust(Date.now());
    if (previous?.source === "upload" && previous.asset_id !== next?.asset_id) {
      // Best effort: an uploaded cover exists only for this card. If it can't be removed it just
      // stays in storage, unused.
      void deleteAssetFn({ data: { id: previous.asset_id } }).catch(() => undefined);
    }
  };

  const setCoverFromPhoto = async (asset: { id: string; mime?: string | null }) => {
    if (!isCoverable(asset.mime)) {
      toast.error("This file can't be a link cover. Pick a JPEG or PNG, or upload a cover.");
      return;
    }
    await savePortalCover({ asset_id: asset.id, source: "photo" });
    toast.success("Link cover set. New shares of the portal link show this photo.");
  };

  const uploadPortalCover = async (file: File) => {
    setCoverBusy(true);
    try {
      const { blob, width, height } = await prepareCoverImage(file);
      const base = file.name.replace(/\.[^.]+$/, "") || "cover";
      const reserved = (await reqUploadUrlFn({
        data: {
          module: "portal-cover",
          entity: "project",
          entityId: project.id,
          filename: `${base}-cover.jpg`,
          contentType: "image/jpeg",
          size: blob.size,
        },
      })) as { assetId?: string; uploadUrl?: string; method?: string };
      if (!reserved?.assetId || !reserved.uploadUrl) {
        throw new Error("Storage didn't accept the upload. Check your storage plan in Settings.");
      }
      const put = await fetch(reserved.uploadUrl, {
        method: reserved.method || "PUT",
        headers: { "content-type": "image/jpeg" },
        body: blob,
      });
      if (!put.ok) throw new Error("The upload didn't go through. Please try again.");
      await finalizeUploadFn({ data: { assetId: reserved.assetId, width, height } });
      await savePortalCover({ asset_id: reserved.assetId, source: "upload" });
      toast.success("Cover uploaded. New shares of the portal link show it.");
    } catch (err: any) {
      toast.error(err?.message || "Couldn't upload the cover.");
    } finally {
      setCoverBusy(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumName.trim()) return;
    // The modal stays open until the insert resolves, so without this a second or third
    // click fires another createAlbum and you get duplicate folders with the same name.
    if (creatingAlbum) return;
    setCreatingAlbum(true);
    setAlbumError(null);
    try {
      await createAlbumFn({
        data: {
          name: albumName.trim(),
          cover_tint: selectedTint,
          project_id: project.id,
        },
      });
      toast.success("Folder created!");
      setAlbumName("");
      setNewAlbumModal(false);
      refetch();
    } catch (err) {
      // Said inside the modal as well as in a toast. The modal stays open on a failure, and the
      // toast alone sat in the far corner for four seconds while the eye was on the form, so a
      // failed Create Folder looked like nothing happened (2 Jan 2027).
      const msg = err instanceof Error ? err.message : String(err);
      setAlbumError(msg);
      toast.error(`Couldn't create the folder: ${msg}`);
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleDeleteAlbum = async (album: any) => {
    if (
      !(await confirm({
        title: `Delete folder "${album.name}"?`,
        description:
          "This permanently deletes the folder and every photo inside it, and frees their storage. This can't be undone.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    try {
      const res = await deleteAlbumFn({ data: { id: album.id } });
      toast.success(
        res?.deletedAssets
          ? `Folder deleted — ${res.deletedAssets} photo${res.deletedAssets === 1 ? "" : "s"} removed.`
          : "Folder deleted!",
      );
      if (activeAlbum?.id === album.id) {
        setActiveAlbum(null);
      }
      refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg);
    }
  };

  const handleUpload = (files: FileList | null) => {
    if (!files || !files.length || !activeAlbum) return;
    // Hand off to the app-wide upload context: it runs the upload loop and shows progress even if
    // the user navigates away. We don't await it — this page stays responsive. The grid refreshes
    // when the GALLERY_UPLOADED_EVENT fires (listener defined above with the other effects).
    void startUpload(Array.from(files), { albumId: activeAlbum.id });
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (
      !(await confirm({
        title: "Delete this photo?",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    try {
      await deleteAssetFn({ data: { id: assetId } });
      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      // The deleted photo was the link cover: go back to the automatic pick.
      if (portalCover?.asset_id === assetId) await savePortalCover(null);
      refetch();
      toast.success("Photo deleted");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // `pick` narrows the ZIP to the bride's, the groom's, or both of their picks (photo-picks.ts);
  // without it, every photo the client selected.
  const handleDownloadSelected = async (pick?: Exclude<PickFilter, "all">) => {
    const toastId = "zip-download";
    setZipping(true);
    // Every selected photo in the folder — not only the pages loaded on screen, which used to
    // leave out selections past the first 100 photos.
    let starred: GalleryAssetRow[];
    try {
      starred = pick
        ? await fetchAssetRange(activeAlbum.id, 0, 10_000, false, pick)
        : await fetchAssetRange(activeAlbum.id, 0, 10_000, true);
    } catch (err) {
      setZipping(false);
      toast.error(
        "Couldn't read the selected photos: " + (err instanceof Error ? err.message : err),
      );
      return;
    }
    if (starred.length === 0) {
      setZipping(false);
      toast.error(
        pick === "both"
          ? "No photos that both of them picked yet."
          : pick
            ? `No photos picked by the ${pick} yet.`
            : "No selected/starred images to download.",
      );
      return;
    }
    const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`;
    try {
      const result = await downloadZip(
        `${project.name}-${activeAlbum.name}-${pick ? PICK_ZIP_NAME[pick] : "selected-photos"}.zip`,
        starred.map((a) => ({
          name: a.original_name || `${a.id}.jpg`,
          // Always the ORIGINAL, signed only when its turn comes so a long download can't outlive
          // the link. Never the grid's `urls`: those are 480px thumbnails, and the ZIP is the
          // studio's deliverable.
          getUrl: async () =>
            (await signUrlFn({ data: { id: a.id, ttl: 900, variant: "original" } }))?.url,
        })),
        ({ done, total, bytes }) =>
          toast.loading(`Downloading ${Math.min(done + 1, total)} of ${total} · ${mb(bytes)}`, {
            id: toastId,
            description: "Keep this tab open until the ZIP is saved.",
          }),
      );
      if (result.status === "cancelled") {
        toast.dismiss(toastId);
      } else if (result.status === "empty") {
        toast.error("None of the selected photos could be downloaded.", {
          id: toastId,
          description: "They may still be uploading or were removed. Try again in a moment.",
        });
      } else {
        const missing = result.skipped.length;
        toast.success(`ZIP saved — ${result.saved} photo${result.saved === 1 ? "" : "s"}.`, {
          id: toastId,
          description: missing
            ? `${missing} couldn't be downloaded and ${missing === 1 ? "was" : "were"} left out: ${result.skipped.slice(0, 3).join(", ")}${missing > 3 ? "…" : ""}`
            : undefined,
        });
      }
    } catch (err: any) {
      toast.error("Couldn't create the ZIP: " + (err?.message || "unknown error"), { id: toastId });
    } finally {
      setZipping(false);
    }
  };

  const handleAllocate = async (memberId: string) => {
    try {
      await allocateFn({ data: { projectId: project.id, memberId } });
      toast.success("Team member allocated");
      refetch();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDeallocate = async (memberId: string) => {
    try {
      await deallocateFn({ data: { projectId: project.id, memberId } });
      toast.success("Team member deallocated");
      refetch();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const isAllocated = (memberId: string) => team.some((t: any) => t.id === memberId);

  // Add / Edit elements helper
  const addScheduleEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim()) return;
    // "HH:MM" strings compare correctly as text (QA 24 Dec, ISSUE-005).
    if (schedStartTime && schedEndTime && schedEndTime <= schedStartTime) {
      toast.error("The end time has to be after the start time.");
      return;
    }

    let timeFormatted = "";
    if (schedDate) {
      const d = new Date(schedDate);
      const dateStr = !isNaN(d.getTime())
        ? d.toLocaleDateString("en-IN", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : schedDate;

      if (schedStartTime && schedEndTime) {
        timeFormatted = `${dateStr} · ${schedStartTime} - ${schedEndTime}`;
      } else if (schedStartTime) {
        timeFormatted = `${dateStr} · ${schedStartTime}`;
      } else {
        timeFormatted = dateStr;
      }
    } else if (schedStartTime) {
      timeFormatted = schedEndTime ? `${schedStartTime} - ${schedEndTime}` : schedStartTime;
    }

    // Write-through to the calendar: a dated schedule entry also becomes a calendar_events row
    // linked to this project, so it shows up on /app/calendar. (The schedule tab used to write
    // only to the project's notes JSON, which the calendar never reads — the "schedule events
    // don't appear in the calendar" report.) We keep the returned event id on the entry so the
    // delete below can remove its calendar twin. Undated entries have no day to place and are
    // skipped; a calendar failure (plan event limit, staff role) never blocks the schedule save.
    let calendarEventId: string | null = null;
    if (schedDate) {
      const startsAt = schedStartTime
        ? new Date(`${schedDate}T${schedStartTime}`)
        : new Date(`${schedDate}T00:00`);
      if (!isNaN(startsAt.getTime())) {
        try {
          const row = await createEventFn({
            data: {
              title: schedName.trim(),
              event_type: "other",
              starts_at: startsAt.toISOString(),
              all_day: !schedStartTime,
              description: schedDetails || null,
              project_id: project.id,
            },
          });
          calendarEventId = row.id;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          toast.error("Added to schedule, but couldn't sync to calendar: " + msg);
        }
      }
    }

    const updated = {
      ...notesData,
      schedule: [
        ...notesData.schedule,
        {
          name: schedName.trim(),
          time: timeFormatted || "TBD",
          date: schedDate || null,
          start_time: schedStartTime || null,
          end_time: schedEndTime || null,
          details: schedDetails,
          calendar_event_id: calendarEventId,
        },
      ],
    };
    saveNotesData(updated);
    setSchedName("");
    setSchedDate("");
    setSchedStartTime("");
    setSchedEndTime("");
    setSchedDetails("");
    setShowScheduleModal(false);
  };

  const addDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = {
      ...notesData,
      deliverables: [...notesData.deliverables, delivText],
    };
    saveNotesData(updated);
    setDelivText("");
    setShowDelivModal(false);
  };

  const addPaymentSplit = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(payAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("Enter an amount above ₹0.");
      return;
    }
    // Splits can't add up to more than the contract value, or Balance Due goes negative and the
    // invoice says "Fully paid" (QA 24 Dec, ISSUE-013). With no contract value yet, any split is fine.
    const { totalWithTax } = calcTaxAmounts();
    const alreadySplit = (notesData.payments?.splits || []).reduce(
      (acc: number, s: any) => acc + Number(s.amount || 0),
      0,
    );
    if (totalWithTax > 0 && alreadySplit + amountNum > totalWithTax + 0.5) {
      const left = Math.max(0, totalWithTax - alreadySplit);
      toast.error(
        `That's more than the project total. ₹${left.toLocaleString("en-IN")} is left to split of ₹${totalWithTax.toLocaleString("en-IN")}.`,
      );
      return;
    }
    const updated = {
      ...notesData,
      payments: {
        ...notesData.payments,
        splits: [
          ...notesData.payments.splits,
          {
            label: payLabel,
            amount: amountNum,
            due_date: payDueDate,
            mode: "—",
            status: "Pending",
          },
        ],
      },
    };
    saveNotesData(updated);
    setPayLabel("");
    setPayAmount("");
    setPayDueDate("");
    setShowPaymentModal(false);
  };

  const togglePaymentStatus = (index: number, received?: { mode: string; date: string }) => {
    const updatedSplits = notesData.payments.splits.map((s: any, idx: number) => {
      if (idx === index) {
        if (s.status === "Received") {
          const { received_at: _dropped, ...rest } = s;
          return { ...rest, status: "Pending", mode: "—" };
        }
        return {
          ...s,
          status: "Received",
          mode: received?.mode || "UPI",
          received_at: received?.date || todayIso(),
        };
      }
      return s;
    });
    saveNotesData({
      ...notesData,
      payments: {
        ...notesData.payments,
        splits: updatedSplits,
      },
    });
  };

  // Calculations for Payments
  const calcTaxAmounts = () => {
    const rawTotal = Number(notesData.payments?.total_amount || 0);
    const taxPct = Number(notesData.payments?.tax_pct ?? notesData.gst_rate ?? 0);
    const gstType =
      notesData.payments?.gst_type || notesData.gst_type || (taxPct > 0 ? "exclusive" : "none");

    if (gstType === "none" || taxPct <= 0) {
      return {
        baseAmount: rawTotal,
        taxAmount: 0,
        totalWithTax: rawTotal,
        gstType: "none",
        taxPct: 0,
      };
    }

    if (gstType === "inclusive") {
      const base = rawTotal / (1 + taxPct / 100);
      const tax = rawTotal - base;
      return {
        baseAmount: Math.round(base * 100) / 100,
        taxAmount: Math.round(tax * 100) / 100,
        totalWithTax: rawTotal,
        gstType: "inclusive",
        taxPct,
      };
    }

    // Exclusive
    const tax = rawTotal * (taxPct / 100);
    return {
      baseAmount: rawTotal,
      taxAmount: Math.round(tax * 100) / 100,
      totalWithTax: Math.round((rawTotal + tax) * 100) / 100,
      gstType: "exclusive",
      taxPct,
    };
  };

  const calcBalance = () => {
    const { totalWithTax } = calcTaxAmounts();
    const received = (notesData.payments?.splits || [])
      .filter((s: any) => s.status === "Received")
      .reduce((acc: number, s: any) => acc + Number(s.amount || 0), 0);
    return totalWithTax - received;
  };

  return (
    <Layout activePath="/app/projects" breadcrumb={["Studio", "Projects", project.name]}>
      {/* Header */}
      <div className="mb-8">
        <Link
          to="/app/projects"
          className="mb-4 inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Projects
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${project.accent} text-black/70`}
            >
              <Briefcase className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">{project.name}</h1>
              <p className="mt-1 text-xs text-white/50">
                Type: {project.type} · Event Date:{" "}
                {project.event_date ? formatDisplayDate(project.event_date) : "TBD"}
              </p>
            </div>
          </div>
          <span className="self-start rounded-full border border-[var(--op-line-strong)] bg-white/5 px-3 py-1 text-xs text-white/80 sm:self-center">
            Status: {project.status}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex overflow-x-auto border-b border-white/10 scrollbar-none">
        {(
          [
            "overview",
            "schedule",
            "quote",
            "deliverables",
            "payments",
            "team",
            "photos",
            "calendar",
          ] as const
        ).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors border-b-2 capitalize ${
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
        {activeTab === "overview" && (
          <div className="grid gap-6 md:grid-cols-3">
            <div className="md:col-span-2 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
              <h3 className="text-lg font-medium text-white/80">Project Overview</h3>
              <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <span className="block text-xs text-white/40">Budget (INR)</span>
                  <span className="font-semibold text-lg">
                    ₹{Number(project.budget_inr).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-white/40">Progress</span>
                  <span className="font-semibold text-lg">{project.progress}%</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="block text-xs text-white/40">Notes</span>
                  <p className="mt-1 text-white/60">
                    {notesData.legacyText || "No notes available for this project."}
                  </p>
                </div>
              </div>
            </div>

            {/* Sharing Panel */}
            <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
              <h3 className="flex items-center gap-1.5 text-base font-medium text-white/80">
                <Lock className="h-4 w-4" /> Share with Client
              </h3>
              <p className="mt-2 text-xs text-white/40">
                Give your client access to view their photos and select their favorites.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={`${window.location.origin}/client/${project.id}`}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/60"
                />
                <button
                  onClick={handleCopyLink}
                  className="rounded-xl border border-white/10 bg-white/5 p-2 hover:bg-white/10"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
              <div className="mt-4">
                <span className="text-xs text-white/40">Portal Access PIN</span>
                <div className="mt-1.5 flex items-center gap-2">
                  {editingPin ? (
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pin}
                      // 6 digits now (server-generated); slice(0,4) truncated the new PINs.
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="w-24 rounded-xl border border-white/10 bg-white/5 px-2 py-1 text-center text-sm font-semibold"
                    />
                  ) : (
                    <span className="font-mono text-sm tracking-wider bg-white/5 px-2 py-1 rounded-lg">
                      {pin || "Not set"}
                    </span>
                  )}
                  <button
                    onClick={() => {
                      if (editingPin) {
                        handleSavePin();
                      } else {
                        setEditingPin(true);
                      }
                    }}
                    className="text-xs text-amber-400 hover:underline"
                  >
                    {editingPin ? "Save" : "Edit PIN"}
                  </button>
                </div>
              </div>

              {/* Bride & groom picks: off, the couple select with one star; on, each photo in the
                  client gallery has a Bride and a Groom button (photo-picks.ts). */}
              <button
                type="button"
                role="switch"
                aria-checked={picksOn}
                aria-busy={savingPickMode || undefined}
                onClick={() => void togglePickMode()}
                className="mt-5 flex w-full items-center justify-between gap-3 rounded-2xl border border-white/5 bg-white/[0.02] p-3 text-left transition hover:border-white/20"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-white/80">
                    <Heart className="h-3.5 w-3.5 text-rose-400" /> Bride & groom picks
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-white/40">
                    {picksOn
                      ? "Each photo has a Bride and a Groom button."
                      : "Let the bride and groom pick photos separately."}
                  </div>
                </div>
                <span
                  aria-hidden
                  className={`relative h-5 w-9 shrink-0 rounded-full transition ${picksOn ? "bg-emerald-400" : "bg-white/10"} ${savingPickMode ? "opacity-60" : ""}`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${picksOn ? "left-4" : "left-0.5"}`}
                  />
                </span>
              </button>

              {/* Link cover: the photo WhatsApp/iMessage show when the portal link is shared. */}
              <div className="mt-5 border-t border-white/5 pt-4">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-xs text-white/40">Link cover</span>
                  <span className="whitespace-nowrap text-[10px] uppercase tracking-wider text-white/30">
                    {portalCover ? "Chosen by you" : "Picked automatically"}
                  </span>
                </div>
                <div className="relative mt-2 aspect-[1.91/1] overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                  {coverMissing ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center text-[11px] text-white/40">
                      <ImageIcon className="h-5 w-5 opacity-60" />
                      No cover yet. Upload one, or add photos to a folder.
                    </div>
                  ) : (
                    <img
                      key={`${portalCover?.asset_id ?? "auto"}-${coverBust}`}
                      src={`/api/public/client-cover/${project.id}?v=${portalCover?.asset_id?.slice(0, 8) ?? "auto"}&t=${coverBust}`}
                      alt="Link preview cover"
                      className="h-full w-full object-cover"
                      onError={() => setCoverMissing(true)}
                    />
                  )}
                  {coverBusy && (
                    <div className="absolute inset-0 grid place-items-center bg-black/50">
                      <Loader2 className="h-5 w-5 animate-spin text-white/80" />
                    </div>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-white/35">
                  Shows on WhatsApp when you send the portal link.
                </p>
                {!isStaff && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*,.heic,.heif"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadPortalCover(f);
                      }}
                    />
                    <button
                      onClick={() => coverInputRef.current?.click()}
                      disabled={coverBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-white/80 hover:bg-white/10 disabled:opacity-50"
                    >
                      <ImagePlus className="h-3.5 w-3.5" /> Upload cover
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab("photos");
                        toast.info("Hover a photo and click “Use as cover”.");
                      }}
                      disabled={coverBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-white/80 hover:bg-white/10 disabled:opacity-50"
                    >
                      <ImageIcon className="h-3.5 w-3.5" /> Pick from photos
                    </button>
                    {portalCover && (
                      <button
                        onClick={() => void savePortalCover(null)}
                        disabled={coverBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] text-white/50 hover:text-white/80 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Automatic
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "schedule" && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold text-white/80">Event Schedule</h3>
              <button
                onClick={() => setShowScheduleModal(true)}
                className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
              >
                <PlusCircle className="h-4 w-4" /> Add Event
              </button>
            </div>
            <div className="space-y-4">
              {notesData.schedule.length === 0 && (
                <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">
                  No events yet. Add the haldi, muhurtham or reception so your team and the couple
                  see the plan.
                </p>
              )}
              {notesData.schedule.map((event: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/5 bg-white/[0.01] p-5 flex flex-col justify-between sm:flex-row gap-4"
                >
                  <div>
                    <h4 className="font-bold text-white/90">{event.name}</h4>
                    <p className="text-xs text-white/40 mt-1 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-amber-400" /> {event.time}
                    </p>
                    <p className="text-sm text-white/60 mt-3">{event.details}</p>
                  </div>
                  <button
                    onClick={async () => {
                      // Remove the calendar twin created on add, if any. Wrapped so a calendar
                      // failure (e.g. staff role can't delete events) never blocks removing the
                      // schedule entry itself.
                      if (event.calendar_event_id) {
                        try {
                          await deleteEventFn({ data: { id: event.calendar_event_id } });
                        } catch {
                          /* calendar twin already gone or not permitted — ignore */
                        }
                      }
                      const updated = notesData.schedule.filter((_: any, i: number) => i !== idx);
                      saveNotesData({ ...notesData, schedule: updated });
                    }}
                    className="text-white/30 hover:text-rose-400 self-start sm:self-center"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "quote" && !canUseQuotes && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-8 backdrop-blur-xl text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-violet-400/20 bg-violet-500/10 text-violet-300">
              <Lock className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-semibold text-white/90">Quotes are a Studio feature</h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-white/50 leading-relaxed">
              Attach quote documents to a project and share them with clients from the portal.
              Available on Studio and above — you are currently on {plan.toUpperCase()}.
            </p>
            <Link
              to="/app/settings"
              className="mt-5 inline-block rounded-xl bg-violet-500 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-violet-400"
            >
              Upgrade to Studio
            </Link>
          </div>
        )}

        {activeTab === "quote" && canUseQuotes && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
            <h3 className="text-lg font-semibold text-white/80 mb-4">Quote Document</h3>
            <div className="space-y-6">
              {notesData.quote_url ? (
                <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4">
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-5 w-5 text-emerald-400" />
                    <div>
                      <span className="text-sm font-medium text-emerald-400">
                        Quote document uploaded
                      </span>
                      <a
                        href={notesData.quote_url}
                        target="_blank"
                        rel="noreferrer"
                        className="block text-xs text-white/55 hover:underline mt-0.5"
                      >
                        View Quote Document
                      </a>
                    </div>
                  </div>
                  <button
                    onClick={() => saveNotesData({ ...notesData, quote_url: "" })}
                    className="text-white/30 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="text-sm text-white/40">No quote document uploaded yet.</div>
              )}

              <div>
                <label className="block text-xs text-white/50 mb-2">Quote File Link / URL</label>
                <div className="flex gap-2 max-w-xl">
                  <input
                    type="text"
                    value={notesData.quote_url}
                    onChange={(e) => setNotesData({ ...notesData, quote_url: e.target.value })}
                    placeholder="Enter document URL directly..."
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
                  />
                  <button
                    onClick={() => saveNotesData(notesData)}
                    className="shrink-0 whitespace-nowrap rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-neutral-200"
                  >
                    Save Link
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "deliverables" && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold text-white/80">Deliverables</h3>
              <button
                onClick={() => setShowDelivModal(true)}
                className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
              >
                <PlusCircle className="h-4 w-4" /> Add Deliverable
              </button>
            </div>
            <div className="divide-y divide-white/5">
              {notesData.deliverables.length === 0 && (
                <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">
                  No deliverables yet. List what the couple gets: albums, edited photos, films.
                </p>
              )}
              {notesData.deliverables.map((item: string, idx: number) => (
                <div key={idx} className="flex justify-between items-center py-3">
                  <span className="text-sm text-white/70 flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    {item}
                  </span>
                  <button
                    onClick={() => {
                      const updated = notesData.deliverables.filter(
                        (_: any, i: number) => i !== idx,
                      );
                      saveNotesData({ ...notesData, deliverables: updated });
                    }}
                    className="text-white/30 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "payments" && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
            <div className="flex flex-wrap gap-6 items-center justify-between mb-8">
              <div>
                <h3 className="text-lg font-semibold text-white/80">Payment Overview</h3>
                <p className="text-xs text-white/40 mt-1">
                  {(() => {
                    const { gstType, taxPct } = calcTaxAmounts();
                    return gstType === "none"
                      ? "No GST"
                      : `Tax rate: ${taxPct}% (${gstType === "inclusive" ? "GST Inclusive" : "GST Exclusive"})`;
                  })()}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/app/finance/invoices/${projectId}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white transition"
                >
                  <FileText className="h-4 w-4 text-indigo-300" /> View Invoice & PDF
                </a>
                <button
                  onClick={() => setShowPaymentModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200"
                >
                  <PlusCircle className="h-4 w-4" /> Record Payment
                </button>
              </div>
            </div>

            {(() => {
              const { baseAmount, taxAmount, totalWithTax, gstType, taxPct } = calcTaxAmounts();
              return (
                <div className="grid gap-4 grid-cols-2 md:grid-cols-4 mb-8">
                  <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                    <span className="block text-xs text-white/40">Base Amount</span>
                    <span className="font-bold text-lg">
                      ₹{Number(baseAmount).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                    <span className="block text-xs text-white/40">
                      GST ({taxPct}%{" "}
                      {gstType === "inclusive"
                        ? "Incl."
                        : gstType === "exclusive"
                          ? "Excl."
                          : "None"}
                      )
                    </span>
                    <span className="font-bold text-lg text-indigo-300">
                      ₹{Number(taxAmount).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                    <span className="block text-xs text-white/40">Total Project Value</span>
                    <span className="font-bold text-lg text-emerald-400">
                      ₹{Number(totalWithTax).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                    <span className="block text-xs text-white/40">
                      {calcBalance() < 0 ? "Overpaid by" : "Balance Due"}
                    </span>
                    <span
                      className={`font-bold text-lg ${calcBalance() < 0 ? "text-rose-400" : "text-amber-400"}`}
                    >
                      ₹{Math.abs(Number(calcBalance())).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* A quote signed before milestone percentages were checked can have splits that
                don't add up to the total (20/50/40% → ₹77,000 of ₹70,000). Say so, so the studio
                fixes a split rather than billing the difference (QA 25 Dec, ISSUE-053). */}
            {(() => {
              const { totalWithTax } = calcTaxAmounts();
              const splitSum = (notesData.payments?.splits || []).reduce(
                (acc: number, s: { amount?: number | string }) => acc + Number(s.amount || 0),
                0,
              );
              const gap = Math.round(splitSum - totalWithTax);
              if (totalWithTax <= 0 || splitSum <= 0 || Math.abs(gap) < 1) return null;
              return (
                <div
                  role="status"
                  className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-xs text-amber-100/90"
                >
                  The splits add up to ₹{splitSum.toLocaleString("en-IN")}, ₹
                  {Math.abs(gap).toLocaleString("en-IN")} {gap > 0 ? "more" : "less"} than the ₹
                  {totalWithTax.toLocaleString("en-IN")} total. Delete the wrong split and add it
                  again with the right amount, so the client is asked for the right total.
                </div>
              );
            })()}

            <div className="overflow-hidden rounded-2xl border border-white/5">
              <table className="w-full text-sm text-left">
                <thead className="bg-white/5 text-xs text-white/40 uppercase">
                  <tr>
                    <th className="px-5 py-3">Split Label</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Due Date</th>
                    <th className="px-5 py-3">Mode</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {/* An empty plan said nothing at all (QA 25 Dec, ISSUE-065). */}
                  {(notesData.payments?.splits ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-xs text-white/40">
                        No payment splits yet. Use Record Payment to add the advance and the
                        instalments, and mark each one received as it comes in.
                      </td>
                    </tr>
                  )}
                  {(notesData.payments?.splits ?? []).map((split: any, idx: number) => (
                    <tr key={idx} className="hover:bg-white/[0.02] transition">
                      <td className="px-5 py-3 font-medium text-white/80">{split.label}</td>
                      <td className="px-5 py-3">
                        ₹{Number(split.amount || 0).toLocaleString("en-IN")}
                      </td>
                      <td className="px-5 py-3 text-white/40">
                        {split.due_date || split.status === "Received" ? (
                          formatDisplayDate(split.due_date) || "—"
                        ) : (
                          // No date yet (final delivery from a proposal): set it here rather
                          // than leave a "—" the client also sees (QA 26 Dec, ISSUE-087).
                          <input
                            type="date"
                            aria-label={`Due date for ${split.label}`}
                            title="Set a due date"
                            onChange={(e) => {
                              const day = e.target.value;
                              if (!day) return;
                              const updated = notesData.payments.splits.map((s: any, i: number) =>
                                i === idx ? { ...s, due_date: day } : s,
                              );
                              saveNotesData({
                                ...notesData,
                                payments: { ...notesData.payments, splits: updated },
                              });
                            }}
                            className="rounded-lg border border-dashed border-white/15 bg-transparent px-2 py-1 text-xs text-white/50 [color-scheme:dark] focus:border-white/30 focus:outline-none"
                          />
                        )}
                        {split.status === "Received" && split.received_at && (
                          <span className="block text-[10px] text-emerald-400/70">
                            Received {formatDisplayDate(split.received_at)}
                          </span>
                        )}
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
                      <td className="px-5 py-3 flex gap-3">
                        <button
                          onClick={() => {
                            if (split.status === "Received") {
                              togglePaymentStatus(idx);
                            } else {
                              setReceiveMode("UPI");
                              setReceiveDate(todayIso());
                              setReceiveIdx(idx);
                            }
                          }}
                          className="text-xs text-amber-400 hover:underline"
                        >
                          Mark {split.status === "Received" ? "Pending" : "Received"}
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Delete "${split.label}"?`,
                              description: `This removes the ₹${Number(split.amount || 0).toLocaleString("en-IN")} split from the payment plan and the client's portal.`,
                              confirmLabel: "Delete split",
                              destructive: true,
                            });
                            if (!ok) return;
                            const updated = notesData.payments.splits.filter(
                              (_: any, i: number) => i !== idx,
                            );
                            saveNotesData({
                              ...notesData,
                              payments: { ...notesData.payments, splits: updated },
                            });
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "photos" && (
          <div>
            {!activeAlbum ? (
              <div>
                <div className="mb-4 flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-sm font-medium text-white/60">Photo Folders</h3>
                  <div className="flex items-center gap-2">
                    {albums.length > 1 && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            aria-label="Sort folders"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
                          >
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-70" />
                            <span className="hidden sm:inline">
                              {FOLDER_SORTS.find((o) => o.value === folderSort)?.label}
                            </span>
                            <span className="sm:hidden">Sort</span>
                            <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="min-w-[12rem] border-white/10 bg-neutral-900 text-white"
                        >
                          {FOLDER_SORTS.map((o) => (
                            <DropdownMenuItem
                              key={o.value}
                              onSelect={() => chooseFolderSort(o.value)}
                              className="flex items-center gap-2 text-xs focus:bg-white/10 focus:text-white"
                            >
                              <span className="flex-1">{o.label}</span>
                              {o.value === folderSort && (
                                <Check className="h-3.5 w-3.5 text-white/70" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <button
                      onClick={() => {
                        setAlbumError(null);
                        setNewAlbumModal(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs text-black"
                    >
                      <FolderPlus className="h-3.5 w-3.5" /> New Folder
                    </button>
                  </div>
                </div>

                {albums.length === 0 ? (
                  <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                    <FolderOpen className="h-10 w-10 mb-2 opacity-50" />
                    <p className="text-sm">No photo folders created yet.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {sortedAlbums.map((album: any) => (
                      <div
                        key={album.id}
                        onClick={() => setActiveAlbum(album)}
                        className="group relative cursor-pointer overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-5 hover:border-white/20 hover:bg-white/[0.04]"
                      >
                        {/* pointer-events-none is essential: this decorative glow is absolutely
                            positioned over the top-right corner where the delete button sits, and
                            being positioned it paints above the button — without this it swallowed
                            the click, so pressing delete just opened the folder instead. */}
                        <div
                          className={`pointer-events-none absolute -top-16 -right-16 h-36 w-36 rounded-full bg-gradient-to-br ${album.cover_tint} opacity-15 blur-2xl group-hover:opacity-25`}
                        />
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="font-semibold text-white/80 group-hover:text-white">
                              {album.name}
                            </h4>
                            <p className="mt-1 text-xs text-white/40">
                              Created: {new Date(album.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          {!isStaff && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAlbum(album);
                              }}
                              className="opacity-0 group-hover:opacity-100 text-white/40 hover:text-rose-400 p-1"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                {/* Inside an album */}
                <div className="mb-4 flex flex-wrap gap-4 items-center justify-between">
                  <button
                    onClick={() => setActiveAlbum(null)}
                    className="inline-flex items-center gap-1 text-xs text-white/50 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Folders
                  </button>
                  <div className="flex items-center gap-2">
                    {picksOn ? (
                      <>
                        {/* The client's selections as a ZIP: all of them, or just the bride's, the
                        groom's, or the photos both of them picked (e.g. one album per side). */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              disabled={zipping}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-50"
                            >
                              {zipping ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              Download Selected (ZIP)
                              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="min-w-[13rem] border-white/10 bg-neutral-900 text-white"
                          >
                            {(["all", "bride", "groom", "both"] as const).map((f) => {
                              const n =
                                pickCountsHere &&
                                (f === "all" ? pickCountsHere.selected : pickCountsHere[f]);
                              return (
                                <DropdownMenuItem
                                  key={f}
                                  onSelect={() =>
                                    void handleDownloadSelected(f === "all" ? undefined : f)
                                  }
                                  className="flex items-center gap-2 text-xs focus:bg-white/10 focus:text-white"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-2 w-2 rounded-full ${PICK_MENU_DOT[f]}`}
                                  />
                                  <span className="flex-1">
                                    {f === "all" ? "All selected" : PICK_FILTER_LABEL[f]}
                                  </span>
                                  {typeof n === "number" && (
                                    <span className="tabular-nums text-white/50">{n}</span>
                                  )}
                                </DropdownMenuItem>
                              );
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>
                    ) : (
                      <button
                        onClick={() => void handleDownloadSelected()}
                        disabled={zipping}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-50"
                      >
                        {zipping ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download Selected (ZIP)
                      </button>
                    )}
                    <input
                      type="file"
                      ref={fileRef}
                      multiple
                      accept="image/*"
                      onChange={(e) => handleUpload(e.target.files)}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading > 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs text-black disabled:opacity-50"
                    >
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Upload Photos
                    </button>
                  </div>
                </div>

                <div className="mb-2 flex items-center justify-between text-xs text-white/50">
                  <span>Folder: {activeAlbum.name}</span>
                  {uploading > 0 && <span>Uploading {uploading} files...</span>}
                </div>

                {assetsLoading && assets.length === 0 ? (
                  <div className="flex h-[30vh] items-center justify-center text-white/50">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : assets.length === 0 &&
                  (addingPhotos ||
                    uploadQueue.some(
                      (u) =>
                        u.albumId === activeAlbum.id &&
                        (u.status === "pending" || u.status === "uploading"),
                    )) ? (
                  <div className="flex h-[30vh] flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/50">
                    <Loader2 className="h-6 w-6 animate-spin opacity-70" />
                    <p className="text-sm">Uploading. Photos appear here as they finish.</p>
                  </div>
                ) : assets.length === 0 ? (
                  <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                    <ImageIcon className="h-10 w-10 mb-2 opacity-50" />
                    <p className="text-sm">No images in this folder yet.</p>
                  </div>
                ) : (
                  // Justified rows: each photo in its own shape (no square crops).
                  <JustifiedGrid
                    items={assets}
                    density="compact"
                    renderTile={(asset: any, tile, i) => (
                      // Click a tile to see it full size (QA 25 Dec, ISSUE-071).
                      <div
                        key={asset.id}
                        {...tile}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open ${asset.original_name || "photo"}`}
                        onClick={() => setViewerIndex(i)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setViewerIndex(i);
                          }
                        }}
                        className="group relative cursor-zoom-in overflow-hidden rounded-md bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                      >
                        {urls[asset.id] ? (
                          <LazyImage src={urls[asset.id]} alt={asset.original_name} />
                        ) : !isPhotoFile(asset.mime, asset.original_name) ? (
                          // Not a photo (a stray notes.txt from before uploads were limited to
                          // images): say so, rather than "Processing" for ever (ISSUE-071).
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/[0.03] p-2 text-center text-white/40">
                            <FileText className="h-5 w-5" />
                            <span className="text-[10px] font-semibold">
                              {fileExtLabel(asset.original_name)} · not a photo
                            </span>
                            <span className="max-w-full truncate text-[10px] text-white/30">
                              {asset.original_name}
                            </span>
                          </div>
                        ) : (
                          // No thumbnail yet (big file or camera RAW still being processed). We
                          // deliberately do NOT load the original here — a 100 MB RAW in an <img>
                          // freezes the tab. Show a quiet "Processing" tile until the generator
                          // produces a real thumbnail, then a gallery refresh swaps it in.
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/[0.03] text-white/30">
                            <Loader2 className="h-5 w-5 animate-spin" />
                            <span className="text-[10px] font-medium tracking-wide uppercase">
                              Processing
                            </span>
                          </div>
                        )}

                        {/* The selection belongs to the CLIENT — the bride and the groom each pick
                            their photos in the client portal (photo-picks.ts). The studio VIEWS
                            who picked what to know what to deliver, but cannot change it:
                            deselecting a client's chosen photo is not the studio's call. So the
                            tag here is a read-only indicator; only delete remains an action. A
                            star with no pick is one set from the Gallery, shown as before. */}
                        <PickTag asset={asset} picksOn={picksOn} />
                        {portalCover?.asset_id === asset.id && (
                          <div className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur">
                            Link cover
                          </div>
                        )}
                        {!isStaff && (
                          <div className="pointer-events-none absolute inset-0 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 flex items-start justify-end gap-2 p-3">
                            {portalCover?.asset_id !== asset.id && isCoverable(asset.mime) && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void setCoverFromPhoto(asset);
                                }}
                                title="Show this photo when the portal link is shared"
                                className="pointer-events-auto rounded-lg bg-neutral-900/80 px-2 py-1.5 text-[11px] font-medium text-white hover:bg-neutral-800"
                              >
                                Use as cover
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAsset(asset.id);
                              }}
                              aria-label={`Delete ${asset.original_name || "photo"}`}
                              className="pointer-events-auto rounded-lg bg-neutral-900/80 p-2 text-rose-400 hover:bg-neutral-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  />
                )}

                {viewerIndex !== null && (
                  <PhotoViewer
                    items={assets}
                    index={Math.min(viewerIndex, assets.length - 1)}
                    thumbUrls={urls}
                    onLoadMore={hasMoreAssets ? loadMoreAssets : undefined}
                    onIndex={setViewerIndex}
                    onClose={() => setViewerIndex(null)}
                    showPicks={picksOn}
                  />
                )}

                {hasMoreAssets && assets.length > 0 && (
                  <div ref={loadMoreSentinelRef} className="mt-6 flex justify-center">
                    <button
                      onClick={() => void loadMoreAssets()}
                      disabled={loadingMoreAssets}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-white hover:bg-white/10 disabled:opacity-60"
                    >
                      {loadingMoreAssets && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {loadingMoreAssets
                        ? "Loading more photos…"
                        : `Showing ${assets.length} — load more photos`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "team" && (
          <div>
            <h3 className="mb-4 text-sm font-medium text-white/60">Allocated Team Members</h3>
            <div className="grid gap-6 md:grid-cols-3">
              <div className="md:col-span-2 space-y-3">
                {team.length === 0 ? (
                  <p className="text-sm text-white/40">
                    No team members allocated to this project.
                  </p>
                ) : (
                  team.map((member: any) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-4"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${member.tint} text-xs text-black/75 font-semibold`}
                        >
                          {member.full_name.charAt(0)}
                        </span>
                        <div>
                          <div className="text-sm font-medium">{member.full_name}</div>
                          <div className="text-xs text-white/40">{member.role}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => handleDeallocate(member.id)}
                        className="text-xs text-rose-400 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Allocate Panel */}
              <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6">
                <h4 className="text-sm font-semibold text-white/80">Available Team</h4>
                <div className="mt-4 space-y-2">
                  {allTeam
                    .filter((m: any) => !isAllocated(m.id))
                    .map((member: any) => (
                      <div
                        key={member.id}
                        className="flex items-center justify-between rounded-xl bg-white/5 p-3"
                      >
                        <span className="text-xs font-medium">{member.full_name}</span>
                        <button
                          onClick={() => handleAllocate(member.id)}
                          className="text-xs text-amber-400 hover:underline"
                        >
                          Allocate
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "calendar" && (
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
            <h3 className="text-lg font-semibold text-white/80 mb-2">Block Google Calendar</h3>
            <p className="text-xs text-white/40 mb-6">
              Opens Google Calendar with event dates pre-filled. Save from there to block your
              dates.
            </p>

            <div className="space-y-6">
              <button
                onClick={() => {
                  let start = "";
                  let end = "";
                  if (project.event_date) {
                    const d = new Date(project.event_date);
                    const yr = d.getFullYear();
                    const mo = String(d.getMonth() + 1).padStart(2, "0");
                    const da = String(d.getDate()).padStart(2, "0");
                    start = `${yr}${mo}${da}`;

                    const dNext = new Date(d);
                    dNext.setDate(dNext.getDate() + 1);
                    const yrN = dNext.getFullYear();
                    const moN = String(dNext.getMonth() + 1).padStart(2, "0");
                    const daN = String(dNext.getDate()).padStart(2, "0");
                    end = `${yrN}${moN}${daN}`;
                  } else {
                    const now = new Date();
                    const yr = now.getFullYear();
                    const mo = String(now.getMonth() + 1).padStart(2, "0");
                    const da = String(now.getDate()).padStart(2, "0");
                    start = `${yr}${mo}${da}`;
                    end = `${yr}${mo}${da}`;
                  }

                  const textTitle = `${project.name} — ${project.type || "Event"}`;
                  const desc = (notesData.schedule || [])
                    .map(
                      (event: any) =>
                        `${event.time.replace(/Wed, |Thu, |Fri, |Sat, |Sun, |Mon, |Tue, /, "")} ${event.name}\n${event.details}`,
                    )
                    .join("\n\n");

                  const gcalUrl = `https://calendar.google.com/calendar/u/0/r/eventedit?text=${encodeURIComponent(textTitle)}&dates=${start}/${end}&details=${encodeURIComponent(desc)}&pli=1`;
                  window.open(gcalUrl, "_blank");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2.5 text-xs font-semibold text-white transition"
              >
                <Calendar className="h-4 w-4" /> Open in Google Calendar
              </button>

              <div className="flex items-center gap-2 mt-4">
                <input
                  type="checkbox"
                  id="calendar-blocked"
                  checked={!!notesData.calendar_blocked}
                  onChange={(e) => {
                    const updated = {
                      ...notesData,
                      calendar_blocked: e.target.checked,
                    };
                    saveNotesData(updated);
                  }}
                  className="rounded border-white/10 bg-white/5 text-blue-600 focus:ring-blue-500 h-4 w-4"
                />
                <label
                  htmlFor="calendar-blocked"
                  className="text-xs text-white/60 cursor-pointer select-none"
                >
                  Mark as calendar blocked
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* New Folder Modal */}
      {newAlbumModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <A11yDialog
            onClose={() => setNewAlbumModal(false)}
            label="New folder"
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl outline-none"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-semibold">New Folder</h3>
              <button
                onClick={() => setNewAlbumModal(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAlbum} className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 mb-1.5">Folder Name</label>
                <input
                  type="text"
                  required
                  value={albumName}
                  onChange={(e) => {
                    setAlbumName(e.target.value);
                    setAlbumError(null);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
                  placeholder="e.g. Pre-Wedding Shoot"
                />
              </div>
              <div>
                <label className="block text-xs text-white/50 mb-2">Folder Tint</label>
                <div className="flex gap-2">
                  {TINTS.map((tint) => (
                    <button
                      key={tint}
                      type="button"
                      onClick={() => setSelectedTint(tint)}
                      className={`h-7 w-7 rounded-lg bg-gradient-to-br ${tint} border ${
                        selectedTint === tint ? "border-white" : "border-transparent"
                      }`}
                    />
                  ))}
                </div>
              </div>
              {albumError && (
                <p role="alert" className="text-xs text-rose-300">
                  Couldn't create the folder: {albumError}
                </p>
              )}
              <button
                type="submit"
                disabled={creatingAlbum || !albumName.trim()}
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatingAlbum ? "Creating…" : "Create Folder"}
              </button>
            </form>
          </A11yDialog>
        </div>
      )}

      {/* Upload progress lives in the app-wide UploadProvider (upload-context) so it stays visible
          across navigation — no per-page popup here anymore. */}

      {/* Modals for Schedule, Deliverables, Payments */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <A11yDialog
            onClose={() => setShowScheduleModal(false)}
            label="Add event to schedule"
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl outline-none"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-semibold text-white">Add Event to Schedule</h3>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addScheduleEntry} className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 mb-1">Event / Ceremony Name</label>
                <input
                  type="text"
                  required
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                  placeholder="e.g. Sangeet / Muhurtham / Reception"
                />
              </div>

              <div>
                <label className="block text-xs text-white/50 mb-1">Event Date</label>
                <input
                  type="date"
                  required
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-white/50 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={schedStartTime}
                    onChange={(e) => setSchedStartTime(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/50 mb-1">End Time (Optional)</label>
                  <input
                    type="time"
                    value={schedEndTime}
                    onChange={(e) => setSchedEndTime(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-white/50 mb-1">
                  Details / Staff Allocations <span className="text-white/30">(optional)</span>
                </label>
                <textarea
                  value={schedDetails}
                  onChange={(e) => setSchedDetails(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white h-24 outline-none focus:border-white/30"
                  placeholder="e.g. Drone: 1, Traditional: 1, LED Screen: 6x10 ft"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200"
              >
                Save Event
              </button>
            </form>
          </A11yDialog>
        </div>
      )}

      {showDelivModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <A11yDialog
            onClose={() => setShowDelivModal(false)}
            label="Add deliverable"
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl outline-none"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-semibold">Add Deliverable</h3>
              <button
                onClick={() => setShowDelivModal(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addDeliverable} className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 mb-1">Deliverable Details</label>
                <input
                  type="text"
                  required
                  value={delivText}
                  onChange={(e) => setDelivText(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
                  placeholder="e.g. Candid Photos - 150 items - Edited"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200"
              >
                Add
              </button>
            </form>
          </A11yDialog>
        </div>
      )}

      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <A11yDialog
            onClose={() => setShowPaymentModal(false)}
            label="Record payment split"
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl outline-none"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-semibold text-white">Record Payment Split</h3>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addPaymentSplit} className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 mb-1">Split Label</label>
                <input
                  type="text"
                  required
                  value={payLabel}
                  onChange={(e) => setPayLabel(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                  placeholder="e.g. Advance / 2nd Milestone / Final Balance"
                />
              </div>
              <div>
                <label className="block text-xs text-white/50 mb-1">Amount (INR)</label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                  placeholder="e.g. 10000"
                />
              </div>
              <div>
                <label className="block text-xs text-white/50 mb-1">Due Date</label>
                <input
                  type="date"
                  required
                  value={payDueDate}
                  onChange={(e) => setPayDueDate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200"
              >
                Record Split
              </button>
            </form>
          </A11yDialog>
        </div>
      )}
      {receiveIdx !== null && notesData.payments.splits[receiveIdx] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <A11yDialog
            onClose={() => setReceiveIdx(null)}
            label="Mark payment received"
            className="w-full max-w-sm rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl outline-none"
          >
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-base font-semibold text-white">Mark payment received</h3>
              <button
                aria-label="Close"
                onClick={() => setReceiveIdx(null)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-xs text-white/50">
              {notesData.payments.splits[receiveIdx].label} · ₹
              {Number(notesData.payments.splits[receiveIdx].amount || 0).toLocaleString("en-IN")}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                togglePaymentStatus(receiveIdx, { mode: receiveMode, date: receiveDate });
                setReceiveIdx(null);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs text-white/50 mb-1">Paid by</label>
                <select
                  value={receiveMode}
                  onChange={(e) => setReceiveMode(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                >
                  {["UPI", "Bank transfer", "Cash", "Cheque", "Card"].map((m) => (
                    <option key={m} value={m} className="bg-neutral-900">
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-white/50 mb-1">Received on</label>
                <input
                  type="date"
                  required
                  max={todayIso()}
                  value={receiveDate}
                  onChange={(e) => setReceiveDate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200"
              >
                Mark received
              </button>
            </form>
          </A11yDialog>
        </div>
      )}
    </Layout>
  );
}

/** ZIP names for each pick filter. */
const PICK_ZIP_NAME: Record<Exclude<PickFilter, "all">, string> = {
  bride: "bride-picks",
  groom: "groom-picks",
  both: "both-chose",
};

/** Menu dots, the same colours as the client gallery: rose bride, sky groom, amber both. */
const PICK_MENU_DOT: Record<PickFilter, string> = {
  all: "bg-white/60",
  bride: "bg-rose-400",
  groom: "bg-sky-400",
  both: "bg-amber-400",
};

/**
 * The client's selection as a read-only tag on the studio's tile: Both, Bride or Groom when the
 * project has bride & groom picks on, otherwise the star.
 */
function PickTag({
  picksOn,
  asset,
}: {
  /** The project's bride & groom picks switch; off, the client's selection is one star. */
  picksOn: boolean;
  asset: { starred?: boolean | null; bride_pick?: boolean | null; groom_pick?: boolean | null };
}) {
  const p = picksOf(asset);
  if (!picksOn || (!p.bride && !p.groom)) {
    if (!asset.starred) return null;
    return (
      <div
        title="Selected"
        className="absolute top-2 left-2 rounded-md bg-black/40 p-1.5 text-amber-400 shadow-md backdrop-blur"
      >
        <Star className="h-3.5 w-3.5 fill-amber-400" />
      </div>
    );
  }
  const [label, title, colour] = p.both
    ? ["Both", "Picked by the bride and the groom", "bg-amber-400 text-black"]
    : p.bride
      ? ["Bride", "Picked by the bride", "bg-rose-500 text-white"]
      : ["Groom", "Picked by the groom", "bg-sky-500 text-white"];
  return (
    <div
      title={title}
      className={`absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-md ${colour}`}
    >
      <Heart className="h-3 w-3 fill-current" />
      {label}
    </div>
  );
}

import { useParams, Link } from "@tanstack/react-router";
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
  RefreshCw,
} from "lucide-react";
import {
  getProjectDetails,
  allocateTeamMemberToProject,
  deallocateTeamMember,
  updateProject,
} from "@/lib/projects.functions";
import { listTeamMembers } from "@/lib/team.functions";
import {
  createAlbum,
  deleteAlbum,
  listGalleryAssets,
  signAssetUrl,
  signAssetUrls,
  deleteAsset,
} from "@/lib/gallery.functions";
import { requestUploadUrl, finalizeUpload, processDerivativesNow } from "@/lib/storage.functions";
import { getSubscriptionDetails } from "@/lib/settings.functions";
import { createEvent, deleteEvent } from "@/lib/calendar.functions";
// fflate instead of jszip: jszip pulls in the setimmediate polyfill, whose
// `new Function("" + cb)` forced 'unsafe-eval' into the site CSP. fflate is eval-free
// (and smaller/faster), so the zip download no longer depends on that CSP relaxation.
import { zip as zipAsync } from "fflate";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { LazyImage } from "@/components/ui/lazy-image";

const TINTS = [
  "from-amber-300 via-orange-300 to-rose-400",
  "from-rose-300 via-fuchsia-300 to-violet-400",
  "from-sky-300 via-indigo-300 to-violet-400",
  "from-emerald-300 via-teal-300 to-cyan-400",
  "from-fuchsia-300 via-pink-300 to-rose-400",
  "from-teal-300 via-sky-300 to-blue-400",
];

type UploadState = "pending" | "uploading" | "done" | "failed";
type UploadItem = { name: string; status: UploadState; error?: string };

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

export function ProjectDetailsPage() {
  const { projectId } = useParams({ from: "/app/projects/$projectId" });
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const [activeTab, setActiveTab] = useState<
    "overview" | "schedule" | "quote" | "deliverables" | "payments" | "photos" | "team" | "calendar"
  >("overview");

  // Server functions
  const detailsFn = useServerFn(getProjectDetails);
  const teamListFn = useServerFn(listTeamMembers);
  const allocateFn = useServerFn(allocateTeamMemberToProject);
  const deallocateFn = useServerFn(deallocateTeamMember);
  const updateProjectFn = useServerFn(updateProject);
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
  const signUrlFn = useServerFn(signAssetUrl);
  const signUrlsFn = useServerFn(signAssetUrls);
  const createEventFn = useServerFn(createEvent);
  const deleteEventFn = useServerFn(deleteEvent);
  const deleteAssetFn = useServerFn(deleteAsset);
  const reqUploadUrlFn = useServerFn(requestUploadUrl);
  const finalizeUploadFn = useServerFn(finalizeUpload);
  const processDerivativesFn = useServerFn(processDerivativesNow);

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
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [newAlbumModal, setNewAlbumModal] = useState(false);
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [albumName, setAlbumName] = useState("");
  const [selectedTint, setSelectedTint] = useState(TINTS[0]);
  const [uploading, setUploading] = useState(0);
  const [uploadQueue, setUploadQueue] = useState<UploadItem[]>([]);
  const [zipping, setZipping] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // State for sharing/PIN
  const [copied, setCopied] = useState(false);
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
          payments: {
            total_amount: data.project.budget_inr || 0,
            tax_pct: 18,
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

  // Load assets when active album changes
  const loadAssets = async (albumId: string | null) => {
    if (!albumId) {
      setAssets([]);
      setUrls({});
      return;
    }
    setAssetsLoading(true);
    // Clear the previous folder's tiles so switching folders shows the skeleton grid for the new
    // one instead of briefly flashing the old folder's photos.
    setAssets([]);
    setUrls({});
    try {
      const list = await listAssetsFn({ data: { albumId, limit: 100 } });
      setAssets(list);
      // One batched request for every thumb instead of one server-fn round-trip per photo.
      // The old per-asset loop meant up to 100 HTTP calls (each re-running auth + its own DB
      // query) that the grid awaited together, so it stayed blank until the slowest returned —
      // that was the "Photos tab takes too long to load" report. signAssetUrls signs the whole
      // page from a single `.in(...)` query. Still asks for the thumb variant, which falls back
      // to the original automatically while a derivative is still queued.
      if (list.length > 0) {
        const { urls: signed } = await signUrlsFn({
          data: {
            items: list.map((a: any) => ({ id: a.id, variant: "thumb" as const })),
            ttl: 900,
            // Downscale grid tiles at the CDN too, so even assets whose thumb derivative isn't
            // ready yet don't stream full-size originals into the grid. 400 must stay on the
            // media proxy's ALLOWED_WIDTHS allowlist or the CDN ignores it and serves the original.
            width: 400,
          },
        });
        setUrls(signed ?? {});
      } else {
        setUrls({});
      }
    } catch (err: any) {
      toast.error("Failed to load images: " + err.message);
    } finally {
      setAssetsLoading(false);
    }
  };

  useEffect(() => {
    if (activeAlbum) {
      loadAssets(activeAlbum.id);
    }
  }, [activeAlbum]);

  // Generate missing thumbnails on demand. Photos get a thumbnail job queued on upload, but the
  // background drain can lag (its cron is infrequent), so a folder can show full-size originals
  // until it catches up. This drains that queue in batches now, then reloads the grid so the
  // freshly-made thumbnails show. Self-service version of the process-derivatives endpoint.
  const handleRegenerateThumbnails = async () => {
    if (regenerating) return;
    setRegenerating(true);
    const toastId = toast.loading("Generating thumbnails…");
    try {
      let totalReady = 0;
      // Each pass renders up to a dozen derivatives server-side; loop until the queue is empty or
      // the rate limiter asks us to back off. The cap is a safety stop, not an expected limit.
      for (let i = 0; i < 100; i++) {
        const res = await processDerivativesFn({ data: { limit: 12 } });
        if (res.rateLimited) {
          toast.message("Server is busy — try again in a minute to finish the rest.", {
            id: toastId,
          });
          break;
        }
        totalReady += res.ready ?? 0;
        if (!res.claimed) break; // queue drained
        toast.loading(`Generating thumbnails… (${totalReady} done)`, { id: toastId });
      }
      toast.success(
        totalReady ? `Thumbnails ready (${totalReady} generated).` : "Thumbnails are up to date.",
        { id: toastId },
      );
      if (activeAlbum) await loadAssets(activeAlbum.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Couldn't finish generating thumbnails: " + msg, { id: toastId });
    } finally {
      setRegenerating(false);
    }
  };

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

  const handleCopyLink = () => {
    const link = `${window.location.origin}/client/${project.id}`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    toast.success("Client portal link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumName.trim()) return;
    // The modal stays open until the insert resolves, so without this a second or third
    // click fires another createAlbum and you get duplicate folders with the same name.
    if (creatingAlbum) return;
    setCreatingAlbum(true);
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
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleDeleteAlbum = async (album: any) => {
    if (
      !(await confirm({
        title: `Delete folder "${album.name}"?`,
        description: "Photos inside will remain unfiled.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    try {
      await deleteAlbumFn({ data: { id: album.id } });
      toast.success("Folder deleted!");
      if (activeAlbum?.id === album.id) {
        setActiveAlbum(null);
      }
      refetch();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || !files.length || !activeAlbum) return;
    const queue = Array.from(files);
    setUploading(queue.length);
    // Per-file state for the progress popup. The old UI only knew how many files were in
    // flight ("Uploading 5 files…") and went quiet for however long they took, with no way
    // to tell which had landed or which had failed.
    setUploadQueue(queue.map((f) => ({ name: f.name, status: "pending" as UploadState })));
    try {
      for (let i = 0; i < queue.length; i++) {
        const file = queue[i];
        setUploadQueue((prev) =>
          prev.map((u, idx) => (idx === i ? { ...u, status: "uploading" } : u)),
        );
        try {
          const uploadRes = await reqUploadUrlFn({
            data: {
              module: "gallery",
              entity: "album",
              entityId: activeAlbum.id,
              filename: file.name,
              contentType: file.type || "image/jpeg",
              size: file.size,
            },
          });

          // A rejected intent (402 for quota or a missing storage plan) does not reject this
          // promise — it resolves without an assetId. Marching on meant finalizeUpload got
          // `undefined` and the user was shown a zod complaint about `assetId` instead of the
          // real reason, which is the one thing that would have told them what to do.
          if (!uploadRes?.uploadUrl || !uploadRes?.assetId) {
            throw new Error(
              (uploadRes as { message?: string })?.message ??
                "The studio's storage plan rejected this upload. Check the storage limit in Settings → Billing.",
            );
          }

          const putRes = await fetch(uploadRes.uploadUrl, {
            method: "PUT",
            headers: { "content-type": file.type || "image/jpeg" },
            body: file,
          });

          if (!putRes.ok) throw new Error("Upload failed");

          await finalizeUploadFn({ data: { assetId: uploadRes.assetId } });
          setUploadQueue((prev) =>
            prev.map((u, idx) => (idx === i ? { ...u, status: "done" } : u)),
          );
        } catch (err: any) {
          setUploadQueue((prev) =>
            prev.map((u, idx) => (idx === i ? { ...u, status: "failed", error: err.message } : u)),
          );
          toast.error(`Failed to upload ${file.name}: ${err.message}`);
        }
      }
      // Derivatives are queued by finalizeUpload but nothing renders them until a worker
      // runs. The cron cannot be the only trigger: Vercel Hobby caps it at once a day, so
      // the studio would stare at full-size originals until tomorrow. Fire-and-forget --
      // a failure here costs nothing, the scheduled drain picks the jobs up either way.
      void processDerivativesFn({ data: { limit: 9 } })
        .then(() => loadAssets(activeAlbum.id))
        .catch(() => {});

      loadAssets(activeAlbum.id);
      refetch();
    } finally {
      setUploading(0);
      if (fileRef.current) fileRef.current.value = "";
    }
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
      refetch();
      toast.success("Photo deleted");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDownloadSelected = async () => {
    const starred = assets.filter((a) => a.starred);
    if (starred.length === 0) {
      toast.error("No selected/starred images to download.");
      return;
    }
    setZipping(true);
    toast.info("Preparing ZIP file...");
    try {
      const files: Record<string, Uint8Array> = {};
      const usedNames = new Set<string>();
      for (const a of starred) {
        // Sign the ORIGINAL for every file rather than reusing `urls`, which holds the grid's
        // thumbnails. Reusing it would put 480px WebPs into the ZIP under their original .jpg
        // names — the studio's deliverable, silently degraded, with nothing on screen to say
        // so. This is the one place that must not get the derivative.
        const signed = await signUrlFn({ data: { id: a.id, ttl: 900, variant: "original" } });
        if (!signed?.url) continue;
        const res = await fetch(signed.url);
        const buf = new Uint8Array(await res.arrayBuffer());
        // Keep every selection even when two originals share a filename — an object map would
        // otherwise silently drop the earlier one. Suffix collisions as "name (2).jpg".
        let name = a.original_name || `${a.id}.jpg`;
        if (usedNames.has(name)) {
          const dot = name.lastIndexOf(".");
          const base = dot > 0 ? name.slice(0, dot) : name;
          const ext = dot > 0 ? name.slice(dot) : "";
          let n = 2;
          while (usedNames.has(`${base} (${n})${ext}`)) n++;
          name = `${base} (${n})${ext}`;
        }
        usedNames.add(name);
        files[name] = buf;
      }
      // Store, don't re-compress: these are already-compressed JPEG/WebP originals, so level 0
      // saves CPU and time at no size cost. Async callback keeps a large selection off the UI
      // thread.
      const zipped = await new Promise<Uint8Array>((resolve, reject) => {
        zipAsync(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
      });
      // fflate returns a normal (non-shared) Uint8Array; the cast narrows the backing buffer
      // to ArrayBuffer so it satisfies BlobPart under the generic-typed-array lib.
      const content = new Blob([zipped as Uint8Array<ArrayBuffer>], { type: "application/zip" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(content);
      link.download = `${project.name}-${activeAlbum.name}-selected-photos.zip`;
      link.click();
      toast.success("ZIP download started!");
    } catch (err: any) {
      toast.error("Failed to generate ZIP: " + err.message);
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
    if (isNaN(amountNum)) return;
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

  const togglePaymentStatus = (index: number) => {
    const updatedSplits = notesData.payments.splits.map((s: any, idx: number) => {
      if (idx === index) {
        return {
          ...s,
          status: s.status === "Received" ? "Pending" : "Received",
          mode: s.status === "Received" ? "—" : "UPI",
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
    const taxPct = Number(notesData.payments?.tax_pct ?? 18);
    const gstType = notesData.payments?.gst_type || notesData.gst_type || "exclusive";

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
                {project.event_date ? new Date(project.event_date).toDateString() : "TBD"}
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
                    className="rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-neutral-200"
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
                  Tax rate: {notesData.payments?.tax_pct ?? 18}% (
                  {notesData.payments?.gst_type === "inclusive"
                    ? "GST Inclusive"
                    : notesData.payments?.gst_type === "none"
                      ? "No GST"
                      : "GST Exclusive"}
                  )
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
                    <span className="block text-xs text-white/40">Balance Due</span>
                    <span className="font-bold text-lg text-amber-400">
                      ₹{Number(calcBalance()).toLocaleString("en-IN")}
                    </span>
                  </div>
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
                  {notesData.payments.splits.map((split: any, idx: number) => (
                    <tr key={idx} className="hover:bg-white/[0.02] transition">
                      <td className="px-5 py-3 font-medium text-white/80">{split.label}</td>
                      <td className="px-5 py-3">₹{split.amount.toLocaleString("en-IN")}</td>
                      <td className="px-5 py-3 text-white/40">{split.due_date}</td>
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
                          onClick={() => togglePaymentStatus(idx)}
                          className="text-xs text-amber-400 hover:underline"
                        >
                          Mark {split.status === "Received" ? "Pending" : "Received"}
                        </button>
                        <button
                          onClick={() => {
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
                <div className="mb-4 flex justify-between items-center">
                  <h3 className="text-sm font-medium text-white/60">Photo Folders</h3>
                  <button
                    onClick={() => setNewAlbumModal(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs text-black"
                  >
                    <FolderPlus className="h-3.5 w-3.5" /> New Folder
                  </button>
                </div>

                {albums.length === 0 ? (
                  <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                    <FolderOpen className="h-10 w-10 mb-2 opacity-50" />
                    <p className="text-sm">No photo folders created yet.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {albums.map((album: any) => (
                      <div
                        key={album.id}
                        onClick={() => setActiveAlbum(album)}
                        className="group relative cursor-pointer overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-5 hover:border-white/20 hover:bg-white/[0.04]"
                      >
                        <div
                          className={`absolute -top-16 -right-16 h-36 w-36 rounded-full bg-gradient-to-br ${album.cover_tint} opacity-15 blur-2xl group-hover:opacity-25`}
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
                    <button
                      onClick={handleRegenerateThumbnails}
                      disabled={regenerating}
                      title="Generate thumbnails so photos load faster"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-50"
                    >
                      {regenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Regenerate thumbnails
                    </button>
                    <button
                      onClick={handleDownloadSelected}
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
                ) : assets.length === 0 ? (
                  <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                    <ImageIcon className="h-10 w-10 mb-2 opacity-50" />
                    <p className="text-sm">No images in this folder yet.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {assets.map((asset: any) => (
                      <div
                        key={asset.id}
                        className="group relative aspect-square overflow-hidden rounded-2xl border border-white/5 bg-white/5 hover:border-white/20"
                      >
                        <LazyImage src={urls[asset.id]} alt={asset.original_name} />

                        {/* The selection (star) belongs to the CLIENT — it is how they pick
                            their photos in the client portal. The studio VIEWS it to know what
                            to deliver, but cannot change it: deselecting a client's chosen
                            photo is not the studio's call. So the star here is a read-only
                            indicator; only delete remains an action. */}
                        {asset.starred && (
                          <div
                            title="Selected by the client"
                            className="absolute top-3 left-3 rounded-lg bg-amber-400/20 p-1.5 text-amber-400 shadow-md"
                          >
                            <Star className="h-3.5 w-3.5 fill-amber-400" />
                          </div>
                        )}
                        {!isStaff && (
                          <div className="absolute inset-0 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 flex items-start justify-end p-3">
                            <button
                              onClick={() => handleDeleteAsset(asset.id)}
                              className="rounded-lg bg-neutral-900/80 p-2 text-rose-400 hover:bg-neutral-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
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
          <div className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl">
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
                  onChange={(e) => setAlbumName(e.target.value)}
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
              <button
                type="submit"
                disabled={creatingAlbum || !albumName.trim()}
                className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatingAlbum ? "Creating…" : "Create Folder"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upload progress. Stays up after the last file so failures remain readable
          instead of vanishing with the spinner. */}
      {uploadQueue.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 w-80 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="text-xs font-semibold text-white/80">
              {uploading > 0
                ? `Uploading ${uploadQueue.filter((u) => u.status === "done").length}/${uploadQueue.length}`
                : `${uploadQueue.filter((u) => u.status === "done").length} of ${uploadQueue.length} uploaded`}
            </span>
            {uploading === 0 && (
              <button
                onClick={() => setUploadQueue([])}
                className="rounded-lg p-1 text-white/40 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="h-1 w-full bg-white/5">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{
                width: `${(uploadQueue.filter((u) => u.status === "done").length / uploadQueue.length) * 100}%`,
              }}
            />
          </div>

          <div className="max-h-56 overflow-y-auto p-2">
            {uploadQueue.map((item, i) => (
              <div key={`${item.name}-${i}`} className="flex items-center gap-2.5 px-2 py-1.5">
                <span className="shrink-0">
                  {item.status === "done" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : item.status === "failed" ? (
                    <X className="h-3.5 w-3.5 text-rose-400" />
                  ) : item.status === "uploading" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-white/60" />
                  ) : (
                    <span className="block h-1.5 w-1.5 rounded-full bg-white/20" />
                  )}
                </span>
                <span
                  className={`flex-1 truncate text-[11px] ${
                    item.status === "failed" ? "text-rose-300" : "text-white/60"
                  }`}
                  title={item.error || item.name}
                >
                  {item.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modals for Schedule, Deliverables, Payments */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl">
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
                  Details / Staff Allocations
                </label>
                <textarea
                  required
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
          </div>
        </div>
      )}

      {showDelivModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl">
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
          </div>
        </div>
      )}

      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-neutral-900 p-6 shadow-2xl">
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
          </div>
        </div>
      )}
    </Layout>
  );
}

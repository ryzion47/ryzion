import { createFileRoute, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getClientProjectDetails, toggleClientPhotoStar } from "@/lib/projects.functions";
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
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/client/$projectId")({
  head: () => ({ meta: [{ title: "Client Portal · Ryzion OS" }] }),
  component: ClientProjectPortalPage,
});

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
  const [unlocked, setUnlocked] = useState(false);
  const [project, setProject] = useState<any>(null);
  const [albums, setAlbums] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [studio, setStudio] = useState<{ name: string; logoUrl: string | null } | null>(null);
  const [activeAlbum, setActiveAlbum] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<
    "photos" | "schedule" | "quote" | "deliverables" | "payments"
  >("photos");

  const getDetails = useServerFn(getClientProjectDetails);
  const toggleStarFn = useServerFn(toggleClientPhotoStar);

  const unlockMutation = useMutation({
    mutationFn: async () => {
      const res = await getDetails({ data: { projectId, pin } });
      return res;
    },
    onSuccess: (data) => {
      setProject(data.project);
      setAlbums(data.albums);
      setAssets(data.assets);
      setStudio(data.studio ?? null);
      setUnlocked(true);
      toast.success("Welcome to your project portal!");
    },
    onError: (err: any) => {
      if (err.message.includes("INVALID_PIN")) {
        toast.error("Incorrect PIN. Please try again.");
      } else if (err.message.includes("PIN_NOT_SET")) {
        toast.error("This project has no access PIN yet. Please contact your studio.");
      } else {
        toast.error("Error loading project: " + err.message);
      }
    },
  });

  const handleStarToggle = async (asset: any) => {
    const updatedStarred = !asset.starred;
    setAssets((prev) =>
      prev.map((a) => (a.id === asset.id ? { ...a, starred: updatedStarred } : a)),
    );
    try {
      await toggleStarFn({ data: { assetId: asset.id, starred: updatedStarred, projectId, pin } });
    } catch (err: any) {
      toast.error("Failed to update selection: " + err.message);
    }
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    unlockMutation.mutate();
  };

  const notesData = project
    ? parseProjectNotes(project.notes) || {
        legacyText: project.notes || "",
        schedule: [],
        quote_url: "",
        deliverables: [],
        payments: { total_amount: 0, tax_pct: 18, splits: [] },
      }
    : null;

  const filteredAssets = assets.filter((a) => a.album_id === activeAlbum?.id);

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
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••••"
                className="w-60 text-center tracking-[0.6em] text-2xl font-mono rounded-xl border border-white/10 bg-white/5 px-3 py-3 focus:border-white focus:outline-none"
              />
            </div>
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

  // Calculations for Payments
  const calcInclTax = () => {
    const total = notesData.payments.total_amount;
    const tax = total * (notesData.payments.tax_pct / 100);
    return total + tax;
  };

  const calcBalance = () => {
    const totalWithTax = calcInclTax();
    const received = notesData.payments.splits
      .filter((s: any) => s.status === "Received")
      .reduce((acc: number, s: any) => acc + s.amount, 0);
    return totalWithTax - received;
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white p-6 md:p-12">
      <div className="mx-auto max-w-6xl">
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
                {project.type} ·{" "}
                {project.event_date ? new Date(project.event_date).toDateString() : ""}
              </p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-8 flex border-b border-white/10 overflow-x-auto scrollbar-none">
          {(["photos", "schedule", "quote", "deliverables", "payments"] as const).map((tab) => (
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
                        const starredCount = albumAssets.filter((a) => a.starred).length;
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
                              {albumAssets.length} Photos · {starredCount} Starred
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
                    <h2 className="mt-4 text-xl font-bold">{activeAlbum.name}</h2>
                    <p className="text-xs text-white/40 mt-1">
                      Click the Star icon to select photos for your album.
                    </p>
                  </div>

                  {filteredAssets.length === 0 ? (
                    <div className="flex h-[30vh] flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
                      <ImageIcon className="h-10 w-10 mb-2 opacity-50" />
                      <p className="text-sm">No photos inside this folder.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      {filteredAssets.map((asset) => (
                        <div
                          key={asset.id}
                          className="group relative aspect-square overflow-hidden rounded-2xl border border-white/5 bg-white/5 hover:border-white/20"
                        >
                          {asset.url ? (
                            <img
                              src={asset.url}
                              alt={asset.original_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-white/20">
                              <ImageIcon className="h-6 w-6" />
                            </div>
                          )}

                          {/* Quick Select Overlay */}
                          <div className="absolute inset-0 bg-black/35 opacity-0 transition-opacity group-hover:opacity-100 flex items-start p-3">
                            <button
                              onClick={() => handleStarToggle(asset)}
                              className="rounded-lg bg-neutral-900/80 p-2 text-white hover:bg-neutral-800"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  asset.starred ? "fill-amber-400 text-amber-400" : "text-white"
                                }`}
                              />
                            </button>
                          </div>

                          {/* Star Badge if already selected */}
                          {asset.starred && (
                            <div className="absolute top-3 left-3 rounded-lg bg-neutral-950/80 p-1.5 text-amber-400 shadow-md">
                              <Star className="h-3.5 w-3.5 fill-amber-400" />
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

          {activeTab === "schedule" && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-semibold text-white/80 mb-6">Your Event Schedule</h3>
              <div className="space-y-4">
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
                  <span className="block text-xs text-white/40">Tax (18%)</span>
                  <span className="font-bold text-lg">
                    ₹{Number(notesData.payments.total_amount * 0.18).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">Total Incl. Tax</span>
                  <span className="font-bold text-lg">
                    ₹{Number(calcInclTax()).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="block text-xs text-white/40">Balance Due</span>
                  <span className="font-bold text-lg text-amber-400">
                    ₹{Number(calcBalance()).toLocaleString("en-IN")}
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

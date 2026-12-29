import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "@/components/ryzion-app/shell";
import { useSessionUser } from "@/components/ryzion-app/shell";
import {
  Plus,
  Trash2,
  Copy,
  Check,
  FileText,
  Send,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  RefreshCw,
  Layers,
  IndianRupee,
  Calendar as CalIcon,
  HelpCircle,
  Eye,
  Settings,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  Save,
  X,
} from "lucide-react";
import { getCrmBoard } from "@/lib/crm.functions";
import { DEFAULT_GST_RATE, computeGstAmount } from "@/lib/gst";
import {
  getProposals,
  saveProposal,
  createProposalVersion,
  deleteProposal,
  sendProposal,
  savePackage,
  deletePackage,
} from "@/lib/proposals.functions";
import { downloadQuotationPdf } from "@/lib/documents.functions";
import { useConfirm } from "@/components/ui/confirm";
import { indiaToday, milestonePctError, validUntilError } from "@/lib/proposal-rules";
import { formatDisplayDate } from "@/lib/format-date";
import { useOrganizations } from "@/lib/org";

export const Route = createFileRoute("/app/proposals")({
  head: () => ({
    meta: [
      { title: "Proposals — Ryzion OS Studio" },
      {
        name: "description",
        content:
          "Draft itemized proposals, milestones, digital contracts and track customer reviews.",
      },
    ],
  }),
  component: ProposalsPage,
});

type Proposal = {
  id: string;
  lead_id: string;
  parent_id: string | null;
  version: number;
  is_current: boolean;
  public_token: string;
  title: string;
  company_name: string | null;
  company_address: string | null;
  company_gstin: string | null;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  items: any[];
  milestones: any[];
  gst_enabled: boolean;
  gst_rate: number;
  subtotal: number;
  gst_amount: number;
  total_amount: number;
  notes: string | null;
  terms_conditions: string | null;
  valid_until: string | null;
  signed_at?: string | null;
  signature_name?: string | null;
  /** The client's messages, newest first (ISSUE-054). */
  client_comments?: { content: string; created_at: string }[];
  status:
    | "draft"
    | "sent"
    | "viewed"
    | "customer_commented"
    | "accepted"
    | "rejected"
    | "expired"
    | "converted";
  created_at: string;
  crm_leads?: {
    couple_name: string;
    wedding_date: string | null;
    city: string | null;
  } | null;
};

type Package = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  items: any[];
};

function ProposalsPage() {
  const { user } = useSessionUser();
  const { active: activeOrg } = useOrganizations();
  const isStaff = user?.role === "staff";
  const qc = useQueryClient();
  const confirm = useConfirm();
  const getProposalsFn = useServerFn(getProposals);
  const getCrmBoardFn = useServerFn(getCrmBoard);
  const saveProposalFn = useServerFn(saveProposal);
  const sendProposalFn = useServerFn(sendProposal);
  const createVersionFn = useServerFn(createProposalVersion);
  const deleteProposalFn = useServerFn(deleteProposal);
  const downloadQuotationFn = useServerFn(downloadQuotationPdf);
  const [downloadingPdf, setDownloadingPdf] = useState<string | null>(null);

  const handleDownloadQuotation = async (proposalId: string) => {
    setDownloadingPdf(proposalId);
    try {
      const res = await downloadQuotationFn({ data: { proposalId } });
      const bin = atob(res.base64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([arr], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(res.stored ? "Quotation PDF downloaded & saved" : "Quotation PDF downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate quotation PDF");
    } finally {
      setDownloadingPdf(null);
    }
  };

  const [activeTab, setActiveTab] = useState<"list" | "builder">("list");
  const [editingProposal, setEditingProposal] = useState<Proposal | null>(null);

  // Queries
  const { data: crmData } = useQuery({
    queryKey: ["crm-board"],
    queryFn: () => getCrmBoardFn(),
  });

  const {
    data: proposalData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["crm-proposals"],
    queryFn: () => getProposalsFn(),
  });

  const leads = crmData?.leads ?? [];
  const proposals: Proposal[] = ((proposalData as any)?.proposals ?? []) as Proposal[];
  const packages: Package[] = ((proposalData as any)?.packages ?? []) as Package[];

  // Mutations
  const saveMut = useMutation({
    mutationFn: (v: any) => saveProposalFn({ data: v }),
    onSuccess: (saved: Proposal) => {
      // Put the saved row in the list straight away. The list used to say "No proposals
      // drafted yet" for a few seconds until the refetch landed (ISSUE-040).
      qc.setQueryData(["crm-proposals"], (old: { proposals?: Proposal[] } | undefined) => {
        if (!old || !saved?.id) return old;
        const lead = leads.find((l) => l.id === saved.lead_id);
        const row = {
          ...saved,
          crm_leads: lead
            ? { couple_name: lead.couple_name, wedding_date: lead.wedding_date, city: lead.city }
            : null,
        };
        const list = old.proposals ?? [];
        const exists = list.some((p) => p.id === saved.id);
        return {
          ...old,
          proposals: exists ? list.map((p) => (p.id === saved.id ? row : p)) : [row, ...list],
        };
      });
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      toast.success("Proposal saved successfully");
      setActiveTab("list");
      setEditingProposal(null);
    },
    onError: (err) => toast.error(err.message),
  });

  // "Send to client" emails the link and copies it for WhatsApp. It used to only change the
  // status, so nothing reached the client (QA 25 Dec, ISSUE-057).
  const sendMut = useMutation({
    mutationFn: (p: Proposal) =>
      sendProposalFn({ data: { proposalId: p.id, email: true } }).then((r) => ({ ...r, p })),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      if (res.emailed) {
        toast.success(`Emailed to ${res.p.client_email}`, {
          description: "The link is copied too, if you'd like to send it on WhatsApp.",
        });
      } else {
        toast.success("Marked as sent and link copied", {
          description:
            "We couldn't email it, so paste the link to the client on WhatsApp or email.",
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const versionMut = useMutation({
    mutationFn: (id: string) => createVersionFn({ data: { proposalId: id } }),
    onSuccess: (newVer) => {
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      toast.success(`Created v${(newVer as Proposal).version}. Make your changes and save.`);
      // Load the copy into the form. Only the editing row was set, so the editor opened blank
      // but for the title, under a "Ryzion OS Studio" header (QA 25 Dec, ISSUE-072).
      handleEdit(newVer as Proposal);
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteProposalFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      toast.success("Proposal deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  const savePackageFn = useServerFn(savePackage);
  const deletePackageFn = useServerFn(deletePackage);

  const savePackageMut = useMutation({
    mutationFn: (v: any) => savePackageFn({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      toast.success("Package saved — reuse it on any proposal");
      setShowPkgForm(false);
      setPkgName("");
      setPkgDesc("");
    },
    onError: (err) => toast.error(err.message),
  });

  const deletePackageMut = useMutation({
    mutationFn: (id: string) => deletePackageFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-proposals"] });
      toast.success("Package removed");
    },
    onError: (err) => toast.error(err.message),
  });

  // "Save current line items as a reusable package" inline form.
  const [showPkgForm, setShowPkgForm] = useState(false);
  const [pkgName, setPkgName] = useState("");
  const [pkgDesc, setPkgDesc] = useState("");

  // Builder States
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [title, setTitle] = useState("Premium Wedding Photography Proposal");
  // The studio's own name, never ours: the preview said "Ryzion OS Studio" when the session
  // hadn't loaded yet (QA 25 Dec, ISSUE-072). Filled in below once it has.
  const [compName, setCompName] = useState<string>(user?.studio || user?.organization_name || "");
  useEffect(() => {
    const studio = user?.studio || user?.organization_name;
    if (studio && !editingProposal) setCompName((cur: string) => cur || studio);
  }, [user?.studio, user?.organization_name, editingProposal]);
  const [compAddress, setCompAddress] = useState("");
  const [compGstin, setCompGstin] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [items, setItems] = useState<any[]>([
    { description: "", quantity: 1, unit: "day", rate: 0, amount: 0 },
  ]);
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstRate, setGstRate] = useState(DEFAULT_GST_RATE);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(
    "1. Booking advance is non-refundable.\n2. Final deliverables will be shared after full payment completion.\n3. Turnaround time for photos is 30 days.",
  );
  const [milestones, setMilestones] = useState<any[]>([
    { name: "Booking Advance", pct: 20, amount: 0 },
    { name: "Shoot Completion", pct: 50, amount: 0 },
    { name: "Final Delivery", pct: 30, amount: 0 },
  ]);

  // Sync lead details when selected
  useEffect(() => {
    if (selectedLeadId && !editingProposal) {
      const lead = leads.find((l: any) => l.id === selectedLeadId);
      if (lead) {
        setClientName(lead.couple_name);
        setClientEmail(lead.contact_email || "");
        setClientPhone(lead.contact_phone || "");
        if (lead.budget_amount) {
          setItems([
            {
              description: `${lead.event_type || "Wedding"} Photography & Videography Packages`,
              quantity: 1,
              unit: "event",
              rate: lead.budget_amount,
              amount: lead.budget_amount,
            },
          ]);
        }
      }
    }
  }, [selectedLeadId, leads, editingProposal]);

  // Load editing proposal
  const handleEdit = (p: Proposal) => {
    setEditingProposal(p);
    setSelectedLeadId(p.lead_id);
    setTitle(p.title);
    setCompName(p.company_name || "");
    setCompAddress(p.company_address || "");
    setCompGstin(p.company_gstin || "");
    setClientName(p.client_name);
    setClientEmail(p.client_email);
    setClientPhone(p.client_phone || "");
    setValidUntil(p.valid_until || "");
    setItems(p.items);
    setGstEnabled(p.gst_enabled);
    // Rows written before gst_rate existed read back as the column default; the ?? keeps
    // a proposal fetched from a not-yet-migrated environment from rendering NaN.
    setGstRate(Number(p.gst_rate ?? DEFAULT_GST_RATE));
    setNotes(p.notes || "");
    setTerms(p.terms_conditions || "");
    setMilestones(p.milestones || []);
    setActiveTab("builder");
  };

  const handleNew = () => {
    setEditingProposal(null);
    setSelectedLeadId("");
    setTitle("Premium Wedding Photography Proposal");
    setCompName(user?.studio || user?.organization_name || "");
    setCompAddress("");
    setCompGstin("");
    setClientName("");
    setClientEmail("");
    setClientPhone("");
    setValidUntil("");
    setItems([{ description: "", quantity: 1, unit: "day", rate: 0, amount: 0 }]);
    setGstEnabled(false);
    setGstRate(DEFAULT_GST_RATE);
    setNotes("");
    setTerms(
      "1. Booking advance is non-refundable.\n2. Final deliverables will be shared after full payment completion.\n3. Turnaround time for photos is 30 days.",
    );
    setMilestones([
      { name: "Booking Advance", pct: 20, amount: 0 },
      { name: "Shoot Completion", pct: 50, amount: 0 },
      { name: "Final Delivery", pct: 30, amount: 0 },
    ]);
    setActiveTab("builder");
  };

  const handleApplyPackage = (pkg: Package) => {
    setItems(pkg.items.map((item) => ({ ...item })));
    toast.success(`Applied package: ${pkg.name}`);
  };

  const handleSavePackage = () => {
    if (!pkgName.trim()) {
      toast.error("Give the package a name");
      return;
    }
    const validItems = items.filter((it) => (it.description ?? "").trim());
    if (validItems.length === 0) {
      toast.error("Add at least one line item before saving a package");
      return;
    }
    savePackageMut.mutate({
      name: pkgName.trim(),
      description: pkgDesc.trim() || null,
      price: subtotal,
      items: validItems,
    });
  };

  // Calculations
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (item.rate * item.quantity || 0), 0);
  }, [items]);

  const gstAmount = useMemo(() => {
    return computeGstAmount(subtotal, gstEnabled, gstRate);
  }, [subtotal, gstEnabled, gstRate]);

  const totalAmount = useMemo(() => {
    return subtotal + gstAmount;
  }, [subtotal, gstAmount]);

  // Auto calculate milestone values
  useEffect(() => {
    setMilestones((prev) =>
      prev.map((m) => ({
        ...m,
        amount: Math.round(totalAmount * (m.pct / 100) * 100) / 100,
      })),
    );
  }, [totalAmount]);

  const handleSave = () => {
    if (locked) {
      toast.error("This version is signed. Use Revise to make changes.");
      return;
    }
    if (!selectedLeadId) {
      toast.error("Please select a CRM Lead");
      return;
    }
    if (!clientName || !clientEmail) {
      toast.error("Client Name and Client Email are required");
      return;
    }
    // The server refuses these too; checking here keeps the studio on the form (ISSUE-053/055).
    const pctErr = milestonePctError(milestones);
    if (pctErr) {
      toast.error(pctErr);
      return;
    }
    const dateErr = validUntilError(validUntil);
    if (dateErr) {
      toast.error(dateErr);
      return;
    }

    saveMut.mutate({
      id: editingProposal?.id,
      lead_id: selectedLeadId,
      title,
      company_name: compName,
      company_address: compAddress,
      company_gstin: compGstin,
      client_name: clientName,
      client_email: clientEmail,
      client_phone: clientPhone,
      items,
      milestones,
      gst_enabled: gstEnabled,
      gst_rate: gstRate,
      subtotal,
      gst_amount: gstAmount,
      total_amount: totalAmount,
      notes,
      terms_conditions: terms,
      valid_until: validUntil,
      status: editingProposal?.status || "draft",
    });
  };

  // The studio's stored address, the same one the server writes into the project's Quote link.
  // This used to be made from the studio's name, so one proposal had two addresses and the
  // portal's link looked different from the one the studio shared (QA 26 Dec, ISSUE-087).
  const studioSlug =
    activeOrg?.slug ||
    (user?.studio ? user.studio.toLowerCase().replace(/[^a-z0-9]+/g, "-") : "studio");
  const proposalLink = (p: Proposal) =>
    `${window.location.origin}/${encodeURIComponent(studioSlug)}/proposal/${p.public_token}`;

  const handleCopyLink = (p: Proposal) => {
    const url = proposalLink(p);
    navigator.clipboard.writeText(url);
    if (p.status === "draft") {
      // Sharing the link is sending it. A draft can't be signed, so mark it sent (ISSUE-040).
      sendProposalFn({ data: { proposalId: p.id } })
        .then(() => {
          qc.invalidateQueries({ queryKey: ["crm-proposals"] });
          qc.invalidateQueries({ queryKey: ["crm-board"] });
        })
        .catch(() => {});
      toast.success("Link copied", {
        description: "The proposal is now marked as sent, so the client can sign it.",
      });
    } else {
      toast.success("Proposal public link copied!");
    }
  };

  // A signed version is the record of what the client agreed to: read-only (ISSUE-036).
  const locked =
    !!editingProposal && (editingProposal.status === "accepted" || !!editingProposal.signed_at);

  // Filter latest version proposals to display primarily
  const displayProposals = useMemo(() => {
    return proposals.filter((p) => p.is_current);
  }, [proposals]);

  const getVersionsForProposal = (parentId: string | null, proposalId: string) => {
    const rootId = parentId || proposalId;
    return proposals
      .filter((p) => p.id === rootId || p.parent_id === rootId)
      .sort((a, b) => b.version - a.version);
  };

  return (
    <Layout activePath="/app/proposals" breadcrumb={["CRM", "Proposals"]}>
      <div className="mx-auto max-w-[1600px] pt-8 pb-12 px-4">
        {activeTab === "list" ? (
          <div>
            <div className="flex items-center justify-between gap-6 flex-wrap mb-8">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/40">CRM MODULE</p>
                <h1 className="mt-2 text-[32px] leading-[1.05] tracking-tight font-semibold">
                  Proposals & Estimates
                </h1>
                <p className="mt-1.5 text-[13.5px] text-white/50">
                  Manage commercial estimates, client agreements and payment milestone definitions.
                </p>
              </div>
              <button
                onClick={handleNew}
                className="h-9 flex items-center gap-1.5 rounded-lg bg-white text-black text-[12.5px] font-medium px-4 hover:bg-white/90 transition shadow-lg"
              >
                <Plus className="h-4 w-4" /> New Proposal
              </button>
            </div>

            {isLoading ? (
              <div className="flex h-64 items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-white/30" />
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-8 text-center max-w-lg mx-auto">
                <AlertCircle className="h-10 w-10 text-rose-400 mx-auto mb-3" />
                <h3 className="text-[15px] font-semibold text-white">
                  Database Migration Required
                </h3>
                <p className="text-white/60 text-[12.5px] mt-2 leading-relaxed">
                  The Proposals tables are missing from your Supabase schema. Copy the SQL from:
                </p>
                <div className="mt-3 p-3 bg-black/40 border border-white/5 rounded-lg font-mono text-[11px] text-white/70 text-left select-all">
                  supabase/migrations/20260725060000_proposal_engine.sql
                </div>
                <p className="text-white/65 text-[12px] mt-3">
                  And paste it directly into the SQL Editor on your Supabase Dashboard:
                </p>
                <a
                  href="https://supabase.com/dashboard/project/bdjulmenjmdsngmqnwnn/sql/new"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white text-black font-semibold px-4 py-2 text-[12.5px] hover:bg-white/90 transition shadow-md"
                >
                  Open Supabase SQL Editor
                </a>
              </div>
            ) : displayProposals.length === 0 ? (
              <div className="rounded-2xl border border-[var(--op-line)] bg-white/[0.01] p-12 text-center">
                <FileText className="h-10 w-10 text-white/20 mx-auto mb-4" />
                <h3 className="text-[15px] font-medium text-white/80">No proposals drafted yet</h3>
                <p className="text-white/40 text-[13px] mt-1">
                  Start by creating a clean quote or estimator proposal for your leads.
                </p>
                <button
                  onClick={handleNew}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3.5 py-1.5 text-[12.5px] text-white hover:bg-white/5 transition"
                >
                  Create first proposal
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {displayProposals.map((p) => {
                  const versions = getVersionsForProposal(p.parent_id, p.id);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-[var(--op-line)] bg-white/[0.02] hover:border-white/10 transition p-5 relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[15px] font-semibold text-white/95">
                              {p.title}
                            </span>
                            <span
                              className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full uppercase border ${
                                p.status === "accepted"
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : p.status === "sent"
                                    ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                                    : p.status === "viewed"
                                      ? "border-purple-500/30 bg-purple-500/10 text-purple-300"
                                      : p.status === "customer_commented"
                                        ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                        : "border-white/15 bg-white/5 text-white/50"
                              }`}
                            >
                              {p.status.replace("_", " ")}
                            </span>
                            <span className="text-[10px] text-white/30 rounded bg-white/5 px-1.5 py-0.5 font-mono">
                              v{p.version}
                            </span>
                          </div>
                          <p className="text-[12.5px] text-white/50">
                            Client: <span className="text-white/80">{p.client_name}</span> (
                            {p.client_email}) · Lead:{" "}
                            <span className="text-white/80">{p.crm_leads?.couple_name || "—"}</span>
                          </p>
                          {/* What the client asked for, on the card the studio works from. */}
                          {p.client_comments && p.client_comments.length > 0 && (
                            <div className="mt-2 max-w-xl rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2">
                              <p className="text-[11px] font-semibold text-amber-300">
                                {p.status === "customer_commented"
                                  ? "Client asked for changes"
                                  : "Client's message"}{" "}
                                · {formatDisplayDate(p.client_comments[0].created_at)}
                                {p.client_comments.length > 1
                                  ? ` · ${p.client_comments.length} messages`
                                  : ""}
                              </p>
                              <p className="mt-0.5 text-[12px] text-white/75 whitespace-pre-line line-clamp-3">
                                {p.client_comments[0].content}
                              </p>
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-[16px] font-bold text-white tabular-nums">
                            ₹{p.total_amount.toLocaleString("en-IN")}
                          </div>
                          <p className="text-[11px] text-white/40 mt-0.5">
                            GST{" "}
                            {p.gst_enabled
                              ? `Included (${Number(p.gst_rate ?? DEFAULT_GST_RATE)}%)`
                              : "Excluded"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 pt-4 border-t border-white/5 flex items-center justify-between gap-4 flex-wrap">
                        {/* Versions Selector dropdown */}
                        <div className="flex items-center gap-2">
                          <Layers className="h-3.5 w-3.5 text-white/40" />
                          <span className="text-[11.5px] text-white/40">Versions:</span>
                          <div className="flex items-center gap-1">
                            {versions.map((ver) => (
                              <button
                                key={ver.id}
                                onClick={() => handleEdit(ver)}
                                className={`text-[10px] h-5 px-1.5 rounded border transition font-mono ${
                                  ver.id === p.id
                                    ? "border-[var(--op-brand)] bg-[var(--op-brand)]/15 text-[#a8bcff]"
                                    : "border-white/5 hover:bg-white/5 text-white/50"
                                }`}
                              >
                                v{ver.version}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleCopyLink(p)}
                            className="h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-white/80 text-[11.5px] px-3 flex items-center gap-1.5 transition"
                          >
                            <Copy className="h-3 w-3" /> Share Link
                          </button>
                          {p.status === "draft" && (
                            <button
                              onClick={() => {
                                // Copy in the click itself: browsers only allow it from a gesture.
                                navigator.clipboard?.writeText(proposalLink(p)).catch(() => {});
                                sendMut.mutate(p);
                              }}
                              disabled={sendMut.isPending}
                              title="Emails the client the link and copies it for WhatsApp"
                              className="h-8 rounded-lg bg-white text-black text-[11.5px] px-3 font-semibold flex items-center gap-1.5 transition hover:bg-white/90 disabled:opacity-60"
                            >
                              {sendMut.isPending && sendMut.variables?.id === p.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Send className="h-3 w-3" />
                              )}{" "}
                              Send to client
                            </button>
                          )}
                          <button
                            onClick={() => handleDownloadQuotation(p.id)}
                            disabled={downloadingPdf === p.id}
                            className="h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-white/80 text-[11.5px] px-3 flex items-center gap-1.5 transition disabled:opacity-60"
                          >
                            {downloadingPdf === p.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <FileText className="h-3 w-3" />
                            )}{" "}
                            PDF
                          </button>
                          {/* A draft is edited in place; Revise is for what the client has seen. */}
                          {p.status !== "draft" && (
                            <button
                              onClick={() => versionMut.mutate(p.id)}
                              disabled={versionMut.isPending}
                              className="h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-white/80 text-[11.5px] px-3 flex items-center gap-1.5 transition disabled:opacity-60"
                            >
                              <RefreshCw className="h-3 w-3" /> Revise (v{p.version + 1})
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(p)}
                            className="h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-white/80 text-[11.5px] px-3 flex items-center gap-1.5 transition"
                          >
                            {p.status === "accepted" || p.signed_at ? "View" : "Edit"}
                          </button>
                          {!isStaff && (
                            <button
                              onClick={async () => {
                                if (
                                  await confirm({
                                    title: "Delete this proposal version?",
                                    description: "This version will be permanently removed.",
                                    confirmLabel: "Delete",
                                    destructive: true,
                                  })
                                ) {
                                  deleteMut.mutate(p.id);
                                }
                              }}
                              className="h-8 rounded-lg hover:bg-rose-500/10 border border-transparent hover:border-rose-500/25 text-rose-400 text-[11.5px] px-3 flex items-center transition"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* Header */}
            <div className="flex items-center gap-4 mb-6">
              <button
                onClick={() => {
                  setActiveTab("list");
                  setEditingProposal(null);
                }}
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 flex items-center justify-center text-white/70 transition"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="text-[20px] font-semibold text-white/95">
                  {locked
                    ? `Signed proposal (v${editingProposal!.version})`
                    : editingProposal
                      ? `Edit proposal (v${editingProposal.version})`
                      : "Create New Proposal"}
                </h2>
                <p className="text-[12.5px] text-white/40">
                  Real-time live proposal drafting workspace
                </p>
              </div>
            </div>

            {locked && (
              <div className="mb-6 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4 flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[13px] font-semibold text-emerald-300">
                      Signed by {editingProposal!.signature_name || editingProposal!.client_name}
                      {editingProposal!.signed_at
                        ? ` on ${new Date(editingProposal!.signed_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                        : ""}
                    </p>
                    <p className="text-[12px] text-white/55 mt-0.5">
                      This version is locked: it is what the client agreed to. To change the price
                      or terms, revise it. The client accepts the new version again.
                    </p>
                  </div>
                </div>
                {editingProposal!.is_current && (
                  <button
                    onClick={() => versionMut.mutate(editingProposal!.id)}
                    disabled={versionMut.isPending}
                    className="h-8 rounded-lg bg-white text-black text-[11.5px] px-3 font-semibold flex items-center gap-1.5 transition hover:bg-white/90 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3 w-3" /> Revise (v{editingProposal!.version + 1})
                  </button>
                )}
              </div>
            )}

            {/* Split Screen Panel */}
            {/* Three panes only from 1280px: at 1024 the form column was ~400px and cut off its
                labels and rates (QA 25 Dec, ISSUE-064). Below that the panes stack. */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left pane: Library & templates (3 cols) */}
              {/* Locked with the form on a signed version: applying a package would change
                  line items that can't be saved. */}
              <fieldset
                disabled={locked}
                className="xl:col-span-3 space-y-4 min-w-0 disabled:opacity-60"
              >
                <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01] p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-[12px] font-semibold uppercase tracking-wider text-white/40 flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-white/30" /> Reusable Packages
                    </h3>
                    <button
                      onClick={() => setShowPkgForm((v) => !v)}
                      title="Save the current line items as a reusable package"
                      className="h-6 w-6 rounded-md bg-white/5 hover:bg-white/10 border border-white/5 flex items-center justify-center text-white/70 transition"
                    >
                      {showPkgForm ? (
                        <X className="h-3.5 w-3.5" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {showPkgForm && (
                    <div className="mb-3 rounded-lg border border-[var(--op-brand)]/25 bg-[var(--op-brand)]/[0.04] p-3 space-y-2">
                      <p className="text-[10.5px] text-white/50 leading-snug">
                        Saves your current line items (
                        {items.filter((i) => (i.description ?? "").trim()).length}) at{" "}
                        <span className="font-semibold text-white/70">
                          ₹{subtotal.toLocaleString("en-IN")}
                        </span>{" "}
                        as a template you can reuse on any proposal.
                      </p>
                      <input
                        value={pkgName}
                        onChange={(e) => setPkgName(e.target.value)}
                        placeholder="Package name (e.g. Wedding Diamond)"
                        className="w-full rounded-md border border-white/10 bg-black/20 px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-[var(--op-brand)]"
                      />
                      <input
                        value={pkgDesc}
                        onChange={(e) => setPkgDesc(e.target.value)}
                        placeholder="Short description (optional)"
                        className="w-full rounded-md border border-white/10 bg-black/20 px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-[var(--op-brand)]"
                      />
                      <button
                        onClick={handleSavePackage}
                        disabled={savePackageMut.isPending}
                        className="w-full h-8 rounded-md bg-[var(--op-brand)] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition"
                      >
                        {savePackageMut.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Save package
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {packages.length === 0 && !showPkgForm && (
                      <p className="text-[11px] text-white/35 leading-snug py-1">
                        No packages yet. Build your line items, then tap{" "}
                        <Plus className="inline h-3 w-3 -mt-0.5" /> to save them as a reusable
                        package.
                      </p>
                    )}
                    {packages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="relative rounded-lg border border-white/5 bg-white/[0.015] hover:bg-white/[0.04] transition group"
                      >
                        <button
                          onClick={() => handleApplyPackage(pkg)}
                          className="w-full text-left p-3 pr-8"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <span className="text-[13px] font-medium text-white/90 group-hover:text-white">
                              {pkg.name}
                            </span>
                            <span className="text-[11.5px] font-semibold text-[var(--op-brand)] shrink-0">
                              ₹{pkg.price.toLocaleString("en-IN")}
                            </span>
                          </div>
                          {pkg.description && (
                            <p className="text-[10.5px] text-white/40 mt-1 leading-snug">
                              {pkg.description}
                            </p>
                          )}
                        </button>
                        {!isStaff && (
                          <button
                            onClick={async () => {
                              if (
                                await confirm({
                                  title: `Delete package "${pkg.name}"?`,
                                  description:
                                    "This reusable package will be removed for your studio.",
                                  confirmLabel: "Delete",
                                  destructive: true,
                                })
                              ) {
                                deletePackageMut.mutate(pkg.id);
                              }
                            }}
                            title="Delete package"
                            className="absolute top-2 right-2 h-6 w-6 rounded-md flex items-center justify-center text-white/25 opacity-0 group-hover:opacity-100 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01] p-4">
                  <h3 className="text-[12px] font-semibold uppercase tracking-wider text-white/40 mb-2 flex items-center gap-1.5">
                    <Settings className="h-3.5 w-3.5 text-white/30" /> Proposal Toggles
                  </h3>
                  <div className="space-y-4 pt-2">
                    <label className="flex items-center justify-between cursor-pointer group">
                      <span className="text-[12.5px] text-white/70 group-hover:text-white">
                        Enable GST
                      </span>
                      <button
                        onClick={() => setGstEnabled(!gstEnabled)}
                        className={`h-5 w-9 rounded-full relative transition ${
                          gstEnabled ? "bg-[var(--op-brand)]" : "bg-white/10"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                            gstEnabled ? "left-4.5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </label>

                    {/* 18% is only the most common slab, not the law — event services also bill
                        at 5% and 12%. Shown only when GST is on, so the toggle stays the
                        single decision when a studio does not charge it at all. */}
                    {gstEnabled && (
                      <label className="flex items-center justify-between gap-3">
                        <span className="text-[12.5px] text-white/70">GST rate</span>
                        <span className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={gstRate}
                            onChange={(e) => {
                              // Clamped to the column's CHECK so the builder can never
                              // assemble a payload the database will reject.
                              const n = Number(e.target.value);
                              if (Number.isNaN(n)) return;
                              setGstRate(Math.min(100, Math.max(0, n)));
                            }}
                            className="w-16 rounded-lg border border-[var(--op-line)] bg-white/[0.02] px-2 py-1 text-right text-[12.5px] text-white/90 outline-none focus:border-[var(--op-brand)]"
                          />
                          <span className="text-[12.5px] text-white/40">%</span>
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              </fieldset>

              {/* Center Panel: Editor/Form (5 cols). Disabled as a whole for a signed version. */}
              <div className="xl:col-span-5 space-y-4 min-w-0">
                <fieldset disabled={locked} className="space-y-4 min-w-0">
                  <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01.5] p-5 space-y-4">
                    <h3 className="text-[13.5px] font-semibold text-white/90 border-b border-white/5 pb-2">
                      General Information
                    </h3>

                    <div className="space-y-3">
                      <div>
                        <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                          Linked Lead
                        </label>
                        <select
                          value={selectedLeadId}
                          onChange={(e) => setSelectedLeadId(e.target.value)}
                          disabled={!!editingProposal}
                          className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20 disabled:opacity-50"
                        >
                          <option value="" disabled className="bg-neutral-900">
                            Select active CRM Lead…
                          </option>
                          {leads.map((l: any) => (
                            <option key={l.id} value={l.id} className="bg-neutral-900">
                              {l.couple_name} ({l.city || "No City"})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                          Proposal Title
                        </label>
                        <input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Proposal Title…"
                          className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                            Client Name
                          </label>
                          <input
                            value={clientName}
                            onChange={(e) => setClientName(e.target.value)}
                            placeholder="Client Full Name…"
                            className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                            Client Email
                          </label>
                          <input
                            value={clientEmail}
                            onChange={(e) => setClientEmail(e.target.value)}
                            placeholder="Client Email Address…"
                            className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                            Client Phone
                          </label>
                          <input
                            value={clientPhone}
                            onChange={(e) => setClientPhone(e.target.value)}
                            placeholder="Phone Number…"
                            className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                            Valid Until
                          </label>
                          <input
                            type="date"
                            value={validUntil}
                            min={indiaToday()}
                            onChange={(e) => setValidUntil(e.target.value)}
                            aria-invalid={!!validUntilError(validUntil)}
                            className="mt-1 w-full h-9 rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white px-2.5 outline-none focus:border-white/20 aria-[invalid=true]:border-rose-500/60"
                          />
                          {validUntilError(validUntil) && (
                            <p className="mt-1 text-[11px] text-rose-400">
                              {validUntilError(validUntil)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Items builder */}
                  <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01.5] p-5 space-y-4">
                    <div className="flex justify-between items-center border-b border-white/5 pb-2">
                      <h3 className="text-[13.5px] font-semibold text-white/90">
                        Line Items & Rates
                      </h3>
                      <button
                        onClick={() =>
                          setItems([
                            ...items,
                            { description: "", quantity: 1, unit: "day", rate: 0, amount: 0 },
                          ])
                        }
                        className="text-[11.5px] text-[#a8bcff] hover:underline flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" /> Add Item
                      </button>
                    </div>

                    <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                      {items.map((item, index) => (
                        <div
                          key={index}
                          className="space-y-2 p-3 rounded-lg border border-white/5 bg-white/[0.01] relative group"
                        >
                          <button
                            onClick={() => {
                              if (items.length > 1) {
                                setItems(items.filter((_, i) => i !== index));
                              }
                            }}
                            className="absolute top-2 right-2 text-white/30 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>

                          <div>
                            <label className="text-[9.5px] uppercase tracking-wider text-white/35">
                              Description
                            </label>
                            <input
                              value={item.description}
                              onChange={(e) => {
                                const newItems = [...items];
                                newItems[index].description = e.target.value;
                                setItems(newItems);
                              }}
                              placeholder="Traditional Video, Drone shots…"
                              className="mt-0.5 w-full h-8 rounded bg-white/[0.02] border border-white/5 text-[12px] text-white px-2 outline-none focus:border-white/10"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9.5px] uppercase tracking-wider text-white/35">
                                Quantity
                              </label>
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[index].quantity = Number(e.target.value);
                                  newItems[index].amount =
                                    newItems[index].quantity * newItems[index].rate;
                                  setItems(newItems);
                                }}
                                className="mt-0.5 w-full h-8 rounded bg-white/[0.02] border border-white/5 text-[12px] text-white px-2 outline-none focus:border-white/10 text-center"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] uppercase tracking-wider text-white/35">
                                Unit
                              </label>
                              <input
                                value={item.unit}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[index].unit = e.target.value;
                                  setItems(newItems);
                                }}
                                placeholder="day, event, pkg…"
                                className="mt-0.5 w-full h-8 rounded bg-white/[0.02] border border-white/5 text-[12px] text-white px-2 outline-none focus:border-white/10 text-center"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] uppercase tracking-wider text-white/35">
                                Rate (₹)
                              </label>
                              <input
                                type="number"
                                value={item.rate}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[index].rate = Number(e.target.value);
                                  newItems[index].amount =
                                    newItems[index].quantity * newItems[index].rate;
                                  setItems(newItems);
                                }}
                                className="mt-0.5 w-full h-8 rounded bg-white/[0.02] border border-white/5 text-[12px] text-white px-2 outline-none focus:border-white/10"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Milestone split */}
                  <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01.5] p-5 space-y-4">
                    <div className="border-b border-white/5 pb-2">
                      <h3 className="text-[13.5px] font-semibold text-white/90">
                        Milestone Payments split
                      </h3>
                    </div>

                    <div className="space-y-3">
                      {milestones.map((m, idx) => (
                        <div key={idx} className="flex items-center gap-3">
                          <span
                            className="text-[12.5px] text-white/70 min-w-0 flex-1 text-left truncate"
                            title={m.name}
                          >
                            {m.name}
                          </span>
                          <div className="relative w-20 flex-shrink-0">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={m.pct}
                              aria-label={`${m.name} percentage`}
                              onChange={(e) => {
                                const val = e.target.value === "" ? "" : Number(e.target.value);
                                setMilestones((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          pct: val,
                                          amount:
                                            Math.round(totalAmount * (Number(val) / 100) * 100) /
                                            100,
                                        }
                                      : row,
                                  ),
                                );
                              }}
                              className="w-full h-8 rounded bg-white/[0.02] border border-white/5 text-[12px] text-white px-2 pr-6 outline-none focus:border-white/10 text-center"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-white/40">
                              %
                            </span>
                          </div>
                          <div className="w-28 shrink-0 text-[12.5px] font-mono text-white/80 text-right tabular-nums">
                            ₹{Number(m.amount || 0).toLocaleString("en-IN")}
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* The split must cover the whole amount: 20/50/40 used to save as a ₹77,000
                        schedule on a ₹70,000 quote (QA 25 Dec, ISSUE-053). */}
                    {(() => {
                      const err = milestonePctError(milestones);
                      const sum = milestones.reduce((t, m) => t + (Number(m.pct) || 0), 0);
                      return (
                        <p
                          className={`text-[11.5px] ${err ? "text-rose-400" : "text-white/40"}`}
                          role={err ? "alert" : undefined}
                        >
                          {err ?? `Adds up to ${sum}% of the total.`}
                        </p>
                      );
                    })()}
                  </div>

                  {/* Terms and notes */}
                  <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.01.5] p-5 space-y-4">
                    <h3 className="text-[13.5px] font-semibold text-white/90 border-b border-white/5 pb-2">
                      Terms & Notes
                    </h3>

                    <div className="space-y-3">
                      <div>
                        <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                          Important Notes
                        </label>
                        <textarea
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Add some personal notes for the couple/client…"
                          rows={2}
                          className="mt-1 w-full rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white p-2.5 outline-none focus:border-white/20 resize-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] uppercase tracking-wider text-white/40">
                          Terms & Conditions
                        </label>
                        <textarea
                          value={terms}
                          onChange={(e) => setTerms(e.target.value)}
                          placeholder="Terms and conditions..."
                          rows={3}
                          className="mt-1 w-full rounded-md bg-white/[0.03] border border-[var(--op-line-strong)] text-[12.5px] text-white p-2.5 outline-none focus:border-white/20 resize-none"
                        />
                      </div>
                    </div>
                  </div>
                </fieldset>

                {/* Outside the locked fieldset, so a signed version can still be closed. */}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    onClick={() => {
                      setActiveTab("list");
                      setEditingProposal(null);
                    }}
                    className="h-9 px-4 rounded-lg border border-white/10 text-white/80 text-[12.5px] hover:bg-white/5 transition"
                  >
                    {locked ? "Close" : "Cancel"}
                  </button>
                  {!locked && (
                    <button
                      onClick={handleSave}
                      disabled={saveMut.isPending}
                      className="h-9 px-4 rounded-lg bg-[var(--op-brand)] hover:opacity-90 text-white text-[12.5px] font-semibold flex items-center gap-1.5 transition"
                    >
                      {saveMut.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}{" "}
                      Save Proposal
                    </button>
                  )}
                </div>
              </div>

              {/* Right Panel: Live Document Preview (4 cols) */}
              <div className="xl:col-span-4 space-y-4 xl:sticky xl:top-24">
                <div className="rounded-xl border border-[var(--op-line-strong)] bg-black/40 backdrop-blur-xl p-6 shadow-2xl relative">
                  <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-medium tracking-tight">
                    <ShieldCheck className="h-3 w-3" /> Live Preview
                  </div>

                  {/* Letterhead Header */}
                  <div className="flex justify-between items-start gap-4 border-b border-white/10 pb-6 mb-6 mt-2">
                    <div>
                      <h4 className="text-[17px] font-bold text-white tracking-tight">
                        {compName}
                      </h4>
                      {compAddress && (
                        <p className="text-[10px] text-white/40 mt-1 max-w-[200px] leading-relaxed truncate">
                          {compAddress}
                        </p>
                      )}
                      {compGstin && (
                        <p className="text-[9.5px] text-white/30 mt-0.5">GSTIN: {compGstin}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <h5 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--op-brand)]">
                        Proposal
                      </h5>
                      <p className="text-[9.5px] text-white/40 mt-1">
                        Date: {formatDisplayDate(editingProposal?.created_at ?? new Date())}
                      </p>
                      {validUntil && (
                        <p className="text-[9.5px] text-white/40 mt-0.5">
                          Valid till: {formatDisplayDate(validUntil)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Client Info */}
                  <div className="mb-6 space-y-1">
                    <span className="text-[9.5px] uppercase tracking-wider text-white/45">
                      PREPARED FOR
                    </span>
                    <h5 className="text-[13px] font-bold text-white">
                      {clientName || "Client Name"}
                    </h5>
                    <p className="text-[10.5px] text-white/40">
                      {clientEmail || "client@email.com"}
                    </p>
                    {clientPhone && <p className="text-[10.5px] text-white/40">{clientPhone}</p>}
                  </div>

                  {/* Line Items Table */}
                  <div className="space-y-2 mb-6">
                    <span className="text-[9.5px] uppercase tracking-wider text-white/45 block mb-1">
                      PROPOSAL ESTIMATE ITEMS
                    </span>
                    <div className="border border-white/5 rounded-lg overflow-hidden bg-white/[0.01]">
                      {items.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex justify-between items-center gap-4 px-3 py-2 border-b border-white/5 last:border-b-0"
                        >
                          <div className="min-w-0">
                            <p className="text-[11.5px] text-white/90 font-medium truncate">
                              {item.description || "Line Item Description"}
                            </p>
                            <p className="text-[10px] text-white/40 mt-0.5">
                              {item.quantity} {item.unit} @ ₹{item.rate.toLocaleString("en-IN")}
                            </p>
                          </div>
                          <span className="text-[11.5px] text-white/90 font-mono tabular-nums">
                            ₹{(item.rate * item.quantity || 0).toLocaleString("en-IN")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="space-y-1.5 border-t border-white/10 pt-4 mb-6">
                    <div className="flex justify-between text-[11.5px] text-white/50">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        ₹{subtotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                    {gstEnabled && (
                      <div className="flex justify-between text-[11.5px] text-white/50">
                        <span>GST ({gstRate}%)</span>
                        <span className="font-mono tabular-nums">
                          ₹{gstAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[13.5px] font-bold text-white pt-1">
                      <span>Grand Total</span>
                      <span className="font-mono text-[#a8bcff] tabular-nums">
                        ₹{totalAmount.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  {/* Milestones Preview */}
                  <div className="space-y-2 mb-6 border-t border-white/10 pt-4">
                    <span className="text-[9.5px] uppercase tracking-wider text-white/45 block mb-1">
                      PAYMENT SCHEDULE
                    </span>
                    <div className="space-y-1.5">
                      {milestones.map((m, idx) => (
                        <div key={idx} className="flex justify-between text-[11px] text-white/60">
                          <span>
                            {m.name} ({m.pct}%)
                          </span>
                          <span className="font-mono tabular-nums">
                            ₹{Number(m.amount || 0).toLocaleString("en-IN")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Terms & Notes */}
                  {(notes || terms) && (
                    <div className="space-y-3 border-t border-white/10 pt-4">
                      {notes && (
                        <div>
                          <span className="text-[9px] uppercase tracking-wider text-white/35 block">
                            Notes
                          </span>
                          <p className="text-[10px] text-white/50 leading-relaxed mt-0.5">
                            {notes}
                          </p>
                        </div>
                      )}
                      {terms && (
                        <div>
                          <span className="text-[9px] uppercase tracking-wider text-white/35 block">
                            Terms & Conditions
                          </span>
                          <p className="text-[10px] text-white/40 leading-relaxed mt-0.5 whitespace-pre-line">
                            {terms}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

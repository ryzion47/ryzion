import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  X,
  Loader2,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  FileText,
  ShieldCheck,
  TrendingUp,
  Clock,
  Check,
  Calendar,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";
import { getClientPaymentDetails, updateProposalMilestones } from "@/lib/proposals.functions";
import { useModalA11y } from "@/hooks/use-modal-a11y";
import { proposalPaymentState } from "@/lib/project-plan";

type PaymentModalProps = {
  isOpen: boolean;
  onClose: () => void;
  leadId?: string | null;
  clientId?: string | null;
  readOnly?: boolean;
  onSuccess?: () => void;
};

export function PaymentModal({
  isOpen,
  onClose,
  leadId,
  clientId,
  readOnly = false,
  onSuccess,
}: PaymentModalProps) {
  const getDetailsFn = useServerFn(getClientPaymentDetails);
  const updateMilestonesFn = useServerFn(updateProposalMilestones);
  const qc = useQueryClient();

  // Query details
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["client-payment-details", leadId, clientId],
    queryFn: () => getDetailsFn({ data: { leadId, clientId } }),
    enabled: isOpen && (!!leadId || !!clientId),
  });

  const proposal = data?.proposal;
  const lead = data?.lead;
  const clientEmail = data?.clientEmail;

  // Local state for tracking edits
  const [milestones, setMilestones] = useState<any[]>([]);
  const [isFeaturesUnlocked, setIsFeaturesUnlocked] = useState(false);
  const [flatBudget, setFlatBudget] = useState(0);
  const [flatReceived, setFlatReceived] = useState(0);
  const [showCredentials, setShowCredentials] = useState(false);

  // Initialize state when data loads
  useEffect(() => {
    if (lead) {
      setIsFeaturesUnlocked(lead.is_features_unlocked || false);
      setFlatBudget(lead.budget_amount || 0);
    }
    if (proposal && proposal.milestones) {
      // Map milestones with local received amount inputs
      const mapped = proposal.milestones.map((m: any) => ({
        name: m.name,
        pct: m.pct,
        amount: m.amount || 0,
        amount_received: m.amount_received || (m.paid ? m.amount : 0),
        paid: m.paid || false,
        paid_at: m.paid_at || null,
      }));
      setMilestones(mapped);
    } else {
      setMilestones([]);
    }
  }, [proposal, lead, isOpen]);

  // Calculations
  const summary = useMemo(() => {
    if (proposal) {
      const total = proposal.total_amount || 0;
      const received = milestones.reduce((sum, m) => sum + (Number(m.amount_received) || 0), 0);
      const balance = total - received;
      return { total, received, balance };
    } else {
      const total = flatBudget;
      const received = flatReceived;
      const balance = total - received;
      return { total, received, balance };
    }
  }, [proposal, milestones, flatBudget, flatReceived]);

  // Mutation
  const saveMut = useMutation({
    mutationFn: async () => {
      await updateMilestonesFn({
        data: {
          proposalId: proposal?.id || null,
          leadId: lead?.id || leadId!,
          milestones: milestones,
          isFeaturesUnlocked: isFeaturesUnlocked,
          clientId: lead?.client_user_id || clientId || null,
        },
      });
    },
    // The Clients row changes the moment Save is pressed instead of ~5 s later, after the list
    // reloads (QA 26 Dec, ISSUE-089). Put back if the save fails.
    onMutate: async () => {
      const key = ["admin-clients"];
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData(key);
      const payment = proposal
        ? proposalPaymentState({ total_amount: proposal.total_amount, milestones })
        : null;
      const rowLead = lead?.id || leadId;
      const rowClient = lead?.client_user_id || clientId;
      qc.setQueryData(key, (prev: unknown) =>
        Array.isArray(prev)
          ? prev.map((c: { id?: string; leadId?: string | null }) =>
              (rowClient && c.id === rowClient) || (rowLead && c.leadId === rowLead)
                ? { ...c, isFeaturesUnlocked, ...(payment ? { payment } : {}) }
                : c,
            )
          : prev,
      );
      return { before };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-payment-details"] });
      qc.invalidateQueries({ queryKey: ["crm-members"] });
      qc.invalidateQueries({ queryKey: ["invitation-account"] });
      toast.success("Payment records saved successfully!");
      if (onSuccess) onSuccess();
      onClose();
    },
    onError: (err: any, _v, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(["admin-clients"], ctx.before);
      toast.error(err.message || "Failed to save payment status.");
    },
  });

  const handleMilestoneAmtChange = (idx: number, val: number) => {
    const updated = [...milestones];
    const item = { ...updated[idx] };
    item.amount_received = Math.min(val, item.amount);
    // Auto toggle paid check if received matches total amount
    item.paid = item.amount_received >= item.amount;
    if (item.paid && !item.paid_at) {
      item.paid_at = new Date().toISOString();
    } else if (!item.paid) {
      item.paid_at = null;
    }
    updated[idx] = item;
    setMilestones(updated);

    // Auto unlock features if booking advance (milestone 0) is fully paid
    if (idx === 0 && item.paid) {
      setIsFeaturesUnlocked(true);
    }
  };

  const handleMilestonePaidChange = (idx: number, checked: boolean) => {
    const updated = [...milestones];
    const item = { ...updated[idx] };
    item.paid = checked;
    item.amount_received = checked ? item.amount : 0;
    item.paid_at = checked ? new Date().toISOString() : null;
    updated[idx] = item;
    setMilestones(updated);

    // Auto unlock features if booking advance (milestone 0) is fully paid
    if (idx === 0 && checked) {
      setIsFeaturesUnlocked(true);
    }
  };

  // Escape closes, focus moves in, announced as a dialog (QA 25 Dec, ISSUE-059).
  const { ref: dialogRef, dialogProps } = useModalA11y<HTMLDivElement>(isOpen, onClose, {
    labelledBy: "payment-modal-title",
    focusFirstField: false,
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        ref={dialogRef}
        {...dialogProps}
        className="relative w-full max-w-xl rounded-2xl border border-white/10 bg-[#0c0c0e] text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh] outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/5 px-6 py-4">
          <div>
            <h3
              id="payment-modal-title"
              className="text-[16px] font-bold text-white flex items-center gap-2"
            >
              <ShieldCheck className="h-4.5 w-4.5 text-[var(--op-brand)]" />
              {readOnly ? "Payment Status & Schedule" : "Record Client Payments"}
            </h3>
            <p className="text-[11px] text-white/40 mt-0.5">
              {lead?.couple_name || "Client Details"} · {lead?.contact_email || "No Email"}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 hover:bg-white/5 text-white/50 hover:text-white transition"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Client Metadata block */}
        {lead && (
          <div className="bg-white/[0.02] border-b border-white/5 px-6 py-3 flex justify-between items-center text-[11px] text-white/50">
            <div>
              <span className="text-white/30 mr-1.5 font-light">Client:</span>
              <span className="text-white/80 font-medium">{lead.couple_name}</span>
            </div>
            {lead.wedding_date && (
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-white/30" />
                <span className="text-white/80 font-medium">
                  {new Date(lead.wedding_date).toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="h-7 w-7 text-white/20 animate-spin" />
              <span className="text-[12px] text-white/40">Loading payment schedules…</span>
            </div>
          ) : (
            <>
              {/* Financial Dashboard Summary */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="text-[9px] uppercase tracking-wider text-white/40 block">
                    Total Contract
                  </span>
                  <span className="text-[15px] font-bold text-white font-mono block mt-1">
                    ₹{summary.total.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-500/10 bg-emerald-500/5 p-4 text-center">
                  <span className="text-[9px] uppercase tracking-wider text-emerald-400 font-semibold block">
                    Total Received
                  </span>
                  <span className="text-[15px] font-bold text-emerald-400 font-mono block mt-1">
                    ₹{summary.received.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 text-center">
                  <span className="text-[9px] uppercase tracking-wider text-white/40 block">
                    Balance Due
                  </span>
                  <span className="text-[15px] font-bold text-[#a3b8ff] font-mono block mt-1">
                    ₹{summary.balance.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {proposal ? (
                /* Proposal Milestones Split Layout */
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50 flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" /> {proposal.title} (Milestones)
                    </span>
                    <span className="text-[10px] text-emerald-400 capitalize bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/10">
                      {proposal.status}
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {milestones.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-4 transition-all ${
                          m.paid
                            ? "border-emerald-500/10 bg-emerald-500/[0.01]"
                            : "border-white/5 bg-white/[0.01]"
                        }`}
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="text-[13px] font-bold text-white block">{m.name}</span>
                            <span className="text-[11px] text-white/40 mt-0.5 block">
                              Split: {m.pct}% of total · Max ₹{m.amount.toLocaleString("en-IN")}
                            </span>
                          </div>

                          {readOnly ? (
                            m.paid ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                                <Check className="h-3.5 w-3.5" /> Fully Paid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/40 bg-white/5 border border-white/5 px-2.5 py-0.5 rounded-full">
                                <Clock className="h-3.5 w-3.5" /> Pending (₹
                                {(m.amount - m.amount_received).toLocaleString("en-IN")} due)
                              </span>
                            )
                          ) : (
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={m.paid}
                                onChange={(e) => handleMilestonePaidChange(idx, e.target.checked)}
                                className="rounded border-white/10 bg-white/5 text-emerald-500 focus:ring-emerald-500 h-4 w-4"
                              />
                              <span className="text-[11px] text-white/60 select-none">
                                Mark Paid
                              </span>
                            </label>
                          )}
                        </div>

                        {/* Amount Received Input */}
                        <div className="mt-3.5 pt-3.5 border-t border-white/5 flex items-center justify-between gap-4">
                          <span className="text-[11px] text-white/40">Amount Received:</span>
                          {readOnly ? (
                            <span className="text-[12.5px] font-bold text-white font-mono">
                              ₹{(m.amount_received || 0).toLocaleString("en-IN")}
                            </span>
                          ) : (
                            <div className="relative max-w-[160px] flex-1">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-white/40 font-mono">
                                ₹
                              </span>
                              <input
                                type="number"
                                value={m.amount_received}
                                onChange={(e) =>
                                  handleMilestoneAmtChange(idx, Number(e.target.value))
                                }
                                max={m.amount}
                                className="w-full h-8 bg-white/[0.03] border border-white/10 rounded-lg text-[12.5px] text-white pl-6 pr-2 outline-none font-mono focus:border-white/20"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* Fallback Client Lead Flow (No Active Proposal) */
                <div className="space-y-4 rounded-xl border border-yellow-500/10 bg-yellow-500/[0.01] p-4">
                  <div className="flex gap-2.5 items-start">
                    <AlertCircle className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-[12.5px] font-bold text-white">
                        No active proposal initialized
                      </h4>
                      <p className="text-[11px] text-white/50 leading-relaxed mt-1">
                        We did not find an accepted quotation proposal for this client. You can
                        record flat contracts and received deposits below.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3.5 pt-3 border-t border-white/5">
                    <div className="flex justify-between items-center gap-4">
                      <span className="text-[12px] text-white/60">Total Contract Value:</span>
                      {readOnly ? (
                        <span className="text-[13px] font-bold text-white font-mono">
                          ₹{flatBudget.toLocaleString("en-IN")}
                        </span>
                      ) : (
                        <div className="relative max-w-[180px]">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-white/40 font-mono">
                            ₹
                          </span>
                          <input
                            type="number"
                            value={flatBudget}
                            onChange={(e) => setFlatBudget(Number(e.target.value))}
                            className="w-full h-8 bg-white/[0.03] border border-white/10 rounded-lg text-[12.5px] text-white pl-6 pr-2 outline-none font-mono focus:border-white/20"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center gap-4">
                      <span className="text-[12px] text-white/60">Total Amount Received:</span>
                      {readOnly ? (
                        <span className="text-[13px] font-bold text-white font-mono">
                          ₹{flatReceived.toLocaleString("en-IN")}
                        </span>
                      ) : (
                        <div className="relative max-w-[180px]">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-white/40 font-mono">
                            ₹
                          </span>
                          <input
                            type="number"
                            value={flatReceived}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setFlatReceived(val);
                              // Auto unlock portal features if they have paid the deposit
                              if (val > 0) setIsFeaturesUnlocked(true);
                            }}
                            className="w-full h-8 bg-white/[0.03] border border-white/10 rounded-lg text-[12.5px] text-white pl-6 pr-2 outline-none font-mono focus:border-white/20"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Portal Access Control Privileges */}
              <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-[13px] font-bold text-white block">
                      Client Portal Checklist Access
                    </span>
                    <span className="text-[11px] text-white/40 mt-0.5 block leading-normal">
                      Toggle to unlock checklist website configurations for this couple.
                    </span>
                  </div>
                  {readOnly ? (
                    isFeaturesUnlocked ? (
                      <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 uppercase">
                        Unlocked
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 uppercase">
                        Locked
                      </span>
                    )
                  ) : (
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isFeaturesUnlocked}
                        onChange={(e) => setIsFeaturesUnlocked(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500" />
                    </label>
                  )}
                </div>
              </div>

              {/* Client Access Credentials */}
              {clientEmail && !readOnly && (
                <div className="rounded-xl border border-white/5 bg-white/[0.01] p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                      <div>
                        <span className="text-[13px] font-bold text-white block">
                          Client Portal Login
                        </span>
                        <span className="text-[11px] text-white/40 mt-0.5 block leading-normal">
                          Share these credentials with the client to access their portal.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCredentials(!showCredentials)}
                      className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 transition font-semibold"
                    >
                      {showCredentials ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {showCredentials ? "Hide" : "Show"}
                    </button>
                  </div>

                  {showCredentials && (
                    <div className="space-y-2 bg-white/[0.02] rounded-lg p-3 border border-white/5">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-white/40 uppercase tracking-wider font-medium block">
                            Email
                          </span>
                          <span className="text-[13px] text-white font-mono mt-0.5 block">
                            {clientEmail}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(clientEmail);
                            toast.success("Email copied!");
                          }}
                          className="h-7 w-7 flex items-center justify-center rounded-md border border-white/10 hover:bg-white/5 transition"
                        >
                          <Copy className="h-3 w-3 text-white/60" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-white/40 uppercase tracking-wider font-medium block">
                            Default Password
                          </span>
                          <span className="text-[13px] text-white font-mono mt-0.5 block">
                            Client@ryzion
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(
                              `Email: ${clientEmail}\nPassword: Client@ryzion`,
                            );
                            toast.success("Credentials copied!");
                          }}
                          className="h-7 w-7 flex items-center justify-center rounded-md border border-white/10 hover:bg-white/5 transition"
                        >
                          <Copy className="h-3 w-3 text-white/60" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {!readOnly && (
          <div className="border-t border-white/5 bg-white/[0.01] px-6 py-4 flex justify-end gap-3 shrink-0">
            <button
              onClick={onClose}
              disabled={saveMut.isPending}
              className="h-9 px-4 rounded-lg border border-white/10 text-white/80 text-[12px] font-semibold transition hover:bg-white/5 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={() => saveMut.mutate()}
              disabled={saveMut.isPending || isLoading}
              className="h-9 px-4 rounded-lg bg-[var(--op-brand)] text-white text-[12px] font-bold flex items-center justify-center gap-1.5 transition hover:opacity-90 disabled:opacity-50"
            >
              {saveMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Payment Records
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

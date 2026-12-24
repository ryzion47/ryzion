import * as React from "react";
import { useState } from "react";
import {
  deriveGstRate,
  placeOfSupplyLabel,
  readInvoiceTaxMeta,
  splitGst,
  stateCodeFromGstin,
} from "@/lib/gst";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getInvoiceWithPayments,
  sendInvoiceEmail,
  deletePayment,
  type Invoice,
  type Payment,
} from "@/lib/finance.functions";
import { useConfirm } from "@/components/ui/confirm";
import { downloadInvoicePdf } from "@/lib/documents.functions";
import {
  Loader2,
  Printer,
  ArrowLeft,
  Send,
  Share2,
  Copy,
  Check,
  CheckCircle2,
  Sparkles,
  X,
  FileText,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app/finance/invoices/$invoiceId")({
  head: () => ({ meta: [{ title: "Invoice & Receipt · Ryzion OS" }] }),
  component: PrintableInvoicePage,
});

function PrintableInvoicePage() {
  const { invoiceId } = Route.useParams();
  const getInvoiceFn = useServerFn(getInvoiceWithPayments);
  const sendEmailFn = useServerFn(sendInvoiceEmail);
  const downloadPdfFn = useServerFn(downloadInvoicePdf);
  const deletePaymentFn = useServerFn(deletePayment);
  const confirm = useConfirm();
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [showSendModal, setShowSendModal] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["invoice-print", invoiceId],
    queryFn: () => getInvoiceFn({ data: { invoiceId } }),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-white/50 text-sm gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-white/40" />
        Loading Invoice...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center text-white/50 p-6">
        <div className="text-rose-400 font-semibold text-lg mb-2">Failed to load invoice</div>
        <div className="text-xs text-white/30 mb-6">{error?.message || "Invoice not found"}</div>
        <a
          href="/app/finance"
          className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-xs text-white/70 hover:bg-white/10 hover:text-white transition"
        >
          Back to Finance
        </a>
      </div>
    );
  }

  const { invoice, payments, studioName, studioGstin, userPlan = "creator", projectName } = data;

  const totalInvoiceAmount = Number(
    invoice.total_amount || Number(invoice.amount) + Number(invoice.tax_amount),
  );
  const totalPaid = payments.reduce((sum: number, p: Payment) => sum + Number(p.amount), 0);
  const balanceDue = Math.max(0, totalInvoiceAmount - totalPaid);
  const isStudio = userPlan === "studio";

  const gstRatePct = deriveGstRate(Number(invoice.amount), Number(invoice.tax_amount));
  // Tax-invoice details: client GSTIN, place of supply, SAC, and the tax split into
  // CGST + SGST (same state) or IGST (another state). It used to be one "Output GST" line
  // (QA 24 Dec run 2, ISSUE-044).
  const taxMeta = readInvoiceTaxMeta((invoice as any).metadata);
  const placeOfSupply = taxMeta.place_of_supply || stateCodeFromGstin(studioGstin);
  const gstLines = splitGst({
    taxAmount: Number(invoice.tax_amount),
    ratePct: gstRatePct,
    studioGstin,
    placeOfSupply,
  }).lines;

  const handlePrint = () => {
    window.print();
  };

  // A payment recorded by mistake can be taken off here, not only from the short-lived Undo
  // toast (QA 25 Dec, ISSUE-067). Project-plan payments are managed on the project instead.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const canRemove = (p: Payment) => UUID.test(String(invoice.id)) && UUID.test(String(p.id));
  const removePayment = async (p: Payment) => {
    const amount = `₹${Number(p.amount).toLocaleString("en-IN")}`;
    const ok = await confirm({
      title: `Remove the ${amount} payment?`,
      description: `It comes off ${invoice.number} and the balance goes back up. Record it again if it was right.`,
      confirmLabel: "Remove payment",
      destructive: true,
    });
    if (!ok) return;
    setRemovingId(p.id);
    try {
      await deletePaymentFn({ data: { paymentId: p.id } });
      toast.success("Payment removed");
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove the payment");
    } finally {
      setRemovingId(null);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const res = await downloadPdfFn({ data: { invoiceId } });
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
      toast.success(
        res.stored ? "Invoice PDF downloaded & saved to storage" : "Invoice PDF downloaded",
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate PDF");
    } finally {
      setDownloading(false);
    }
  };

  // This page is behind the studio login, so its own URL is useless to a couple. Share the
  // project's client portal instead, opened on Payments (QA 24 Dec, ISSUE-021). An invoice with
  // no project has no client-facing page: the studio shares the PDF.
  const clientLink = invoice.project_id
    ? `${window.location.origin}/client/${invoice.project_id}?tab=payments`
    : null;

  const handleCopyLink = () => {
    if (!clientLink) {
      toast.error(
        "This invoice isn't linked to a project, so there's no client page. Download the PDF to share it.",
      );
      return;
    }
    navigator.clipboard.writeText(clientLink);
    setCopied(true);
    toast.success("Client link copied. They'll need the project PIN to open it.");
    setTimeout(() => setCopied(false), 2500);
  };

  const handleWhatsAppShare = () => {
    if (!clientLink) {
      toast.error(
        "This invoice isn't linked to a project, so there's no client page. Download the PDF to share it.",
      );
      return;
    }
    const amountLine =
      balanceDue > 0
        ? `Total ₹${totalInvoiceAmount.toLocaleString("en-IN")}, balance due ₹${balanceDue.toLocaleString("en-IN")}.`
        : `Total ₹${totalInvoiceAmount.toLocaleString("en-IN")}, fully paid. Thank you!`;
    const text = `Hello ${invoice.client_name}, here is your invoice ${invoice.number} from ${studioName}. ${amountLine}\nView it in your client portal (use your project PIN):\n${clientLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) return;
    setSending(true);
    try {
      const res = await sendEmailFn({
        data: {
          invoiceId,
          clientEmail: recipientEmail.trim(),
        },
      });
      if (res.success) {
        toast.success(res.message);
        setShowSendModal(false);
        refetch();
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to dispatch email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-white py-10 px-4 sm:px-6 lg:px-8 print:bg-white print:text-black print:py-0 print:px-0">
      {/* CSS Print Styles */}
      <style>{`
        @media print {
          body, html {
            background-color: white !important;
            color: black !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .print-card {
            border: none !important;
            background: transparent !important;
            box-shadow: none !important;
            padding: 0 !important;
            max-width: 100% !important;
          }
          .text-white {
            color: black !important;
          }
          .text-white\\/40, .text-white\\/50, .text-white\\/60, .text-white\\/70, .text-white\\/80, .text-white\\/90 {
            color: #374151 !important;
          }
          .bg-white\\/\\[0\\.02\\] {
            background-color: #f9fafb !important;
          }
          .border-white\\/10, .border-white\\/5 {
            border-color: #e5e7eb !important;
          }
        }
      `}</style>

      {/* Action Bar (Hidden on print) */}
      <div className="max-w-3xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-3 no-print">
        <a
          href="/app/finance"
          className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Finance
        </a>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70 hover:bg-white/10 hover:text-white transition"
            title="Copy the client portal link"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy Link"}
          </button>

          <button
            onClick={handleWhatsAppShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/20 transition"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share WhatsApp
          </button>

          <button
            onClick={() => setShowSendModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 py-2 text-xs text-indigo-200 hover:bg-indigo-500/25 transition"
          >
            <Send className="h-3.5 w-3.5" />
            {isStudio ? "Send to Client" : "Send Invoice"}
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70 hover:bg-white/10 hover:text-white transition"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90 transition shadow-lg disabled:opacity-60"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            Download PDF
          </button>
        </div>
      </div>

      {/* Invoice Sheet */}
      <div className="max-w-3xl mx-auto rounded-3xl border border-white/10 bg-white/[0.02] p-8 shadow-xl print-card print:border-none print:shadow-none">
        {/* Header Block */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-white/10 pb-8 mb-8">
          <div>
            <div className="h-8 flex items-center font-bold text-lg tracking-tight text-[#a8bcff] print:text-black">
              {studioName}
            </div>
            {studioGstin && (
              <p className="text-xs text-white/40 mt-1 font-mono print:text-gray-600">
                GSTIN {studioGstin}
              </p>
            )}
          </div>
          <div className="sm:text-right">
            <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 print:border-black print:text-black mb-2">
              {totalPaid > 0 && balanceDue === 0
                ? "Paid Tax Invoice & Receipt"
                : totalPaid > 0
                  ? "Milestone Invoice & Receipt"
                  : "Tax Invoice"}
            </div>
            <h1 className="text-2xl font-bold tracking-tight uppercase text-white/90 print:text-black">
              {invoice.number}
            </h1>
            {projectName && (
              <p className="text-xs text-white/50 mt-1 print:text-gray-600 font-medium">
                Project: {projectName}
              </p>
            )}
          </div>
        </div>

        {/* Hero Paid Amount Banner */}
        {totalPaid > 0 && (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 mb-8 flex flex-col sm:flex-row items-center justify-between gap-4 print:bg-gray-50 print:border-gray-200">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center print:text-black">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-emerald-400 font-bold print:text-gray-600">
                  {/* Recorded by the studio, not verified by anyone: say what it is (ISSUE-067). */}
                  Payment recorded
                </div>
                <div className="text-sm text-white/90 font-medium print:text-black">
                  Amount Paid:{" "}
                  <strong className="text-emerald-300 font-mono print:text-black">
                    ₹{totalPaid.toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-white/40 uppercase tracking-widest print:text-gray-500">
                Remaining Balance
              </div>
              <div className="text-sm font-bold font-mono text-amber-300 print:text-black">
                ₹{balanceDue.toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        )}

        {/* Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 mb-8 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-2 print:text-gray-500">
              Billed To
            </div>
            <div className="font-semibold text-sm text-white/90 print:text-black">
              {invoice.client_name}
            </div>
            {taxMeta.client_gstin && (
              <div className="mt-1 font-mono text-white/50 print:text-gray-600">
                GSTIN {taxMeta.client_gstin}
              </div>
            )}
          </div>
          <div className="sm:text-right">
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-2 print:text-gray-500">
              Invoice Details
            </div>
            <div className="space-y-1">
              <div>
                <span className="text-white/45 print:text-gray-500">Issued:</span>{" "}
                <span className="font-medium text-white/80 print:text-black">
                  {invoice.issued_at && !isNaN(new Date(invoice.issued_at).getTime())
                    ? new Date(invoice.issued_at).toLocaleDateString("en-IN", {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "—"}
                </span>
              </div>
              {placeOfSupplyLabel(placeOfSupply) && (
                <div>
                  <span className="text-white/45 print:text-gray-500">Place of supply:</span>{" "}
                  <span className="font-medium text-white/80 print:text-black">
                    {placeOfSupplyLabel(placeOfSupply)}
                  </span>
                </div>
              )}
              <div>
                <span className="text-white/45 print:text-gray-500">Due Date:</span>{" "}
                <span className="font-medium text-white/80 print:text-black">
                  {invoice.due_date && !isNaN(new Date(invoice.due_date).getTime())
                    ? new Date(invoice.due_date).toLocaleDateString("en-IN", {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })
                    : invoice.due_date || "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Pricing Summary table */}
        <table className="w-full text-xs text-left mb-8">
          <thead>
            <tr className="border-b border-white/10 text-white/40 font-semibold uppercase tracking-wider text-[9px] print:text-gray-500">
              <th className="pb-3">Description</th>
              <th className="pb-3">SAC</th>
              <th className="pb-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            <tr className="text-white/80 print:text-black">
              <td className="py-4 font-medium">
                Professional Photography & Event Management Services
                {projectName && (
                  <span className="block text-[11px] text-white/40 print:text-gray-500 mt-0.5">
                    {projectName}
                  </span>
                )}
              </td>
              <td className="py-4 font-mono text-white/60 print:text-gray-600">
                {taxMeta.sac || "—"}
              </td>
              <td className="py-4 text-right font-mono font-medium">
                ₹{Number(invoice.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </td>
            </tr>
            {gstLines.map((line) => (
              <tr key={line.label} className="text-white/50 print:text-gray-600">
                <td colSpan={2} className="py-3 text-right pr-4">
                  {line.label}
                </td>
                <td className="py-3 text-right font-mono">
                  ₹{line.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
            <tr className="font-semibold text-white/95 text-sm print:text-black">
              <td colSpan={2} className="py-4 text-right pr-4">
                Total Contract Value
              </td>
              <td className="py-4 text-right font-mono">
                ₹{totalInvoiceAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Transaction History Block */}
        <div className="mb-8 border-t border-white/10 pt-6">
          <h2 className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-4 print:text-gray-500">
            Recorded Payments & Receipts
          </h2>
          {payments.length === 0 ? (
            <div className="text-xs text-white/40 print:text-gray-500 italic">
              No payments recorded for this invoice yet.
            </div>
          ) : (
            <div className="space-y-3">
              {payments.map((p: Payment) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs rounded-xl bg-white/[0.01] border border-white/5 p-3 print:bg-gray-50 print:border-gray-200"
                >
                  <div>
                    <div className="font-semibold capitalize text-white/80 print:text-black flex items-center gap-2">
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                      {p.method.replace("razorpay_", "").replace("_", " ")} Payment
                    </div>
                    {p.reference && (
                      <div className="text-[10px] text-white/40 mt-0.5 print:text-gray-500 font-mono">
                        Ref: {p.reference}
                      </div>
                    )}
                    <div className="text-[9px] text-white/30 mt-1 print:text-gray-400">
                      Received Date:{" "}
                      {p.received_at && !isNaN(new Date(p.received_at).getTime())
                        ? new Date(p.received_at).toLocaleDateString("en-IN")
                        : "Recent"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="font-semibold text-emerald-400 font-mono text-sm print:text-emerald-700">
                      + ₹{Number(p.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                    {canRemove(p) && (
                      <button
                        type="button"
                        onClick={() => void removePayment(p)}
                        disabled={removingId === p.id}
                        aria-label={`Remove the ₹${Number(p.amount).toLocaleString("en-IN")} payment`}
                        title="Remove this payment"
                        className="rounded-lg p-1.5 text-white/30 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50 print:hidden"
                      >
                        {removingId === p.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Balance Outstanding Card */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.01] p-5 flex flex-col sm:flex-row justify-between items-center gap-4 mb-8 print:bg-gray-50 print:border-gray-200">
          <div>
            <div className="text-[9px] uppercase tracking-widest text-white/40 font-semibold print:text-gray-500">
              Outstanding Balance
            </div>
            <p className="text-[10px] text-white/30 mt-1 print:text-gray-400">
              Total Contract Value (₹{totalInvoiceAmount.toLocaleString("en-IN")}) minus Payments
              Paid (₹{totalPaid.toLocaleString("en-IN")})
            </p>
          </div>
          <div className="text-right">
            <div
              className={`text-2xl font-bold font-mono ${balanceDue > 0 ? "text-amber-400 print:text-amber-600" : "text-emerald-400 print:text-emerald-600"}`}
            >
              ₹{balanceDue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </div>
            {balanceDue === 0 && (
              <span className="text-[10px] font-semibold text-emerald-400/80 uppercase tracking-wider block mt-1 print:text-emerald-600">
                Fully Paid & Settled
              </span>
            )}
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="border-t border-white/10 pt-6 text-xs text-white/40 print:text-gray-500">
            <div className="font-semibold uppercase tracking-wider text-[9px] mb-1 print:text-gray-400">
              Invoice Notes & Terms
            </div>
            <p className="leading-relaxed whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}

        <div className="border-t border-white/10 pt-8 mt-12 text-center text-[10px] text-white/30 print:text-gray-400 print:border-gray-200">
          Thank you for choosing {studioName}. For any billing queries, please contact your studio
          manager.
        </div>
      </div>

      {/* Send Invoice Modal */}
      {showSendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 no-print">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-neutral-900 p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <Send className="h-4 w-4 text-indigo-400" />
                <h3 className="text-base font-semibold text-white">Send Invoice to Client</h3>
              </div>
              <button
                onClick={() => setShowSendModal(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isStudio ? (
              <form onSubmit={handleSendEmail} className="space-y-4">
                <p className="text-xs text-white/60">
                  Enter the client's email address. An official invoice and payment receipt summary
                  will be dispatched instantly.
                </p>
                <div>
                  <label className="block text-xs text-white/50 mb-1">Client Email Address</label>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
                    placeholder="client@example.com"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSendModal(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending || !recipientEmail.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Send Invoice Now
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs text-white/80">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-300 mb-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    Creator Plan Sharing
                  </div>
                  On the <strong>Creator Plan</strong>, you can download the print-ready PDF or copy
                  your client's unique invoice link to share directly via WhatsApp or email.
                </div>

                <div className="space-y-2">
                  <button
                    onClick={() => {
                      handleWhatsAppShare();
                      setShowSendModal(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                  >
                    <Share2 className="h-4 w-4" /> Share on WhatsApp
                  </button>

                  <button
                    onClick={() => {
                      handleCopyLink();
                      setShowSendModal(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white transition"
                  >
                    <Copy className="h-4 w-4" /> Copy Invoice Link
                  </button>
                </div>

                <p className="text-[11px] text-white/40 text-center">
                  Automated 1-click email dispatch is available on the <strong>Studio Plan</strong>.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

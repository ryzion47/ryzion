import * as React from "react";
import { deriveGstRate } from "@/lib/gst";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getInvoiceWithPayments, type Invoice, type Payment } from "@/lib/finance.functions";
import { Loader2, Printer, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/app/finance/invoices/$invoiceId")({
  head: () => ({ meta: [{ title: "Print Invoice · Ryzion OS" }] }),
  component: PrintableInvoicePage,
});

function PrintableInvoicePage() {
  const { invoiceId } = Route.useParams();
  const getInvoiceFn = useServerFn(getInvoiceWithPayments);

  const { data, isLoading, error } = useQuery({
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

  const { invoice, payments, studioName } = data;

  const totalInvoiceAmount = Number(invoice.amount) + Number(invoice.tax_amount);
  const totalPaid = payments.reduce((sum: number, p: Payment) => sum + Number(p.amount), 0);
  const balanceDue = Math.max(0, totalInvoiceAmount - totalPaid);

  // `invoices` stores the tax as an amount, not a rate, so the printed rate is derived from
  // what was actually charged rather than asserted. The label used to read a flat "18%" even
  // when tax_amount said otherwise — on a zero-tax invoice it claimed 18% on ₹0.00.
  const gstRatePct = deriveGstRate(Number(invoice.amount), Number(invoice.tax_amount));

  const handlePrint = () => {
    window.print();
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
          .text-white\\/40, .text-white\\/50, .text-white\\/60 {
            color: #4b5563 !important;
          }
          .bg-white\\/\\[0\\.02\\] {
            background-color: #f3f4f6 !important;
          }
          .border-white\\/10 {
            border-color: #e5e7eb !important;
          }
        }
      `}</style>

      {/* Action Bar (Hidden on print) */}
      <div className="max-w-3xl mx-auto mb-6 flex items-center justify-between no-print">
        <a
          href="/app/client-portal"
          className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Clients
        </a>
        <button
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90 transition shadow-lg"
        >
          <Printer className="h-4 w-4" />
          Print / Download PDF
        </button>
      </div>

      {/* Invoice Sheet */}
      <div className="max-w-3xl mx-auto rounded-3xl border border-white/10 bg-white/[0.02] p-8 shadow-xl print-card print:border-none print:shadow-none">
        {/* Header Block */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-white/10 pb-8 mb-8">
          <div>
            <div className="h-8 flex items-center font-bold text-lg tracking-tight text-[#a8bcff] print:text-black">
              {studioName}
            </div>
            <p className="text-xs text-white/40 mt-1 print:text-gray-600">EventOS Partner Studio</p>
          </div>
          <div className="sm:text-right">
            <h1 className="text-2xl font-bold tracking-tight uppercase text-white/90 print:text-black">
              Invoice
            </h1>
            <p className="font-mono text-sm mt-1 text-[#a8bcff] print:text-black">
              {invoice.number}
            </p>
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 mb-8 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-2 print:text-gray-500">
              Billed To
            </div>
            <div className="font-semibold text-sm text-white/90 print:text-black">
              {invoice.client_name}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-2 print:text-gray-500">
              Invoice Details
            </div>
            <div className="space-y-1">
              <div>
                <span className="text-white/45 print:text-gray-500">Issued:</span>{" "}
                <span className="font-medium text-white/80 print:text-black">
                  {new Date(invoice.issued_at).toLocaleDateString("en-IN", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div>
                <span className="text-white/45 print:text-gray-500">Due Date:</span>{" "}
                <span className="font-medium text-white/80 print:text-black">
                  {invoice.due_date
                    ? new Date(invoice.due_date).toLocaleDateString("en-IN", {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "—"}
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
              <th className="pb-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            <tr className="text-white/80 print:text-black">
              <td className="py-4 font-medium">
                Professional Photography & Event Management Services
              </td>
              <td className="py-4 text-right font-mono font-medium">
                ₹{Number(invoice.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </td>
            </tr>
            <tr className="text-white/50 print:text-gray-600">
              <td className="py-3 text-right pr-4">Output GST ({gstRatePct}%)</td>
              <td className="py-3 text-right font-mono">
                ₹{Number(invoice.tax_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </td>
            </tr>
            <tr className="font-semibold text-white/95 text-sm print:text-black">
              <td className="py-4 text-right pr-4">Total Invoice Amount</td>
              <td className="py-4 text-right font-mono">
                ₹{totalInvoiceAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Transaction History Block */}
        <div className="mb-8 border-t border-white/10 pt-6">
          <h2 className="text-[10px] uppercase tracking-widest text-white/40 font-semibold mb-4 print:text-gray-500">
            Payment Transactions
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
                    <div className="font-semibold capitalize text-white/80 print:text-black">
                      {p.method.replace("razorpay_", "").replace("_", " ")} Payment
                    </div>
                    {p.reference && (
                      <div className="text-[10px] text-white/40 mt-0.5 print:text-gray-500 font-mono">
                        Ref: {p.reference}
                      </div>
                    )}
                    <div className="text-[9px] text-white/30 mt-1 print:text-gray-400">
                      Received: {new Date(p.received_at).toLocaleDateString("en-IN")}
                    </div>
                  </div>
                  <div className="font-semibold text-emerald-400 font-mono text-sm print:text-emerald-700">
                    + ₹{Number(p.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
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
              Calculated as Total Invoiced minus Total Payments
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
                Fully Paid
              </span>
            )}
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="border-t border-white/10 pt-6 text-xs text-white/40 print:text-gray-500">
            <div className="font-semibold uppercase tracking-wider text-[9px] mb-1 print:text-gray-400">
              Invoice Notes
            </div>
            <p className="leading-relaxed whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}

        <div className="border-t border-white/10 pt-8 mt-12 text-center text-[10px] text-white/30 print:text-gray-400 print:border-gray-200">
          Thank you for your business. For any billing queries, please contact your account manager.
        </div>
      </div>
    </div>
  );
}

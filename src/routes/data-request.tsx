import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ContactEmail, Fill, LegalPage, Section } from "@/components/ryzion/legal-layout";
import { submitDataRightsRequest } from "@/lib/consent.functions";

const UPDATED = "2026-08-17";

export const Route = createFileRoute("/data-request")({
  head: () => ({
    meta: [
      { title: "Your Data Rights · Ryzion OS" },
      {
        name: "description",
        content:
          "Request access to, correction of, or erasure of your personal data, withdraw consent, nominate someone to act for you, or raise a grievance under India's DPDP Act.",
      },
    ],
  }),
  component: DataRequestPage,
});

/**
 * The route by which a Data Principal actually exercises s.11–13 rights.
 *
 * Deliberately reachable without an account. Most of the people whose data this
 * product holds — wedding guests, RSVP responders, clients of a studio, anyone whose
 * face was indexed in an album — have no login and never will. A rights form behind
 * authentication would serve only the users who need it least.
 */

type RequestType =
  "access" | "correction" | "erasure" | "withdraw_consent" | "nominate" | "grievance";

const REQUEST_TYPES: { id: RequestType; label: string; help: string }[] = [
  {
    id: "access",
    label: "Get a copy of my data",
    help: "A summary of the personal data we hold about you and who it has been shared with (s.11).",
  },
  {
    id: "correction",
    label: "Correct or complete my data",
    help: "Fix something inaccurate, or fill in something incomplete (s.12).",
  },
  {
    id: "erasure",
    label: "Erase my data",
    help: "Delete your personal data, unless we are required by law to keep it (s.12).",
  },
  {
    id: "withdraw_consent",
    label: "Withdraw a consent I gave",
    help: "Stop a purpose you previously agreed to — marketing email, meal preferences, face matching (s.6(4)).",
  },
  {
    id: "nominate",
    label: "Nominate someone to act for me",
    help: "Name a person to exercise these rights on your behalf if you die or become incapacitated (s.14).",
  },
  {
    id: "grievance",
    label: "Raise a grievance",
    help: "You are unhappy with how we have handled your data or an earlier request (s.13).",
  },
];

function DataRequestPage() {
  const submit = useServerFn(submitDataRightsRequest);

  const [requestType, setRequestType] = React.useState<RequestType>("access");
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [relatesTo, setRelatesTo] = React.useState("");
  const [details, setDetails] = React.useState("");

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [receipt, setReceipt] = React.useState<{ referenceId: string; dueAt: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !email.trim()) {
      setError("Please give us your name and an email address we can reply to.");
      return;
    }
    setBusy(true);
    try {
      const res = await submit({
        data: {
          requestType,
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          relatesTo: relatesTo.trim() || undefined,
          details: details.trim() || undefined,
        },
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setReceipt({ referenceId: res.referenceId, dueAt: res.dueAt });
    } catch (err) {
      setError(
        (err as Error)?.message ??
          "We could not file your request. Please email us and we will handle it by hand.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <LegalPage
      title="Your data rights"
      updated={UPDATED}
      summary="Use this form to see, correct or erase the personal data we hold about you, to withdraw a consent, to nominate someone to act for you, or to raise a grievance."
    >
      <Section id="before-you-start" heading="Before you start: who to ask">
        <p>
          This matters, because asking the wrong party wastes your time. Ryzion OS is used by event
          businesses — photography studios, planners, venues — to run their work.
        </p>
        <ul>
          <li>
            <strong>If you are a Ryzion OS account holder</strong>, we are the Data Fiduciary for
            your account, billing and usage data. This form reaches the right people.
          </li>
          <li>
            <strong>If you are a client or guest of a business that uses Ryzion OS</strong> — you
            RSVP'd to a wedding, your photos are in a studio's gallery, you used the selfie photo
            finder — then that business is the Data Fiduciary and we are its Data Processor. Use
            this form anyway: we will forward your request to them, tell you we have done so, and
            help them act on it. We just cannot decide it for them.
          </li>
        </ul>
      </Section>

      <Section id="form" heading="Make a request">
        {receipt ? (
          <div className="rounded-xl border border-emerald-600/30 bg-emerald-50 p-5">
            <p className="font-medium text-emerald-950">Request received.</p>
            <p className="mt-2 text-[14.5px] text-emerald-950/80">
              Your reference is{" "}
              <code className="rounded bg-emerald-950/10 px-1.5 py-0.5">{receipt.referenceId}</code>
              . Please keep it. We will respond by{" "}
              <strong>
                {new Date(receipt.dueAt).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </strong>
              , to the email address you gave.
            </p>
            <p className="mt-2 text-[14.5px] text-emerald-950/80">
              We may need to verify your identity before we act — particularly for erasure — so that
              nobody can delete your data by pretending to be you.
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-6">
            <fieldset>
              <legend className="text-[13px] font-semibold tracking-wide text-black/70 uppercase">
                What would you like us to do?
              </legend>
              <div className="mt-3 space-y-2.5">
                {REQUEST_TYPES.map((t) => (
                  <div key={t.id} className="flex items-start gap-2.5">
                    <input
                      id={`rt-${t.id}`}
                      type="radio"
                      name="requestType"
                      value={t.id}
                      checked={requestType === t.id}
                      onChange={() => setRequestType(t.id)}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer border-black/25 text-[#4A5BE0]"
                    />
                    <label htmlFor={`rt-${t.id}`} className="cursor-pointer select-none">
                      <span className="block text-[15px] text-black/80">{t.label}</span>
                      <span className="mt-0.5 block text-[13px] text-black/45">{t.help}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  className={INPUT}
                />
              </Field>
              <Field label="Email" required hint="We reply here, so use an address you can read.">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className={INPUT}
                />
              </Field>
              <Field label="Phone" hint="Optional. Only if it helps us find your record.">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  className={INPUT}
                />
              </Field>
              <Field
                label="Which business or event?"
                hint="Studio name, event name, or the link you were sent."
              >
                <input
                  type="text"
                  value={relatesTo}
                  onChange={(e) => setRelatesTo(e.target.value)}
                  className={INPUT}
                />
              </Field>
            </div>

            <Field
              label="Anything else we should know"
              hint="Optional. Please do not include sensitive details you would not want stored."
            >
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={5}
                className={`${INPUT} resize-y`}
              />
            </Field>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-[14px] text-red-900">
                {error}
              </div>
            )}

            <p className="text-[13px] leading-relaxed text-black/45">
              We use what you type here only to find your record and answer you. Filing a request is
              free, and we will not ask you to justify it.
            </p>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 items-center justify-center rounded-full bg-[#4A5BE0] px-7 text-[14px] font-medium text-white transition-colors hover:bg-[#4669eb] disabled:opacity-60"
            >
              {busy ? "Filing…" : "Submit request"}
            </button>
          </form>
        )}
      </Section>

      <Section id="grievance" heading="Grievance Officer">
        <p>
          Under s.13 of the DPDP Act you may take a complaint to our Grievance Officer, whose
          decision you may in turn escalate to the Data Protection Board of India.
        </p>
        <p>
          <strong>Grievance Officer:</strong> <Fill>name of the individual appointed</Fill>
          <br />
          <strong>Email:</strong> <ContactEmail />
          <br />
          <strong>Postal address:</strong> <Fill>full registered postal address</Fill>
          <br />
          <strong>We acknowledge within:</strong> 72 hours. <strong>We resolve within:</strong>{" "}
          <Fill>confirm against the period set by the notified DPDP Rules</Fill>
        </p>
        <p>
          If you are not satisfied with the outcome, you may complain to the Data Protection Board
          of India. Exhausting this route first is a precondition under the Act.
        </p>
      </Section>
    </LegalPage>
  );
}

const INPUT =
  "mt-1.5 w-full rounded-lg border border-black/15 bg-white px-3 py-2.5 text-[15px] text-black outline-none transition-colors focus:border-[#4A5BE0]";

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-black/70">
        {label}
        {required && <span className="ml-1 text-[#4A5BE0]">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[12.5px] text-black/40">{hint}</span>}
    </label>
  );
}

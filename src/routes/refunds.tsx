import { createFileRoute } from "@tanstack/react-router";
import { ContactEmail, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-30";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    meta: [
      { title: "Refunds & Cancellation · Ryzion OS" },
      {
        name: "description",
        content:
          "How subscriptions and one-off purchases on Ryzion OS can be cancelled and refunded, and how to request a refund.",
      },
    ],
  }),
  component: Refunds,
});

function Refunds() {
  return (
    <LegalPage
      title="Refunds & Cancellation Policy"
      updated={UPDATED}
      underReview
      summary="What you can cancel, what is refundable, how a refund is paid, and how to ask for one. This policy forms part of, and is consistent with, our Terms of Service."
    >
      <Section id="scope" heading="1. Who this applies to">
        <p>
          This policy governs payments made to Riyazat Jaffar Kazarani, trading as Ryzion OS ("Ryzion
          OS", "we"), for subscription plans and one-off purchases. It sits alongside our{" "}
          <a href="/terms">Terms of Service</a> — where the two describe the same thing, they are
          meant to say the same thing.
        </p>
      </Section>

      <Section id="cancellation" heading="2. Cancelling a subscription">
        <p>
          You may cancel a subscription at any time from your dashboard. Cancellation stops the next
          renewal; your access continues until the end of the billing period you have already paid
          for, and is not pro-rated for the unused remainder of that period.
        </p>
        <p>
          Subscriptions renew automatically at the end of each billing period at the then-current
          rate until you cancel.
        </p>
      </Section>

      <Section id="subscription-refunds" heading="3. Refunds on subscriptions">
        <p>
          <strong>30-day money-back guarantee.</strong> Request a refund within 30 days of your first
          payment on a plan and we will refund it in full. This applies to the first payment on a
          plan, not to subsequent renewals.
        </p>
        <p>
          <strong>Renewals.</strong> Renewal charges are not refundable once taken. If you do not
          wish to renew, cancel before the renewal date — cancelling stops all future charges.
        </p>
      </Section>

      <Section id="oneoff-refunds" heading="4. One-off event and invitation purchases">
        <p>
          One-off purchases — such as a paid event gallery or a digital wedding-invitation site — are
          refundable up until the point the site or event is published or otherwise made live, since
          that is the point at which the deliverable has been provided. After a site has gone live,
          these purchases are not refundable.
        </p>
      </Section>

      <Section id="how-paid" heading="5. How refunds are paid">
        <p>
          Approved refunds are returned to the original payment method used for the purchase,
          processed through our payment gateway. They typically clear within 5–10 business days,
          depending on your bank or card issuer. We do not charge a fee to process a refund.
        </p>
      </Section>

      <Section id="how-to-request" heading="6. How to request a refund">
        <p>
          Email us at <ContactEmail /> from the address on your account, or use our{" "}
          <a href="/contact">contact page</a>, and tell us which payment you would like refunded. We
          acknowledge refund requests within 72 hours and aim to decide and process eligible refunds
          promptly thereafter.
        </p>
      </Section>

      <Section id="grievance" heading="7. If you are not satisfied">
        <p>
          If a refund decision does not resolve your concern, you can raise a grievance with our
          Grievance Officer via our <a href="/contact">contact page</a>. We treat a grievance as a
          priority and respond within the timelines set out there.
        </p>
      </Section>
    </LegalPage>
  );
}

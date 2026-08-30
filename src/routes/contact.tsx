import { createFileRoute } from "@tanstack/react-router";
import { ContactEmail, Fill, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-30";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact us · Ryzion OS" },
      {
        name: "description",
        content:
          "How to reach Ryzion OS — support, business details, and our Grievance Officer for complaints and data-protection matters.",
      },
    ],
  }),
  component: Contact,
});

function Contact() {
  return (
    <LegalPage
      title="Contact us"
      updated={UPDATED}
      underReview
      summary="How to reach us for support, our business and grievance-redressal details, and the fastest route for each kind of request."
    >
      <Section id="support" heading="1. Support and general enquiries">
        <p>
          The quickest way to reach us is by email at <ContactEmail />. We monitor this inbox on
          business days and aim to respond within one business day. For account-specific questions,
          write from the email address on your account so we can find you quickly.
        </p>
      </Section>

      <Section id="business" heading="2. Business details">
        <p>
          <strong>Legal name:</strong> Riyazat Jaffar Kazarani (sole proprietor)
          <br />
          <strong>Trading as:</strong> Ryzion OS
          <br />
          <strong>Registered address:</strong>{" "}
          <Fill>full registered postal address, Hyderabad, Telangana, India</Fill>
          <br />
          <strong>Email:</strong> <ContactEmail />
          <br />
          <strong>Phone:</strong> <Fill>customer-care phone number (E-commerce Rules require one)</Fill>
        </p>
      </Section>

      <Section id="grievance" heading="3. Grievance Officer">
        <p>
          In line with the Digital Personal Data Protection Act, 2023, the Information Technology Act,
          2000, and the Consumer Protection (E-Commerce) Rules, 2020, you can raise a complaint with
          our Grievance Officer:
        </p>
        <p>
          <strong>Grievance Officer:</strong> Riyazat Jaffar Kazarani
          <br />
          <strong>Email:</strong> <ContactEmail />
          <br />
          <strong>Postal address:</strong>{" "}
          <Fill>full registered postal address, Hyderabad, Telangana, India</Fill>
          <br />
          <strong>Acknowledgement:</strong> within 72 hours of receipt.{" "}
          <strong>Resolution:</strong> within the period required by the applicable Rules.
        </p>
        <p>
          Please raise a grievance with us first. For data-protection grievances, if we do not
          resolve it to your satisfaction you may then approach the{" "}
          <strong>Data Protection Board of India</strong>.
        </p>
      </Section>

      <Section id="routes" heading="4. The fastest route for common requests">
        <ul>
          <li>
            <strong>Refunds and cancellations</strong> — see our{" "}
            <a href="/refunds">Refunds &amp; Cancellation Policy</a>, then email us.
          </li>
          <li>
            <strong>Access, correction or erasure of your data</strong> — use the{" "}
            <a href="/data-request">data rights form</a>.
          </li>
          <li>
            <strong>How we handle data</strong> — see our <a href="/privacy">Privacy Notice</a> and{" "}
            <a href="/security">security overview</a>.
          </li>
          <li>
            <strong>Terms of use</strong> — see our <a href="/terms">Terms of Service</a>.
          </li>
        </ul>
      </Section>
    </LegalPage>
  );
}

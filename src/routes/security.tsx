import { createFileRoute } from "@tanstack/react-router";
import { Fill, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-11";

export const Route = createFileRoute("/security")({
  head: () => ({
    meta: [
      { title: "Security · Ryzion OS" },
      {
        name: "description",
        content:
          "How Ryzion OS protects customer data: encryption, access control, media protection, backups and vulnerability reporting.",
      },
    ],
  }),
  component: SecurityOverview,
});

function SecurityOverview() {
  return (
    <LegalPage
      title="Security"
      updated={UPDATED}
      summary="An overview of the controls protecting your workspace and the data your clients trust you with."
    >
      <Section id="encryption" heading="Encryption">
        <p>
          All traffic to Ryzion OS is served over TLS, with HTTP Strict Transport Security enforced
          across the domain and its subdomains. Data at rest — database records and uploaded media
          alike — is encrypted by our infrastructure providers using industry-standard ciphers.
        </p>
      </Section>

      <Section id="access" heading="Access control">
        <p>
          Access inside a workspace is role-based: owners, team members, clients and guests each see
          only what their role permits, enforced server-side rather than hidden in the interface.
          Database access is governed by row-level security policies, so a query cannot reach across
          workspace boundaries even if application code is wrong.
        </p>
        <p>
          Sign-in supports email and password, one-time codes by SMS, and Google. Authentication
          endpoints are rate limited to blunt credential-stuffing and brute-force attempts.
        </p>
      </Section>

      <Section id="media" heading="Media protection">
        <p>
          Photographs and documents are stored in private buckets with no public read access.
          Delivery goes through our own content-delivery layer, which issues short-lived signed URLs
          scoped to a single object — so a link that leaks stops working rather than exposing an
          entire gallery indefinitely, and the underlying storage is never addressed directly by a
          browser.
        </p>
      </Section>

      <Section id="application" heading="Application hardening">
        <p>
          We serve a Content Security Policy restricting script, style, image and connection
          origins, along with <code>X-Content-Type-Options</code>, <code>X-Frame-Options</code> and
          a restrictive <code>Permissions-Policy</code>. Payment card details are handled entirely
          by our payment provider and never touch our servers.
        </p>
      </Section>

      <Section id="availability" heading="Availability and backups">
        <p>
          Live component health is published on our <a href="/status">status page</a>. Databases are
          backed up on a{" "}
          <Fill>backup frequency and retention, e.g. daily with 35-day retention</Fill> schedule,
          with restores tested <Fill>restore test cadence, e.g. quarterly</Fill>.
        </p>
      </Section>

      <Section id="compliance" heading="Compliance">
        <p>
          <Fill>
            compliance posture — state only what is actually held. The marketing site currently says
            "SOC 2 aligned infrastructure"; "aligned" is not the same as audited or certified, and
            this page must not imply a certification that has not been issued. If no audit has been
            completed, say so plainly here
          </Fill>
        </p>
        <p>
          We support customers subject to GDPR and comparable regimes through our{" "}
          <a href="/dpa">Data Processing Addendum</a>.
        </p>
      </Section>

      <Section id="reporting" heading="Reporting a vulnerability">
        <p>
          If you believe you have found a security issue, please report it to{" "}
          <Fill>security contact email</Fill> before disclosing it publicly. Include enough detail
          to reproduce the issue. We aim to acknowledge reports within{" "}
          <Fill>acknowledgement window, e.g. 3 business days</Fill> and will keep you updated while
          we investigate.
        </p>
        <p>
          We ask that you avoid privacy violations, data destruction, and any disruption to the
          service while researching. We will not pursue legal action against researchers who follow
          this in good faith.
        </p>
      </Section>

      <Section id="incidents" heading="Incident notification">
        <p>
          If a breach affects your personal data, we will notify affected customers and, where
          required, the relevant supervisory authority within the timescales the law imposes —
          within 72 hours of becoming aware, where GDPR applies.
        </p>
      </Section>
    </LegalPage>
  );
}

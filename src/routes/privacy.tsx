import { createFileRoute } from "@tanstack/react-router";
import { Fill, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-11";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy · Ryzion OS" },
      {
        name: "description",
        content:
          "How Ryzion OS collects, uses, stores and protects personal data for event businesses and their clients.",
      },
    ],
  }),
  component: PrivacyPolicy,
});

function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated={UPDATED}
      summary="This policy explains what personal data Ryzion OS collects, why we collect it, who we share it with, and the choices and rights you have over it."
    >
      <Section id="who-we-are" heading="1. Who we are">
        <p>
          Ryzion OS ("Ryzion OS", "we", "us") provides a business operating system for the event
          industry — photography studios, planners, venues, decorators, caterers and the clients
          they serve. This policy covers the Ryzion OS website, the workspace application, client
          and guest portals, and published event sites.
        </p>
        <p>
          The data controller is <Fill>registered legal entity name</Fill>, a company registered in{" "}
          <Fill>country of incorporation</Fill> under company number{" "}
          <Fill>company registration number</Fill>, with its registered office at{" "}
          <Fill>registered office address</Fill>.
        </p>
        <p>
          For privacy questions or to exercise any right described below, contact{" "}
          <Fill>privacy contact email</Fill>.
        </p>
      </Section>

      <Section
        id="controller-processor"
        heading="2. When we are a controller, and when we are a processor"
      >
        <p>
          This distinction determines who you should approach about a given record, so it is worth
          being precise:
        </p>
        <ul>
          <li>
            <strong>We are the controller</strong> for data about our own customers — the studios,
            planners and businesses who hold a Ryzion OS account — including account, billing and
            usage data.
          </li>
          <li>
            <strong>We are a processor</strong> for the data our customers put into their workspace
            about <em>their</em> clients and guests: contact details, event particulars, guest
            lists, RSVPs, photographs and documents. That content belongs to the customer. We
            process it only on their instructions, and requests about it should go to the business
            you engaged.
          </li>
        </ul>
      </Section>

      <Section id="what-we-collect" heading="3. What we collect">
        <p>
          <strong>Information you give us.</strong> Name, email address, phone number, business name
          and type, and account credentials when you register. If you subscribe to a paid plan, the
          billing details required to take payment.
        </p>
        <p>
          <strong>Workspace content.</strong> Whatever you choose to store: client and lead records,
          projects and events, calendars and tasks, invoices and proposals, guest lists and RSVP
          responses, and uploaded media such as photographs and documents.
        </p>
        <p>
          <strong>Information collected automatically.</strong> IP address, browser and device type,
          pages viewed, and timestamps, together with the cookies and similar technologies described
          below. We use this to keep the service secure, diagnose faults and understand which
          features get used.
        </p>
        <p>
          <strong>Information from third parties.</strong> If you sign in with Google, we receive
          your name, email address and profile picture from that provider. We request only the
          minimum scopes needed to sign you in and to operate the features you have enabled, and we
          do not use Google user data for advertising or sell it to anyone.
        </p>
      </Section>

      <Section id="why" heading="4. Why we use it, and on what legal basis">
        <ul>
          <li>
            <strong>To provide the service</strong> — creating and running your workspace, storing
            your content, sending transactional email and messages. Basis: performance of a
            contract.
          </li>
          <li>
            <strong>To take payment</strong> — processing subscriptions and one-off charges, issuing
            invoices, handling refunds. Basis: performance of a contract, and legal obligation for
            tax and accounting records.
          </li>
          <li>
            <strong>To keep the service secure</strong> — authentication, rate limiting, fraud and
            abuse prevention, audit logging. Basis: legitimate interests in protecting the service
            and its users.
          </li>
          <li>
            <strong>To support and improve the product</strong> — responding to enquiries,
            diagnosing faults, analysing aggregate usage. Basis: legitimate interests.
          </li>
          <li>
            <strong>To send product and marketing email</strong> — only where you have opted in, and
            every message carries an unsubscribe link. Basis: consent.
          </li>
        </ul>
      </Section>

      <Section id="ai" heading="5. AI features">
        <p>
          Ryzion OS includes assistant features that can draft messages, summarise records and help
          organise your work. When you use them, the relevant content from your workspace is sent to
          a third-party model provider to generate a response.
        </p>
        <p>
          We do not use your workspace content to train our own models, and we contract with our
          model providers on terms that prohibit them from training their models on it. If you would
          rather not have content processed this way, do not use the assistant features.
        </p>
      </Section>

      <Section id="sharing" heading="6. Who we share it with">
        <p>We do not sell personal data. We share it only in these circumstances:</p>
        <ul>
          <li>
            <strong>Service providers.</strong> We rely on third-party cloud infrastructure,
            storage, content delivery, database, email, SMS, payment and analytics providers to run
            the service. They act on our instructions under written contracts, may process data only
            for the purposes we specify, and may not use it for their own ends. A current list of
            our sub-processors is available on request at <Fill>privacy contact email</Fill>.
          </li>
          <li>
            <strong>Within your workspace.</strong> Content is visible to the team members, clients
            and guests your workspace owner grants access to.
          </li>
          <li>
            <strong>Legal and safety.</strong> Where we are required by law, or where disclosure is
            necessary to protect our rights, our users, or the public.
          </li>
          <li>
            <strong>Business transfers.</strong> If we are involved in a merger, acquisition or sale
            of assets, data may transfer with the business. We will give notice before your data
            becomes subject to a different privacy policy.
          </li>
        </ul>
      </Section>

      <Section id="transfers" heading="7. International transfers">
        <p>
          Our providers may process data in countries other than your own. Where personal data
          protected by UK or EU law is transferred outside those jurisdictions, we rely on Standard
          Contractual Clauses or another approved safeguard. Our primary hosting region is{" "}
          <Fill>primary hosting region, e.g. Asia South (Mumbai)</Fill>.
        </p>
      </Section>

      <Section id="retention" heading="8. How long we keep it">
        <ul>
          <li>
            <strong>Account and workspace data</strong> — for as long as your account is open. After
            closure we delete or irreversibly anonymise it within{" "}
            <Fill>retention window after account closure, e.g. 90 days</Fill>, except where we must
            keep records longer by law.
          </li>
          <li>
            <strong>Billing and tax records</strong> — retained for the period required by
            applicable tax law in <Fill>country of incorporation</Fill>.
          </li>
          <li>
            <strong>Security and audit logs</strong> — retained for{" "}
            <Fill>log retention period, e.g. 12 months</Fill>.
          </li>
          <li>
            <strong>Backups</strong> — deleted content persists in encrypted backups until they
            expire on their normal cycle, within <Fill>backup retention period, e.g. 35 days</Fill>.
          </li>
        </ul>
      </Section>

      <Section id="rights" heading="9. Your rights">
        <p>
          Subject to your jurisdiction, you may have the right to access a copy of your personal
          data; to correct it; to erase it; to restrict or object to processing; to portability; and
          to withdraw consent at any time. Much of this you can do yourself from within your
          workspace settings.
        </p>
        <p>
          To make a request, contact <Fill>privacy contact email</Fill>. We respond within{" "}
          <Fill>statutory response window, e.g. 30 days</Fill>. If you are unhappy with our
          response, you may complain to your local data protection authority.
        </p>
        <p>
          Where the data concerns you as a client or guest of a business using Ryzion OS, that
          business is the controller — approach them first, and we will support them in responding.
        </p>
      </Section>

      <Section id="cookies" heading="10. Cookies">
        <p>
          We use strictly necessary cookies to keep you signed in and to protect the service, and
          analytics cookies to understand aggregate usage. Strictly necessary cookies cannot be
          turned off without breaking sign-in. You can block or delete the rest through your browser
          settings.
        </p>
      </Section>

      <Section id="security" heading="11. Security">
        <p>
          We encrypt data in transit and at rest, scope access by role, and keep private media
          behind short-lived signed URLs rather than public links. Our{" "}
          <a href="/security">security overview</a> describes our controls in more detail. No system
          is perfectly secure, and we cannot guarantee absolute security.
        </p>
      </Section>

      <Section id="children" heading="12. Children">
        <p>
          Ryzion OS is a business tool and is not directed at children. We do not knowingly collect
          personal data from anyone under <Fill>minimum age, e.g. 18</Fill>. If you believe a child
          has provided us data, contact us and we will delete it.
        </p>
      </Section>

      <Section id="changes" heading="13. Changes to this policy">
        <p>
          We may update this policy as the service changes. We will revise the date above and, where
          changes are material, notify you by email or in the application before they take effect.
        </p>
      </Section>

      <Section id="contact" heading="14. Contact">
        <p>
          <Fill>registered legal entity name</Fill>
          <br />
          <Fill>registered office address</Fill>
          <br />
          <Fill>privacy contact email</Fill>
        </p>
      </Section>
    </LegalPage>
  );
}

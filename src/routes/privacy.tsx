import { createFileRoute } from "@tanstack/react-router";
import { ContactEmail, LegalPage, Section } from "@/components/ryzion/legal-layout";
import { NOTICE_VERSION } from "@/lib/consent";

const UPDATED = NOTICE_VERSION;

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Notice · Ryzion OS" },
      {
        name: "description",
        content:
          "How Ryzion OS collects, uses, stores and protects personal data for event businesses and their clients, and how to exercise your rights under India's DPDP Act.",
      },
    ],
  }),
  component: PrivacyPolicy,
});

function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Notice"
      updated={UPDATED}
      summary="This notice explains what personal data Ryzion OS collects, why we collect it, who we share it with, how long we keep it, and the rights you have over it under India's Digital Personal Data Protection Act, 2023."
    >
      <Section id="who-we-are" heading="1. Who we are">
        <p>
          Ryzion OS ("Ryzion OS", "we", "us") provides a business operating system for the event
          industry — photography studios, planners, venues, decorators, caterers and the clients
          they serve. This notice covers the Ryzion OS website, the workspace application, client
          and guest portals, and published event sites.
        </p>
        <p>
          Ryzion OS is a service operated by Riyazat Jaffar Kazarani, a sole proprietor trading as
          Ryzion OS, based in Andhra Pradesh, India.
        </p>
        <p>
          For privacy questions or to exercise any right described below, use our{" "}
          <a href="/data-request">data rights form</a> or write to <ContactEmail />.
        </p>
        <p className="text-[13.5px] text-black/45">
          Notice version <code>{NOTICE_VERSION}</code>. When you tick a consent box anywhere in the
          product we record which version of this notice was on screen at the time, so it is always
          possible to reconstruct what you were told.
        </p>
      </Section>

      <Section id="roles" heading="2. Our role: Data Fiduciary, and Data Processor">
        <p>
          The DPDP Act calls the party that decides why and how personal data is processed the{" "}
          <strong>Data Fiduciary</strong>, the party that processes on its behalf the{" "}
          <strong>Data Processor</strong>, and the individual the data is about the{" "}
          <strong>Data Principal</strong>. Which one we are changes who you should approach, so it
          is worth being precise:
        </p>
        <ul>
          <li>
            <strong>We are the Data Fiduciary</strong> for data about our own customers — the
            studios, planners and businesses who hold a Ryzion OS account — including account,
            billing and usage data.
          </li>
          <li>
            <strong>We are a Data Processor</strong> for the data our customers put into their
            workspace about <em>their</em> clients and guests: contact details, event particulars,
            guest lists, RSVPs, photographs and documents. That content belongs to the customer, who
            is the Data Fiduciary for it. We process it only on their documented instructions.
          </li>
        </ul>
        <p>
          If you are a guest or client of a business that uses Ryzion OS, that business decides what
          happens to your data. You may still use our <a href="/data-request">data rights form</a> —
          we will route your request to them and support them in answering it.
        </p>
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
          <strong>Event guest data.</strong> On published event sites we collect the name and
          attendance response of anyone who RSVPs, and — only where the guest separately agrees —
          their meal preference. We ask for meal preference as its own question because a choice
          such as Jain or vegan can disclose religious belief, and we would rather not collect that
          by default.
        </p>
        <p>
          <strong>Facial data, where the photo finder is used.</strong> Studios on our Growth plan
          can enable an AI photo finder on an event gallery. If you use it, we compute a
          mathematical representation (an "embedding") of the face in the selfie you provide and
          compare it against embeddings computed from the photographs in that album, so we can show
          you only the pictures you appear in. This happens only after you tick the consent box on
          that page. See section 6.
        </p>
        <p>
          <strong>Information collected automatically.</strong> IP address, browser and device type,
          pages viewed, and timestamps, together with the cookies described in section 11. We use
          this to keep the service secure, diagnose faults and understand which features get used.
        </p>
        <p>
          <strong>Information from third parties.</strong> If you sign in with Google, we receive
          your name, email address and profile picture from that provider. We request only the
          minimum scopes needed to sign you in and operate the features you have enabled, and we do
          not use Google user data for advertising or sell it to anyone.
        </p>
      </Section>

      <Section id="why" heading="4. Why we use it, and on what basis">
        <p>
          Under the DPDP Act personal data may be processed on the basis of your{" "}
          <strong>consent</strong>, or for one of the <strong>certain legitimate uses</strong> the
          Act lists in s.7 — a narrower and more specific set than the "legitimate interests" of
          European law. We rely on:
        </p>
        <ul>
          <li>
            <strong>To provide the service you asked for</strong> — creating and running your
            workspace, storing your content, sending transactional messages. Basis: consent given
            when you create an account, and the voluntary-provision limb of s.7.
          </li>
          <li>
            <strong>To take payment</strong> — processing subscriptions and one-off charges, issuing
            invoices, handling refunds. Basis: consent, and compliance with Indian tax and
            accounting law.
          </li>
          <li>
            <strong>To keep the service secure</strong> — authentication, rate limiting, fraud and
            abuse prevention, audit logging. Basis: s.7 legitimate uses, including compliance with
            law.
          </li>
          <li>
            <strong>To support and improve the product</strong> — responding to enquiries,
            diagnosing faults, analysing aggregate usage. Basis: consent for optional analytics
            (section 11); the rest is necessary to deliver the service.
          </li>
          <li>
            <strong>To send product and marketing email</strong> — only where you have ticked the
            separate, optional box for it. Basis: consent. Every message carries an unsubscribe
            link, and refusing costs you nothing.
          </li>
          <li>
            <strong>To find your photos in an event gallery</strong> — facial matching, described in
            section 6. Basis: your consent, given per scan.
          </li>
        </ul>
        <p>
          For the processing that is necessary to create your account, operate your workspace and
          deliver the service you signed up for, we rely on your consent given at sign-up together
          with the necessity of that processing to perform our agreement with you. The optional
          processing above — marketing communications and the photo finder — runs only on the
          separate, specific consent described against each. We rely on the "certain legitimate
          uses" in section 7 of the Act only where you have voluntarily provided data for a purpose
          and not objected (for example, when you contact us for support), and to meet obligations
          the law places on us.
        </p>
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

      <Section id="face-matching" heading="6. The photo finder, and your face">
        <p>
          This is the most sensitive processing we do, so it gets its own section rather than a line
          in a list.
        </p>
        <ul>
          <li>
            <strong>It never runs without a tick.</strong> The consent box on the photo-finder page
            starts empty, the camera and upload buttons stay disabled until you tick it, and we
            record your decision — including a refusal — before the image leaves your browser.
          </li>
          <li>
            <strong>What is computed.</strong> A 512-number vector describing facial geometry. It is
            not a photograph and cannot be turned back into one, but it identifies you, so we treat
            it as personal data throughout.
          </li>
          <li>
            <strong>What we do with your selfie.</strong> It is sent to our GPU processing service
            only to compute the comparison vector. We do not add it to the album and we do not write
            it to our database or object storage. The comparison vector exists only for the moment
            of the search and is discarded once your matches are returned; the selfie is not
            retained by us after the vector is computed.
          </li>
          <li>
            <strong>Embeddings of album photographs</strong> are stored for as long as the studio
            keeps the album, so that repeat guests can find their photos without re-indexing. They
            are deleted when the album is deleted.
          </li>
          <li>
            <strong>Withdrawing.</strong> Ask us — or the studio — to remove your embeddings and we
            will. Use the <a href="/data-request">data rights form</a>.
          </li>
        </ul>
      </Section>

      <Section id="sharing" heading="7. Who we share it with">
        <p>We do not sell personal data. We share it only in these circumstances:</p>
        <ul>
          <li>
            <strong>Service providers (our Data Processors).</strong> We rely on third-party cloud
            infrastructure, storage, content delivery, database, email, payment, AI inference,
            error-tracking and analytics providers to run the service. They act on our instructions
            under written contracts, may process data only for the purposes we specify, and may not
            use it for their own ends. Our current sub-processors are <strong>Supabase</strong>{" "}
            (database, authentication and storage), <strong>Backblaze B2</strong> (media storage),{" "}
            <strong>Cloudflare</strong> (content delivery and the media proxy),{" "}
            <strong>Vercel</strong> (application hosting), <strong>Razorpay</strong> (payments),{" "}
            <strong>OpenRouter</strong> (AI inference for the assistant features),{" "}
            <strong>Modal</strong> (GPU face-embedding for the photo finder),{" "}
            <strong>PostHog</strong> (product analytics), <strong>Sentry</strong> (error tracking)
            and <strong>Better Stack</strong> (log storage). We keep this list current, will give
            notice of material changes, and you can ask for the up-to-date list at any time at{" "}
            <ContactEmail />.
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
            becomes subject to a different privacy notice.
          </li>
        </ul>
      </Section>

      <Section id="transfers" heading="8. Where data is processed">
        <p>
          Our primary hosting region is Asia South (Mumbai), ap-south-1. Some of our providers
          process data outside India — error tracking, product analytics and AI inference in
          particular.
        </p>
        <p>
          The DPDP Act permits transfer outside India except to territories the Central Government
          restricts by notification. As of the date of this notice the Central Government has not
          notified any such restricted territory. Of the providers named above, error tracking
          (Sentry), product analytics (PostHog), log storage (Better Stack) and AI inference
          (OpenRouter and the model providers it routes to) may process data in the United States
          and the European Union; all others process data within India, or — for content delivery —
          at globally distributed edge locations. We will update this section if the notified
          position changes.
        </p>
      </Section>

      <Section id="retention" heading="9. How long we keep it">
        <p>
          The Act requires us to erase personal data once the purpose is served and retention is no
          longer needed for a legal purpose — so these are ceilings, not targets.
        </p>
        <ul>
          <li>
            <strong>Account and workspace data</strong> — for as long as your account is open. After
            closure we delete or irreversibly anonymise it within 90 days, except where we must keep
            records longer by law.
          </li>
          <li>
            <strong>Guest and RSVP data</strong> — kept by the studio that collected it, for as long
            as they keep the event. We delete it when they do, or when they close their account.
          </li>
          <li>
            <strong>Face embeddings</strong> — for the life of the album they belong to.
          </li>
          <li>
            <strong>Consent records</strong> — kept for the life of the account and for three years
            after it is closed, because we must be able to demonstrate what was agreed.
          </li>
          <li>
            <strong>Billing and tax records</strong> — retained for at least eight years, to meet
            our obligations under the Central Goods and Services Tax Act, 2017 (which requires
            records to be kept for 72 months from the due date of the annual return) and the
            Income-tax Act, 1961.
          </li>
          <li>
            <strong>Security and audit logs</strong> — retained for 12 months.
          </li>
          <li>
            <strong>Backups</strong> — deleted content persists in encrypted backups until they
            expire on their normal cycle, within 7 days.
          </li>
        </ul>
      </Section>

      <Section id="rights" heading="10. Your rights under the DPDP Act">
        <p>As a Data Principal you have the right to:</p>
        <ul>
          <li>
            <strong>Access</strong> a summary of the personal data we process about you, and the
            identities of those we have shared it with (s.11).
          </li>
          <li>
            <strong>Correction, completion, updating and erasure</strong> of your personal data
            (s.12). We will erase unless retention is required by law.
          </li>
          <li>
            <strong>Withdraw consent</strong> at any time, as easily as you gave it (s.6(4)).
            Withdrawal does not undo processing already carried out lawfully, and we will stop the
            relevant processing on receipt.
          </li>
          <li>
            <strong>Nominate</strong> another individual to exercise these rights on your behalf in
            the event of your death or incapacity (s.14).
          </li>
          <li>
            <strong>Grievance redressal</strong> — a readily available means of raising a complaint
            with us, which you must use before approaching the Board (s.13).
          </li>
        </ul>
        <p>
          Much of this you can do yourself from your workspace settings. For anything else, use the{" "}
          <a href="/data-request">data rights form</a>. Requests are free, and we will not ask you
          to justify one.
        </p>
        <p>
          The Act also places duties on you as a Data Principal: not to impersonate anyone else when
          making a request, not to suppress material information, and not to file false or frivolous
          complaints.
        </p>
      </Section>

      <Section id="grievance" heading="11. Grievance Officer, and the Data Protection Board">
        <p>
          <strong>Grievance Officer:</strong> Riyazat Jaffar Kazarani
          <br />
          <strong>Email:</strong> <ContactEmail />
          <br />
          <strong>Postal address:</strong> 2-100, Nagaram, Thatipaka, Andhra Pradesh 533247, India
          <br />
          <strong>Acknowledgement:</strong> within 72 hours. <strong>Resolution:</strong> within 30
          days of receipt.
        </p>
        <p>
          If we do not resolve your grievance to your satisfaction, you may complain to the{" "}
          <strong>Data Protection Board of India</strong>. Raising it with us first is a
          precondition under the Act.
        </p>
      </Section>

      <Section id="cookies" heading="12. Cookies and analytics">
        <p>
          We use strictly necessary cookies to keep you signed in and to protect the service. These
          cannot be turned off without breaking sign-in, and we do not ask for consent to them
          because the service cannot be delivered without them.
        </p>
        <p>
          Separately, we would like to measure how the product is used and collect error
          diagnostics. That is optional, we ask before doing it, and the banner's reject button
          carries the same weight as its accept button. Refusing changes nothing about how the
          service works for you. You can change your answer at any time from this page or by
          clearing the <code>ryzion_consent</code> cookie.
        </p>
      </Section>

      <Section id="security" heading="13. Security">
        <p>
          We encrypt data in transit and at rest, scope access by role, and keep private media
          behind short-lived signed URLs rather than public links. Our{" "}
          <a href="/security">security overview</a> describes our controls in more detail. No system
          is perfectly secure, and we cannot guarantee absolute security.
        </p>
        <p>
          If a personal data breach occurs we will notify the Data Protection Board of India and
          each affected Data Principal in the form and within the time the Act and its Rules
          require.
        </p>
      </Section>

      <Section id="children" heading="14. Children">
        <p>
          Under the DPDP Act a child is anyone under 18. Ryzion OS is a business tool and is not
          directed at children, and we do not knowingly process a child's personal data without
          verifiable consent from a parent or lawful guardian. We do not undertake tracking,
          behavioural monitoring or targeted advertising directed at children.
        </p>
        <p>
          Event galleries and guest lists uploaded by our customers may contain images of children.
          The customer is the Data Fiduciary for that content and is responsible for obtaining the
          consent the Act requires before uploading it. The photo finder is a self-service tool a
          guest chooses to use, and it processes the face of whoever submits a selfie. Because a
          child is anyone under 18, a guest who is under 18 should use it only with the consent of a
          parent or lawful guardian. We do not verify a guest's age automatically, so we rely on
          guests — and on the studios who publish the gallery — to observe this, and we do not
          knowingly compute or store the facial data of a child without the consent the Act
          requires.
        </p>
        <p>
          If you believe a child's data has been provided to us without that consent, contact us and
          we will remove it.
        </p>
      </Section>

      <Section id="changes" heading="15. Changes to this notice">
        <p>
          We may update this notice as the service changes. We will revise the version and date
          above and, where changes are material, notify you by email or in the application before
          they take effect. A change of version also means we will ask again for any consent that
          depended on the old wording.
        </p>
      </Section>

      <Section id="contact" heading="16. Contact">
        <p>
          Riyazat Jaffar Kazarani, trading as Ryzion OS
          <br />
          2-100, Nagaram, Thatipaka, Andhra Pradesh 533247, India
          <br />
          08862294534
          <br />
          <ContactEmail />
        </p>
      </Section>
    </LegalPage>
  );
}

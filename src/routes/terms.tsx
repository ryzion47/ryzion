import { createFileRoute } from "@tanstack/react-router";
import { ContactEmail, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-17";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service · Ryzion OS" },
      {
        name: "description",
        content:
          "The terms governing use of Ryzion OS — accounts, plans and billing, acceptable use, content ownership, and liability.",
      },
    ],
  }),
  component: TermsOfService,
});

function TermsOfService() {
  return (
    <LegalPage
      title="Terms of Service"
      updated={UPDATED}
      underReview
      summary="These terms form the agreement between you and Ryzion OS when you use our website, workspace application and related services."
    >
      <Section id="agreement" heading="1. The agreement">
        <p>
          These terms are between you (or the business you represent) and Riyazat Jaffar Kazarani,
          trading as Ryzion OS ("Ryzion OS", "we", "us"). By creating an account or using the
          service you accept them. If you are agreeing on behalf of a business, you confirm you have
          authority to bind it.
        </p>
        <p>
          If you do not accept these terms, do not use the service. Our{" "}
          <a href="/privacy">Privacy Notice</a> is incorporated into this agreement by reference.
        </p>
      </Section>

      <Section id="accounts" heading="2. Accounts">
        <p>
          You must provide accurate registration details and keep them current. You are responsible
          for your account credentials and for everything done under your account. Tell us promptly
          at <ContactEmail /> if you suspect unauthorised access.
        </p>
        <p>
          You must be at least 18 and legally able to enter a contract. One person may not maintain
          multiple free trial accounts to extend a trial.
        </p>
      </Section>

      <Section id="plans" heading="3. Plans, billing and renewals">
        <ul>
          <li>
            <strong>Charges.</strong> Fees are those shown on our{" "}
            <a href="/pricing">pricing page</a> at the time you subscribe, in INR, exclusive of
            taxes unless stated. Applicable taxes are added at checkout.
          </li>
          <li>
            <strong>Renewal.</strong> Subscriptions renew automatically at the end of each billing
            period at the then-current rate until cancelled.
          </li>
          <li>
            <strong>Cancellation.</strong> You may cancel at any time from your dashboard. Access
            continues to the end of the paid period. We do not pro-rate partial periods.
          </li>
          <li>
            <strong>Refunds.</strong> Subscription plans carry a 30-day money-back guarantee:
            request a refund within 30 days of your first payment on a plan and we refund it in
            full, no reason required. It applies once per customer, to first purchases rather than
            renewals. One-off event and invitation purchases are refundable until the event site is
            published, after which they are not, because the deliverable has been made public.
            Refunds return to the original payment method and typically clear within 5–10 business
            days depending on your bank.
          </li>
          <li>
            <strong>Price changes.</strong> We may change prices with at least 30 days notice before
            they apply to your next renewal.
          </li>
          <li>
            <strong>Non-payment.</strong> If payment fails we may suspend the workspace after
            reasonable notice, and may delete data in line with the retention periods in our{" "}
            <a href="/privacy">Privacy Notice</a>.
          </li>
        </ul>
      </Section>

      <Section id="your-content" heading="4. Your content">
        <p>
          You keep all ownership of the content you put into Ryzion OS — client records, event
          details, photographs, documents and everything else. We claim no ownership of it.
        </p>
        <p>
          You grant us a limited, worldwide, royalty-free licence to host, store, transmit, display
          and create technical derivatives of that content (for example thumbnails and previews)
          strictly to operate the service for you. This licence ends when you delete the content or
          close your account, save for copies persisting in backups until they expire.
        </p>
        <p>
          You are responsible for your content and confirm you have the rights and consents needed
          to store it and to share it through the service — including, where you upload personal
          data about your own clients and guests, the lawful basis for doing so.
        </p>
      </Section>

      <Section id="data-protection" heading="5. Data protection">
        <p>
          This clause governs personal data processed through the service. Where it conflicts with
          anything else in these terms, this clause wins.
        </p>
        <p>
          <strong>Our respective roles.</strong> For your account, billing and usage data we are the
          Data Fiduciary under the Digital Personal Data Protection Act, 2023 ("DPDP Act"). For the
          personal data you put into your workspace about your own clients, guests and staff,{" "}
          <strong>you are the Data Fiduciary and we are your Data Processor</strong>. We process
          that data only on your documented instructions, which these terms and your use of the
          product's features constitute.
        </p>
        <p>
          <strong>Your obligations as a Data Fiduciary.</strong> You are responsible for giving your
          own Data Principals the notice the DPDP Act requires, for obtaining and maintaining a
          valid consent or other lawful basis before you upload their data, and for the accuracy of
          what you upload. This applies with particular force to guest lists, RSVP data, meal
          preferences, and photographs — including any photograph of a child, for which you must
          hold verifiable parental or guardian consent — and to enabling the AI photo finder on an
          album.
        </p>
        <p>
          <strong>Our obligations as your Data Processor.</strong> We will: process personal data
          only on your instructions and for the purposes of providing the service; apply reasonable
          security safeguards; restrict access to personnel who need it; engage sub-processors only
          under written terms no less protective than these; assist you in responding to Data
          Principal requests and to any communication from the Data Protection Board of India; and
          notify you without undue delay after becoming aware of a personal data breach affecting
          your data, with the information you need to make your own notifications.
        </p>
        <p>
          <strong>Deletion and return.</strong> On termination, and on your written request, we will
          delete or return the personal data we hold as your Data Processor, subject to the
          retention periods in our <a href="/privacy">Privacy Notice</a> and to any retention the
          law requires of us.
        </p>
        <p>
          <strong>Rights requests reaching us directly.</strong> Where a Data Principal approaches
          us about data for which you are the Data Fiduciary, we will not decide the request. We
          will forward it to you, tell the individual we have done so, and support you in
          responding.
        </p>
        <p>
          <strong>Grievances.</strong> Our Grievance Officer's contact details are published in our{" "}
          <a href="/privacy">Privacy Notice</a>, and requests may be filed through our{" "}
          <a href="/data-request">data rights form</a>.
        </p>
        <p>
          Customers subject to the GDPR or a comparable regime should also read our{" "}
          <a href="/dpa">Data Processing Addendum</a>, which governs in addition to this clause for
          data within its scope.
        </p>
      </Section>

      <Section id="acceptable-use" heading="6. Acceptable use">
        <p>You must not:</p>
        <ul>
          <li>break the law, or infringe anyone's intellectual property or privacy rights;</li>
          <li>
            upload malware, or attempt to gain unauthorised access to the service, other accounts,
            or the systems behind them;
          </li>
          <li>
            probe, scan or load-test the service, or circumvent rate limits, quotas or access
            controls, without our written consent;
          </li>
          <li>resell or white-label the service except under a plan that expressly permits it;</li>
          <li>
            use the service to send unsolicited bulk messages, or to store content that is unlawful,
            harassing or obscene;
          </li>
          <li>
            use automated means to extract data from the service beyond the documented APIs and your
            own workspace.
          </li>
        </ul>
        <p>We may suspend accounts that breach this section, with notice where practicable.</p>
      </Section>

      <Section id="our-ip" heading="7. Our intellectual property">
        <p>
          The service, its software, design, and the Ryzion OS name and marks are ours or our
          licensors'. These terms grant you a limited, non-exclusive, non-transferable right to use
          the service during your subscription — and nothing more. You may not copy, modify, reverse
          engineer or create derivative works from the service except as the law permits regardless
          of contract.
        </p>
        <p>
          If you send us feedback or suggestions, we may use them without obligation or compensation
          to you.
        </p>
      </Section>

      <Section id="third-party" heading="8. Third-party services">
        <p>
          The service integrates with third parties — payment processing, email and SMS delivery,
          calendar providers and sign-in providers among them. Your use of those is governed by
          their terms, and we are not responsible for their acts or omissions.
        </p>
      </Section>

      <Section id="availability" heading="9. Availability and support">
        <p>
          We work to keep the service available and publish live component status on our{" "}
          <a href="/status">status page</a>. We may carry out maintenance, and will give advance
          notice of planned downtime where practicable.
        </p>
        <p>
          We do not offer a contractual uptime SLA or service credits on standard plans. We work to
          keep the service available and publish live component health, but we will not promise a
          number we cannot guarantee. If you need a contractual availability commitment, contact us
          about an enterprise arrangement.
        </p>
      </Section>

      <Section id="termination" heading="10. Suspension and termination">
        <p>
          You may stop using the service and close your account at any time. We may suspend or
          terminate your access if you materially breach these terms, if required by law, or if your
          use poses a security risk to the service or its users. Where the breach can be fixed, we
          will give you notice and a reasonable chance to fix it first.
        </p>
        <p>
          You can export your data before closing your account. After termination we handle
          remaining data as described in our <a href="/privacy">Privacy Notice</a>.
        </p>
      </Section>

      <Section id="warranties" heading="11. Disclaimers">
        <p>
          Except as expressly stated in these terms, the service is provided "as is" and "as
          available". To the fullest extent the law allows, we disclaim all implied warranties,
          including merchantability, fitness for a particular purpose and non-infringement. We do
          not warrant that the service will be uninterrupted or error-free.
        </p>
        <p>
          Nothing in these terms limits any right you have as a consumer that cannot be limited by
          contract.
        </p>
      </Section>

      <Section id="liability" heading="12. Limitation of liability">
        <p>
          To the fullest extent permitted by law, neither party is liable for indirect, incidental,
          special or consequential damages, or for lost profits, revenue, goodwill or data, however
          caused.
        </p>
        <p>
          Our total aggregate liability arising out of or relating to the service is limited to the
          amounts you paid us in the 12 months preceding the event giving rise to the claim.
        </p>
        <p>
          These limits do not apply to liability for death or personal injury caused by negligence,
          for fraud or fraudulent misrepresentation, or to any other liability that cannot lawfully
          be limited.
        </p>
      </Section>

      <Section id="indemnity" heading="13. Indemnity">
        <p>
          You will indemnify us against third-party claims arising from your content, your use of
          the service in breach of these terms, or your violation of law or of another's rights.
        </p>
      </Section>

      <Section id="changes" heading="14. Changes to these terms">
        <p>
          We may amend these terms. For material changes we will give at least 30 days notice by
          email or in the application. Continuing to use the service after changes take effect means
          you accept them; if you do not, you may cancel.
        </p>
      </Section>

      <Section id="law" heading="15. Governing law and disputes">
        <p>
          These terms are governed by the laws of India, without regard to conflict-of-laws rules.
          The courts of Hyderabad, Telangana have exclusive jurisdiction, except that either party
          may seek injunctive relief in any competent court to protect its intellectual property or
          confidential information.
        </p>
      </Section>

      <Section id="general" heading="16. General">
        <p>
          These terms, with the documents they reference, are the entire agreement between us on
          this subject. If any provision is held unenforceable, the rest stands. Our not enforcing a
          provision is not a waiver of it. You may not assign this agreement without our consent; we
          may assign it in connection with a merger, acquisition or sale of assets.
        </p>
        <p>
          Questions about these terms: <ContactEmail />.
        </p>
      </Section>
    </LegalPage>
  );
}

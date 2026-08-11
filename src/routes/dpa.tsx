import { createFileRoute } from "@tanstack/react-router";
import { Fill, LegalPage, Section } from "@/components/ryzion/legal-layout";

const UPDATED = "2026-08-11";

export const Route = createFileRoute("/dpa")({
  head: () => ({
    meta: [
      { title: "Data Processing Addendum · Ryzion OS" },
      {
        name: "description",
        content:
          "The Data Processing Addendum governing Ryzion OS's processing of personal data on behalf of its customers.",
      },
    ],
  }),
  component: Dpa,
});

function Dpa() {
  return (
    <LegalPage
      title="Data Processing Addendum"
      updated={UPDATED}
      summary="This addendum applies where Ryzion OS processes personal data on your behalf — the records you hold about your own clients and guests."
    >
      <Section id="scope" heading="1. Scope and roles">
        <p>
          This addendum forms part of the <a href="/terms">Terms of Service</a> between you
          ("Customer") and <Fill>registered legal entity name</Fill> ("Ryzion OS"). Where it
          conflicts with those terms on the subject of data protection, this addendum prevails.
        </p>
        <p>
          For workspace content, the Customer is the <strong>controller</strong> and Ryzion OS is
          the <strong>processor</strong>. Ryzion OS acts as a controller only for its own account,
          billing and service-usage data, which is governed by the{" "}
          <a href="/privacy">Privacy Policy</a> rather than this addendum.
        </p>
      </Section>

      <Section id="details" heading="2. Details of processing">
        <ul>
          <li>
            <strong>Subject matter.</strong> Provision of the Ryzion OS event business operating
            system.
          </li>
          <li>
            <strong>Duration.</strong> For the term of the Customer's subscription, plus the
            retention periods set out in the Privacy Policy.
          </li>
          <li>
            <strong>Nature and purpose.</strong> Hosting, storage, organisation, retrieval,
            transmission and deletion of Customer data in order to operate the service.
          </li>
          <li>
            <strong>Categories of data subject.</strong> The Customer's clients, event guests, team
            members and vendors.
          </li>
          <li>
            <strong>Categories of personal data.</strong> Names, contact details, event details,
            guest lists and RSVP responses, photographs and video, financial records such as
            invoices and payments, and correspondence.
          </li>
          <li>
            <strong>Special category data.</strong> Not requested by the service. The Customer
            should not upload special category data except where it has a lawful basis to do so.
          </li>
        </ul>
      </Section>

      <Section id="obligations" heading="3. Ryzion OS obligations">
        <p>Ryzion OS will:</p>
        <ul>
          <li>
            process personal data only on the Customer's documented instructions, including as to
            international transfers, unless required otherwise by law — in which case it will inform
            the Customer first, where the law permits;
          </li>
          <li>
            ensure personnel authorised to process personal data are bound by confidentiality
            obligations;
          </li>
          <li>
            implement appropriate technical and organisational measures, as described in the{" "}
            <a href="/security">security overview</a>;
          </li>
          <li>
            assist the Customer, taking account of the nature of processing, in responding to data
            subject requests and in meeting its obligations on security, breach notification and
            impact assessments;
          </li>
          <li>
            notify the Customer without undue delay after becoming aware of a personal data breach
            affecting Customer data;
          </li>
          <li>
            on termination, delete or return Customer data at the Customer's election, save where
            law requires retention.
          </li>
        </ul>
      </Section>

      <Section id="subprocessors" heading="4. Sub-processors">
        <p>
          The Customer gives general authorisation for Ryzion OS to engage sub-processors to provide
          cloud infrastructure, storage, content delivery, database, email, SMS, payment and
          analytics services. Ryzion OS imposes data protection obligations on each sub-processor no
          less protective than this addendum, and remains liable for their performance.
        </p>
        <p>
          A current list of sub-processors is available on request from{" "}
          <Fill>privacy contact email</Fill>. Ryzion OS will give at least{" "}
          <Fill>sub-processor change notice period, e.g. 30 days</Fill> notice before adding or
          replacing one, during which the Customer may object on reasonable data protection grounds.
        </p>
      </Section>

      <Section id="transfers" heading="5. International transfers">
        <p>
          Where processing involves transferring personal data outside the UK or EEA, the parties
          rely on the Standard Contractual Clauses, or the UK Addendum to them, which are
          incorporated into this addendum by reference and completed as follows: Ryzion OS is the
          data importer; the Customer is the data exporter; and the description of processing is as
          set out in section 2 above.
        </p>
      </Section>

      <Section id="audit" heading="6. Audits">
        <p>
          Ryzion OS will make available the information reasonably necessary to demonstrate
          compliance with this addendum, and will allow for and contribute to audits conducted by
          the Customer or an independent auditor it mandates. Audits are limited to{" "}
          <Fill>audit frequency, e.g. once per year</Fill> unless required by a supervisory
          authority, must be requested with reasonable notice, and must not unreasonably disrupt the
          service.
        </p>
      </Section>

      <Section id="execution" heading="7. Acceptance">
        <p>
          This addendum takes effect automatically for Customers subject to GDPR, UK GDPR or a
          comparable regime, on acceptance of the Terms of Service. A countersigned copy for
          procurement purposes can be requested from <Fill>legal contact email</Fill>.
        </p>
      </Section>
    </LegalPage>
  );
}

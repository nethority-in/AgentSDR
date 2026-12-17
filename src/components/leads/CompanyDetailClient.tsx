"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RiEdit2Line, RiExternalLinkLine, RiGlobalLine, RiLinkedinBoxFill, RiPencilLine, RiUserSearchLine } from "@remixicon/react";
import * as Button from "@/components/alignui/button";
import * as Modal from "@/components/alignui/modal";
import { Frame, FrameHeader, FramePanel } from "@/components/analytics/kit/Frame";
import { FormError, TextField } from "@/components/calls/fields";
import { EmptyState } from "@/components/page/EmptyState";
import { PageContainer, PageHeader } from "@/components/page/PageHeader";
import { CompanyFavicon } from "./LeadCells";
import { PeopleTable } from "./PeopleTable";
import { linkedInCompanyHref, shortDate, type Campaign, type PersonRow } from "./leadTypes";

type Company = { id: string; name: string | null; domain: string; linkedinUrl: string | null; source: string; updatedAt: string };

const CHANNEL_LABEL: Record<string, string> = { email: "Email", linkedin: "LinkedIn" };

function EditCompanyModal({ company, onClose, onSaved }: { company: Company; onClose: () => void; onSaved: (company: Company) => void }) {
  const [name, setName] = useState(company.name ?? "");
  const [domain, setDomain] = useState(company.domain);
  const [linkedinUrl, setLinkedinUrl] = useState(company.linkedinUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/leads/companies/${company.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, domain, linkedinUrl }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save");
      onSaved(body.company);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Modal.Content size="max-w-md">
        <Modal.Header icon={RiEdit2Line}>
          <Modal.Title>Edit company</Modal.Title>
          <Modal.Description>The domain identifies the company. Imports match people to it by their email domain.</Modal.Description>
        </Modal.Header>
        <Modal.Body className="space-y-3">
          <TextField label="Name" value={name} onChange={setName} placeholder="Acme Ltd" />
          <TextField label="Domain" value={domain} onChange={setDomain} placeholder="acme.com" />
          <TextField label="LinkedIn page" value={linkedinUrl} onChange={setLinkedinUrl} placeholder="https://www.linkedin.com/company/acme" />
          {error && <FormError>{error}</FormError>}
        </Modal.Body>
        <Modal.Footer>
          <Button.Root variant="neutral" mode="stroke" size="small" disabled={saving} onClick={onClose}>Cancel</Button.Root>
          <Button.Root variant="primary" mode="filled" size="small" disabled={saving || !domain.trim()} onClick={() => void save()}>{saving ? "Saving…" : "Save"}</Button.Root>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

export default function CompanyDetailClient({
  company: initial,
  people,
  peopleTotal,
  children,
}: {
  company: Company;
  people: PersonRow[];
  peopleTotal: number;
  /** The company's proposal panel. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const [company, setCompany] = useState(initial);
  const [editing, setEditing] = useState(false);
  const name = company.name || company.domain;
  const linkedin = company.linkedinUrl ? linkedInCompanyHref(company.linkedinUrl) : null;

  const campaigns = useMemo(() => {
    const byKey = new Map<string, Campaign & { people: number }>();
    for (const row of people) {
      for (const campaign of row.campaigns) {
        const key = `${campaign.channel}:${campaign.id}`;
        const known = byKey.get(key);
        if (known) known.people += 1;
        else byKey.set(key, { ...campaign, people: 1 });
      }
    }
    return [...byKey.values()];
  }, [people]);

  return (
    <main className="h-full w-full overflow-y-auto bg-bg-white-0">
      <PageContainer>
        <PageHeader
          back={{ href: "/companies", label: "Companies" }}
          title={<span className="flex items-center gap-3"><CompanyFavicon domain={company.domain} />{name}</span>}
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <a href={`https://${company.domain}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-text-strong-950"><RiGlobalLine className="size-4" aria-hidden="true" />{company.domain}<RiExternalLinkLine className="size-3.5" aria-hidden="true" /></a>
              {linkedin && <a href={linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-text-strong-950"><RiLinkedinBoxFill className="size-4" aria-hidden="true" />LinkedIn</a>}
              <span>Updated {shortDate(company.updatedAt)}</span>
            </span>
          }
          actions={<Button.Root variant="neutral" mode="stroke" size="small" onClick={() => setEditing(true)}><Button.Icon as={RiPencilLine} />Edit</Button.Root>}
        />

        {children}

        <Frame className="mt-6">
          <FrameHeader title="Contacts" description={`${peopleTotal.toLocaleString("en-US")} ${peopleTotal === 1 ? "person" : "people"} at ${name}`} />
          <FramePanel className="p-2 sm:p-2">
            {people.length === 0 ? (
              <EmptyState icon={RiUserSearchLine} title="No contacts yet" description="People appear here when you import them with an email at this company's domain." />
            ) : (
              <PeopleTable rows={people} sort="name" direction="asc" onSort={() => undefined} loading={false} />
            )}
          </FramePanel>
        </Frame>

        <Frame className="mt-6">
          <FrameHeader title="Campaigns" description="Campaigns this company's people are in." />
          <FramePanel className="p-2 sm:p-2">
            {campaigns.length === 0 ? (
              <p className="p-3 text-paragraph-sm text-text-sub-600">Nobody here is in a campaign yet.</p>
            ) : (
              <ul className="divide-y divide-stroke-soft-200">
                {campaigns.map((campaign) => (
                  <li key={`${campaign.channel}:${campaign.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <a href={campaign.channel === "email" ? `/outreach/campaigns/${campaign.id}` : `/linkedin/campaigns/${campaign.id}`} className="min-w-0 truncate text-label-sm text-text-strong-950 hover:underline">{campaign.name}</a>
                    <span className="shrink-0 text-paragraph-xs text-text-sub-600">{CHANNEL_LABEL[campaign.channel] ?? campaign.channel} · {campaign.people} {campaign.people === 1 ? "person" : "people"}{campaign.status ? ` · ${campaign.status.toLowerCase()}` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </FramePanel>
        </Frame>

        {editing && <EditCompanyModal company={company} onClose={() => setEditing(false)} onSaved={(next) => { setCompany({ ...company, ...next }); setEditing(false); router.refresh(); }} />}
      </PageContainer>
    </main>
  );
}

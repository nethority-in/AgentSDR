"use client";

import { useMemo, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiEyeLine, RiFileCopyLine, RiRestartLine, RiSparklingLine } from "@remixicon/react";
import * as Button from "@/components/alignui/button";
import * as Textarea from "@/components/alignui/textarea";
import { Frame, FrameHeader, FramePanel } from "@/components/analytics/kit/Frame";
import { FormError, TextField } from "@/components/calls/fields";
import { PageContainer, PageHeader } from "@/components/page/PageHeader";
import { BLOCK_KEYS, findPlaceholders, LIMITS, newSectionId, SECTION_LAYOUTS, type ProposalContent, type ProposalSender, type ProposalStatus } from "@/lib/proposals/contract";

type Initial = { slug: string; status: ProposalStatus; content: ProposalContent; sender: ProposalSender; viewCount: number; lastViewedAt: string | null };

function Area({ label, value, onChange, rows = 3, hint }: { label: string; value: string; onChange: (value: string) => void; rows?: number; hint?: string }) {
  return (
    <div>
      <label className="mb-1.5 block text-label-sm text-text-strong-950">{label}</label>
      <Textarea.Root rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
      {hint && <p className="mt-1 text-paragraph-xs text-text-sub-600">{hint}</p>}
    </div>
  );
}

export default function ProposalEditor({ company, organizationName, initial, startNote = null }: { company: { id: string; name: string; domain: string }; organizationName: string; initial: Initial; startNote?: { kind: "drafted" } | { kind: "error"; message: string } | null }) {
  const [content, setContent] = useState(initial.content);
  const [sender, setSender] = useState(initial.sender);
  const [status, setStatus] = useState(initial.status);
  const [slug, setSlug] = useState(initial.slug);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startNote?.kind === "error" ? `We could not draft this from their website: ${startNote.message}. The template is below to fill in by hand${initial.content.brand?.logoUrl || initial.content.brand?.color ? ", with their logo and colour" : ""}.` : "");
  const [notice, setNotice] = useState(startNote?.kind === "drafted" ? "Built from their website by the script (no AI), with their store check, logo and colour. Check every claim against their site, then fill each [[placeholder]]." : "");

  const placeholders = useMemo(() => findPlaceholders(content), [content]);
  const url = typeof window === "undefined" ? `/for/${slug}` : `${window.location.origin}/for/${slug}`;

  const edit = (patch: Partial<ProposalContent>) => { setContent((current) => ({ ...current, ...patch })); setDirty(true); setNotice(""); };
  const [photoText, setPhotoText] = useState((initial.content.photos ?? []).join("\n"));
  function uploadLogo(file: File) {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { setError("The logo must be a PNG, JPG, WebP or SVG file"); return; }
    if (file.size > 200_000) { setError("That logo file is over 200 KB: use a smaller one"); return; }
    const reader = new FileReader();
    reader.onload = () => { setError(""); edit({ brand: { logoUrl: String(reader.result), color: content.brand?.color ?? null } }); };
    reader.onerror = () => setError("Could not read that file");
    reader.readAsDataURL(file);
  }
  const editSender = (patch: Partial<ProposalSender>) => { setSender((current) => ({ ...current, ...patch })); setDirty(true); setNotice(""); };

  /** Blank lines in a section's points are typing room in the editor, not points. */
  const tidy = (current: ProposalContent): ProposalContent => ({ ...current, sections: current.sections.map((section) => ({ ...section, items: section.items.filter((item) => item.trim()), ...(section.aside ? { aside: { ...section.aside, items: section.aside.items.filter((item) => item.trim()) } } : {}) })) });

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/leads/companies/${company.id}/proposal`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body.content ? { ...body, content: tidy(body.content as ProposalContent) } : body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save");
      setStatus(data.proposal.status);
      setSlug(data.proposal.slug);
      setNotice(done);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Rebuild the draft from a fresh read of their site: script only, no AI. Keeps their logo, colour and photos. */
  async function resetFromScript() {
    if (!window.confirm("Reset this proposal? It is rebuilt from a fresh read of their website and your Proposal content settings (no AI). Everything you typed in the editor is replaced; their logo, colour and photos are kept.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/leads/companies/${company.id}/proposal/build`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keepLook: true }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not reset");
      setContent(data.content);
      setPhotoText((data.content.photos ?? []).join("\n"));
      setDirty(false);
      setNotice(`Reset from ${(data.pagesRead as string[]).length} page${(data.pagesRead as string[]).length === 1 ? "" : "s"} of their site, no AI used. Check each claim, then fill each [[placeholder]].`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset");
    } finally {
      setBusy(false);
    }
  }

  async function draftFromWebsite() {
    if (!window.confirm("Ask the AI to rewrite this draft? It uses the store check, your Proposal content and Knowledge as facts and only improves the wording. This costs AI credit and replaces the text in the editor now.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/leads/companies/${company.id}/proposal/draft`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not write a draft");
      setContent(data.content);
      setPhotoText((data.content.photos ?? []).join("\n"));
      setDirty(false);
      const pages = (data.pagesRead as string[]).length;
      const missing = (data.unreadable as string[]).filter((line) => !line.startsWith("Ad accounts")).length;
      setNotice(`Draft written from ${pages} page${pages === 1 ? "" : "s"} of their site${missing ? ` (${missing} could not be read)` : ""}. Check every claim against their site, then fill each [[placeholder]].`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not write a draft");
    } finally {
      setBusy(false);
    }
  }

  // Opens the saved page full screen in a new tab; unsaved edits are saved first. The tab is opened
  // at once (a blocked popup otherwise) and pointed at the page when the save is done.
  const openPreview = async () => {
    const tab = window.open("about:blank", "_blank");
    if (dirty && !(await send({ content, sender }, "Saved"))) { tab?.close(); return; }
    setDirty(false);
    if (tab) tab.location.href = `/proposal-preview/${company.id}`;
  };
  const save = async () => { if (await send({ content, sender }, "Saved")) setDirty(false); };
  const publish = async () => {
    if (dirty && !(await send({ content, sender }, "Saved"))) return;
    setDirty(false);
    await send({ status: "published" }, "Published: the link now opens");
  };

  const setSection = (index: number, patch: Partial<ProposalContent["sections"][number]>) =>
    edit({ sections: content.sections.map((section, at) => (at === index ? { ...section, ...patch } : section)) });
  const setStat = (index: number, patch: Partial<ProposalContent["stats"][number]>) =>
    edit({ stats: content.stats.map((stat, at) => (at === index ? { ...stat, ...patch } : stat)) });
  const move = (index: number, by: number) => {
    const next = [...content.sections];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    edit({ sections: next });
  };

  return (
    <main className="h-full w-full overflow-y-auto bg-bg-white-0">
      <PageContainer>
        <PageHeader
          back={{ href: `/companies/${company.id}`, label: company.name }}
          title={`Proposal for ${company.name}`}
          badge={<span className={status === "published" ? "rounded-md bg-success-lighter px-2 py-0.5 text-label-xs text-success-dark" : "rounded-md bg-bg-weak-50 px-2 py-0.5 text-label-xs text-text-sub-600"}>{status === "published" ? "Published" : "Draft"}</span>}
          description={placeholders.length ? `${placeholders.length} placeholder${placeholders.length === 1 ? "" : "s"} like ${placeholders[0]} still to fill in. It cannot be published until they are gone.` : "Nothing left to fill in. Check each claim against what you actually saw."}
          actions={
            <>
              {status === "draft" && <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void resetFromScript()}><Button.Icon as={RiRestartLine} />Reset</Button.Root>}
              {status === "draft" && <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void draftFromWebsite()}><Button.Icon as={RiSparklingLine} />{busy ? "Working…" : "Draft from their website"}</Button.Root>}
              <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void openPreview()}><Button.Icon as={RiEyeLine} />Preview</Button.Root>
              <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy || !dirty} onClick={() => void save()}>Save</Button.Root>
              {status === "published"
                ? <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void send({ status: "draft" }, "Unpublished: the link no longer opens")}>Unpublish</Button.Root>
                : <Button.Root variant="primary" mode="filled" size="small" disabled={busy || placeholders.length > 0} onClick={() => void publish()}>Publish</Button.Root>}
            </>
          }
        />
        {error && <FormError className="mt-4">{error}</FormError>}
        {notice && <p role="status" className="mt-4 text-paragraph-sm text-success-dark">{notice}</p>}

        {status === "published" && (
          <Frame className="mt-5">
            <FramePanel className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-label-sm text-text-strong-950">Link to send</p>
                <p className="truncate text-paragraph-sm text-text-sub-600">{url}</p>
                <p className="mt-1 text-paragraph-xs text-text-sub-600">{initial.viewCount} {initial.viewCount === 1 ? "view" : "views"}{initial.lastViewedAt ? `, last on ${new Date(initial.lastViewedAt).toLocaleString("en-GB")}` : ""}</p>
              </div>
              <div className="flex gap-2">
                <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void navigator.clipboard?.writeText(url)}><Button.Icon as={RiFileCopyLine} />Copy link</Button.Root>
                <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => { if (window.confirm("Make a new link? The old link stops working.")) void send({ newLink: true }, "New link made: the old one no longer opens"); }}>New link</Button.Root>
              </div>
            </FramePanel>
          </Frame>
        )}

        {(
          <>
            <Frame className="mt-6">
              <FrameHeader title="Their look" description="Their logo and main colour, read from their site. Change or clear them if they are wrong." />
              <FramePanel className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[1fr_12rem] sm:items-end">
                <div className="flex items-end gap-3">
                  <TextField className="flex-1" label="Logo address (https)" value={content.brand?.logoUrl?.startsWith("data:") ? "" : content.brand?.logoUrl ?? ""} placeholder={content.brand?.logoUrl?.startsWith("data:") ? "Uploaded file (type a link to replace it)" : "https://…/logo.png"} onChange={(logoUrl) => edit({ brand: { logoUrl: logoUrl.trim() || null, color: content.brand?.color ?? null } })} />
                  {content.brand?.logoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={content.brand.logoUrl} alt="" referrerPolicy="no-referrer" className="h-10 max-w-28 shrink-0 object-contain" />
                  )}
                  <label className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg border border-stroke-soft-200 px-3 text-label-sm text-text-sub-600 hover:bg-bg-weak-50">
                    Upload
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) uploadLogo(file); }} />
                  </label>
                </div>
                <div className="flex items-end gap-2">
                  <TextField className="flex-1" label="Colour" value={content.brand?.color ?? ""} placeholder="#e91e63" onChange={(color) => edit({ brand: { logoUrl: content.brand?.logoUrl ?? null, color: color.trim() || null } })} />
                  <input type="color" aria-label="Pick a colour" value={/^#[0-9a-f]{6}$/i.test(content.brand?.color ?? "") ? content.brand!.color! : "#335cff"} onChange={(event) => edit({ brand: { logoUrl: content.brand?.logoUrl ?? null, color: event.target.value } })} className="h-9 w-10 cursor-pointer rounded border border-stroke-soft-200 bg-transparent p-0.5" />
                </div>
                <div className="sm:col-span-2">
                  <Area label="Photos at the top (one https link per line, up to 4)" value={photoText} onChange={(text) => { setPhotoText(text); edit({ photos: text.split("\n").map((line) => line.trim()).filter((line) => /^https:\/\//i.test(line)).slice(0, 4) }); }} hint="Their own product photos, read from their store. Remove a line to remove a photo." />
                </div>
              </FramePanel>
            </Frame>

            {content.audit && (
              <Frame className="mt-6">
                <FrameHeader title="Store check blocks" description={`Read by the script on ${content.audit.readOn}. Untick a block to hide it from the page.`} />
                <FramePanel className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-2">
                  {BLOCK_KEYS.map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-paragraph-sm text-text-strong-950">
                      <input type="checkbox" checked={!(content.hide ?? []).includes(key)} onChange={(event) => edit({ hide: event.target.checked ? (content.hide ?? []).filter((k) => k !== key) : [...(content.hide ?? []), key] })} />
                      {label}
                    </label>
                  ))}
                </FramePanel>
              </Frame>
            )}

            <Frame className="mt-6">
              <FrameHeader title="Top of the page" description="What they read first." />
              <FramePanel className="space-y-3 p-4">
                <TextField label="Line above the headline" value={content.kicker} onChange={(kicker) => edit({ kicker })} />
                <TextField label="Headline" value={content.headline} onChange={(headline) => edit({ headline })} />
                <Area label="Introduction" value={content.intro} onChange={(intro) => edit({ intro })} hint="Say which public sources you read and what you did not see." />
              </FramePanel>
            </Frame>

            <Frame className="mt-6">
              <FrameHeader
                title="Numbers"
                description="Each with where you read it. Leave empty if you have none."
                actions={content.stats.length < LIMITS.stats && <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => edit({ stats: [...content.stats, { value: "", label: "", source: "" }] })}><Button.Icon as={RiAddLine} />Add</Button.Root>}
              />
              <FramePanel className="space-y-3 p-4">
                {content.stats.length === 0 && <p className="text-paragraph-sm text-text-sub-600">No numbers.</p>}
                {content.stats.map((stat, index) => (
                  <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-end">
                    <TextField label="Number" value={stat.value} onChange={(value) => setStat(index, { value })} />
                    <TextField label="What it counts" value={stat.label} onChange={(label) => setStat(index, { label })} />
                    <TextField label="Where you read it" value={stat.source} onChange={(source) => setStat(index, { source })} />
                    <Button.Root variant="neutral" mode="ghost" size="small" aria-label="Remove number" onClick={() => edit({ stats: content.stats.filter((_, at) => at !== index) })}><Button.Icon as={RiDeleteBinLine} /></Button.Root>
                  </div>
                ))}
              </FramePanel>
            </Frame>

            {content.sections.map((section, index) => (
              <Frame key={section.id} className="mt-6">
                <FrameHeader
                  title={`Section ${index + 1}`}
                  actions={
                    <>
                      <Button.Root variant="neutral" mode="ghost" size="small" disabled={index === 0} onClick={() => move(index, -1)}>Up</Button.Root>
                      <Button.Root variant="neutral" mode="ghost" size="small" disabled={index === content.sections.length - 1} onClick={() => move(index, 1)}>Down</Button.Root>
                      <Button.Root variant="neutral" mode="ghost" size="small" aria-label="Remove section" onClick={() => edit({ sections: content.sections.filter((_, at) => at !== index) })}><Button.Icon as={RiDeleteBinLine} /></Button.Root>
                    </>
                  }
                />
                <FramePanel className="space-y-3 p-4">
                  <TextField label="Title" value={section.title} onChange={(title) => setSection(index, { title })} />
                  <Area label="Text" value={section.body} onChange={(body) => setSection(index, { body })} />
                  <Area label="Points, one per line" value={section.items.join("\n")} rows={4} hint={'Write "Bold lead-in | the rest of the point" to bold the start. In a title, *words in stars* are highlighted.'} onChange={(value) => setSection(index, { items: value.split("\n").slice(0, LIMITS.items) })} />
                  <div>
                    <label className="mb-1.5 block text-label-sm text-text-strong-950">How the points look</label>
                    <select value={section.layout ?? "rows"} onChange={(event) => setSection(index, { layout: event.target.value as (typeof SECTION_LAYOUTS)[number] })} className="h-9 rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-2 text-paragraph-sm">
                      <option value="rows">Numbered rows</option>
                      <option value="arrows">Arrows with a bold lead-in</option>
                      <option value="checks">Ticks</option>
                      <option value="chips">Tags</option>
                    </select>
                  </div>
                  <TextField label="Source line (small, under the section)" value={section.note ?? ""} placeholder="The pages we read, and the date" onChange={(note) => setSection(index, { note })} />
                  <div className="rounded-lg border border-stroke-soft-200 p-3">
                    <p className="mb-2 text-label-sm text-text-strong-950">Dark box beside it (optional)</p>
                    <TextField label="Box title" value={section.aside?.title ?? ""} placeholder="What stays with you" onChange={(title) => setSection(index, { aside: { title, items: section.aside?.items ?? [] } })} />
                    <Area label="Box points, one per line" value={(section.aside?.items ?? []).join("\n")} rows={3} onChange={(value) => setSection(index, { aside: { title: section.aside?.title ?? "", items: value.split("\n").slice(0, LIMITS.items) } })} />
                  </div>
                </FramePanel>
              </Frame>
            ))}
            {content.sections.length < LIMITS.sections && (
              <Button.Root className="mt-4" variant="neutral" mode="stroke" size="small" onClick={() => edit({ sections: [...content.sections, { id: newSectionId(), title: "", body: "", items: [] }] })}><Button.Icon as={RiAddLine} />Add a section</Button.Root>
            )}

            <Frame className="mt-6">
              <FrameHeader title="The ask" description="The last box, with the reply button." />
              <FramePanel className="space-y-3 p-4">
                <TextField label="Title" value={content.ctaTitle} onChange={(ctaTitle) => edit({ ctaTitle })} />
                <Area label="Text" value={content.ctaBody} onChange={(ctaBody) => edit({ ctaBody })} />
                <TextField label="Button" value={content.ctaLabel} onChange={(ctaLabel) => edit({ ctaLabel })} />
                <Area label="Footer" value={content.footer} onChange={(footer) => edit({ footer })} rows={2} />
                <TextField label="Book a call link (https, optional)" value={content.extras?.bookUrl ?? ""} onChange={(bookUrl) => edit({ extras: { ...content.extras, bookUrl: bookUrl.trim() || undefined } })} />
                <TextField label="Intro video link (https, optional)" value={content.extras?.videoUrl ?? ""} onChange={(videoUrl) => edit({ extras: { ...content.extras, videoUrl: videoUrl.trim() || undefined } })} />
                <TextField label="WhatsApp number with country code (optional)" value={content.extras?.whatsapp ?? ""} onChange={(whatsapp) => edit({ extras: { ...content.extras, whatsapp: whatsapp.trim() || undefined } })} />
              </FramePanel>
            </Frame>

            <Frame className="mt-6 mb-10">
              <FrameHeader title="Who it comes from" description="Shown at the end; the reply button emails this address." />
              <FramePanel className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
                <TextField label="Name" value={sender.name} onChange={(name) => editSender({ name })} />
                <TextField label="Role" value={sender.role} onChange={(role) => editSender({ role })} />
                <TextField label="Email" type="email" value={sender.email} onChange={(email) => editSender({ email })} />
              </FramePanel>
            </Frame>
          </>
        )}
      </PageContainer>
    </main>
  );
}

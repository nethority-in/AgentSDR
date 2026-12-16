"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- the template is a file download from an API route, not a page */

import { useEffect, useRef, useState } from "react";
import { RiDownloadLine, RiUploadCloud2Line } from "@remixicon/react";
import * as Button from "@/components/alignui/button";
import * as Modal from "@/components/alignui/modal";
import * as Select from "@/components/alignui/select";
import * as Input from "@/components/alignui/input";

type ImportResult = {
  total: number;
  created: number;
  updated: number;
  failed: Array<{ row: number; identity: string; error: string }>;
  group?: { id: string; name: string; people: number } | null;
};

const NEW_GROUP = "__new__";

export function PeopleImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [groups, setGroups] = useState<Array<{ id: string; name: string; people: number }>>([]);
  const [group, setGroup] = useState("");
  const [newGroupName, setNewGroupName] = useState("");

  useEffect(() => {
    void fetch("/api/leads/groups").then((response) => response.json()).then((body) => setGroups(Array.isArray(body.groups) ? body.groups : [])).catch(() => undefined);
  }, []);

  async function submit() {
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a file first");
    if (group === NEW_GROUP && !newGroupName.trim()) return setError("Type a name for the new group");
    setSubmitting(true); setError(""); setResult(null);
    try {
      const form = new FormData(); form.append("file", file);
      if (group === NEW_GROUP) form.append("newGroupName", newGroupName.trim());
      else if (group) form.append("groupId", group);
      const response = await fetch("/api/leads/people/import", { method: "POST", body: form });
      const data = await response.json() as ImportResult & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Import failed");
      setResult(data); onImported();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Import failed");
    } finally { setSubmitting(false); }
  }

  return (
    <Modal.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Content size="max-w-lg">
        <Modal.Header icon={RiUploadCloud2Line}>
          <Modal.Title>Import people</Modal.Title>
          <Modal.Description>Creates or updates canonical People only. CRM records begin after a reply.</Modal.Description>
        </Modal.Header>
        <Modal.Body>
          <a href="/api/leads/people/import/template" className="inline-flex items-center gap-1.5 text-label-sm text-primary-base hover:underline"><RiDownloadLine className="size-4" aria-hidden="true" />Download Excel template</a>
          <label className="mt-3 flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-stroke-soft-200 px-4 py-8 text-center transition hover:border-primary-base hover:bg-bg-weak-50">
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} />
            <RiUploadCloud2Line className="size-6 text-text-soft-400" aria-hidden="true" />
            <span className="text-paragraph-sm text-text-sub-600">{fileName || "Choose an .xlsx or .csv file"}</span>
          </label>
          <div className="mt-3 space-y-1.5">
            <span className="block text-label-xs text-text-sub-600">Add these people to a group (optional)</span>
            <Select.Root size="small" value={group} onValueChange={setGroup}>
              <Select.Trigger aria-label="Group"><Select.Value placeholder="No group" /></Select.Trigger>
              <Select.Content>
                <Select.Item value="">No group</Select.Item>
                {groups.map((item) => <Select.Item key={item.id} value={item.id}>{item.name} ({item.people})</Select.Item>)}
                <Select.Item value={NEW_GROUP}>New group…</Select.Item>
              </Select.Content>
            </Select.Root>
            {group === NEW_GROUP && (
              <Input.Root size="small">
                <Input.Wrapper>
                  <Input.Input aria-label="New group name" placeholder="Group name, for example Neo launch list" maxLength={80} value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} />
                </Input.Wrapper>
              </Input.Root>
            )}
          </div>
          {error && <p role="alert" className="mt-3 text-paragraph-sm text-error-base">{error}</p>}
          {result && (
            <div className="mt-4 rounded-xl bg-bg-weak-50 p-3 text-paragraph-sm text-text-sub-600">
              <p>{result.total} processed · {result.created} created · {result.updated} updated · {result.failed.length} failed{result.group ? ` · added to group “${result.group.name}”` : ""}</p>
              {result.failed.length > 0 && <ul className="mt-2 max-h-32 overflow-auto text-paragraph-xs text-error-base">{result.failed.map((failure) => <li key={`${failure.row}:${failure.identity}`}>Row {failure.row} ({failure.identity}): {failure.error}</li>)}</ul>}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button.Root variant="neutral" mode="stroke" size="small" onClick={onClose}>{result ? "Done" : "Cancel"}</Button.Root>
          {!result && <Button.Root variant="primary" mode="filled" size="small" disabled={!fileName || submitting} onClick={submit}>{submitting ? "Importing…" : "Import"}</Button.Root>}
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

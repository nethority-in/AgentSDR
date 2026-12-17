"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RiBuilding2Line } from "@remixicon/react";
import * as Button from "@/components/alignui/button";
import * as Modal from "@/components/alignui/modal";
import { FormError, TextField } from "@/components/calls/fields";

/** Adds one company by its website (the domain is its identity); an existing one is simply opened. */
export function AddCompanyModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/leads/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, name: name.trim() || null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Could not add the company");
      router.push(`/companies/${body.company.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the company");
      setSaving(false);
    }
  }

  return (
    <Modal.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Modal.Content size="max-w-md">
        <Modal.Header icon={RiBuilding2Line}>
          <Modal.Title>Add company</Modal.Title>
          <Modal.Description>Enter its website. You can then open it, add contacts and create its proposal. A company that is already here is just opened.</Modal.Description>
        </Modal.Header>
        <Modal.Body className="space-y-3">
          <TextField label="Website" value={domain} onChange={setDomain} placeholder="https://celebritydrapes.com" />
          <TextField label="Name (optional)" value={name} onChange={setName} placeholder="Celebrity Drapes" />
          {error && <FormError>{error}</FormError>}
        </Modal.Body>
        <Modal.Footer>
          <Button.Root variant="neutral" mode="stroke" size="small" disabled={saving} onClick={onClose}>Cancel</Button.Root>
          <Button.Root variant="primary" mode="filled" size="small" disabled={saving || !domain.trim()} onClick={() => void save()}>{saving ? "Adding…" : "Add company"}</Button.Root>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

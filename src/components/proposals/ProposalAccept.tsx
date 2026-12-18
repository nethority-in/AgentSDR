"use client";

import { useState } from "react";

/** "Accept this proposal": the visitor types their name; the sender is emailed. It records interest, it is not a contract. */
export function ProposalAccept({ slug, accepted, disabled }: { slug: string; accepted: string | null; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [done, setDone] = useState(accepted);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (done) return <p className="pp-accepted">✓ Accepted by {done}. We will be in touch.</p>;
  async function send() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/for/${slug}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not send");
      setDone(name.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send");
    } finally {
      setBusy(false);
    }
  }
  if (!open) return <button type="button" className="pp-btn ghost" disabled={disabled} onClick={() => setOpen(true)}>Accept this proposal</button>;
  return (
    <form className="pp-accept" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Type your name to accept" maxLength={100} autoFocus />
      <button type="submit" className="pp-btn accent" disabled={busy || name.trim().length < 2}>{busy ? "Sending…" : "Accept"}</button>
      {error && <small role="alert">{error}</small>}
      <small>This tells us you want to go ahead. It is not a contract; we will confirm the details with you.</small>
    </form>
  );
}

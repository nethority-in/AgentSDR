"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RiLinksLine, RiRefreshLine } from "@remixicon/react";

import * as Button from "@/components/alignui/button";

type SyncResult = { ok?: boolean; error?: string; added?: string[]; updated?: string[]; skipped?: string[] };

/**
 * Connect a Gmail, Outlook or IMAP mailbox through Unipile's hosted sign-in
 * (no Google service account), and bring the accounts already in the Unipile
 * workspace in as mailboxes. Returning from the sign-in (`?unipile=success`)
 * syncs once by itself.
 */
export default function UnipileMailboxButton() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [busy, setBusy] = useState<"link" | "sync" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const handledReturn = useRef(false);

  async function sync() {
    setBusy("sync");
    setMessage(null);
    try {
      const response = await fetch("/api/outreach/mailboxes/unipile/sync", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as SyncResult;
      if (!response.ok || data.ok === false) throw new Error(data.error ?? `Sync failed (${response.status})`);
      const found = (data.added?.length ?? 0) + (data.updated?.length ?? 0);
      const skipped = data.skipped?.length ? ` ${data.skipped.join("; ")}.` : "";
      setMessage(found ? `${found} mailbox${found === 1 ? "" : "es"} synced from Unipile.${skipped}` : `No email accounts found in Unipile.${skipped}`);
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Sync failed.");
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    setBusy("link");
    setMessage(null);
    try {
      const response = await fetch("/api/outreach/mailboxes/unipile/link", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error ?? `Could not open Unipile (${response.status})`);
      window.location.href = data.url;
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not open Unipile.");
      setBusy(null);
    }
  }

  const returned = params.get("unipile");
  useEffect(() => {
    if (!returned || handledReturn.current) return;
    handledReturn.current = true;
    router.replace(pathname);
    if (returned === "success") void sync();
    else setMessage("Unipile did not connect the mailbox. Try again.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void connect()} disabled={busy !== null}>
        <Button.Icon as={RiLinksLine} />
        {busy === "link" ? "Opening Unipile…" : "Connect via Unipile"}
      </Button.Root>
      <Button.Root variant="neutral" mode="ghost" size="small" onClick={() => void sync()} disabled={busy !== null}>
        <Button.Icon as={RiRefreshLine} />
        {busy === "sync" ? "Syncing…" : "Sync from Unipile"}
      </Button.Root>
      {message && <span className="text-paragraph-xs text-text-sub-600" role="status">{message}</span>}
    </div>
  );
}

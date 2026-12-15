"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RiAddLine, RiFileCopyLine } from "@remixicon/react";

import * as Button from "@/components/alignui/button";

type Info = { ok?: boolean; error?: string; fromEmail?: string; replyToEmail?: string | null; webhookUrl?: string; created?: boolean; emailAddress?: string };

/**
 * Mailjet is one verified From address (the integration's MAIL_FROM_EMAIL):
 * "Add as mailbox" turns it into a mailbox campaigns can send from. Replies
 * need Mailjet's Parse API pointed at the webhook URL shown here.
 */
export default function MailjetMailboxPanel() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [info, setInfo] = useState<Info | null>(null);

  async function request(method: "GET" | "POST"): Promise<Info> {
    const response = await fetch("/api/outreach/mailboxes/mailjet", { method });
    const data = (await response.json().catch(() => ({}))) as Info;
    if (!response.ok || data.ok === false) throw new Error(data.error ?? `Request failed (${response.status})`);
    return data;
  }

  async function add() {
    setBusy(true);
    setMessage(null);
    try {
      const added = await request("POST");
      setMessage(added.created ? `${added.emailAddress} added as a mailbox.` : `${added.emailAddress} refreshed.`);
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not add the mailbox.");
    } finally {
      setBusy(false);
    }
  }

  async function showWebhook() {
    setBusy(true);
    setMessage(null);
    try {
      setInfo(await request("GET"));
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not read the webhook URL.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void add()} disabled={busy}>
          <Button.Icon as={RiAddLine} />
          Add Mailjet sender as mailbox
        </Button.Root>
        <Button.Root variant="neutral" mode="ghost" size="small" onClick={() => void showWebhook()} disabled={busy}>
          Reply webhook URL
        </Button.Root>
        {message && <span className="text-paragraph-xs text-text-sub-600" role="status">{message}</span>}
      </div>
      {info?.webhookUrl && (
        <div className="flex flex-col gap-1 rounded-lg border border-stroke-soft-200 p-3 text-paragraph-xs text-text-sub-600">
          <span>
            To receive replies, set up a route in Mailjet&apos;s Parse API for {info.replyToEmail ?? "your Reply-To address (add one on the Mailjet integration)"} and use this as its URL:
          </span>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-text-strong-950">{info.webhookUrl}</code>
            <Button.Root
              variant="neutral"
              mode="ghost"
              size="xsmall"
              onClick={() => void navigator.clipboard.writeText(info.webhookUrl ?? "")}
            >
              <Button.Icon as={RiFileCopyLine} />
              Copy
            </Button.Root>
          </div>
        </div>
      )}
    </div>
  );
}

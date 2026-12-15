import PostalMime from "postal-mime";

/**
 * A raw email (RFC 822, as a Cloudflare Email Worker hands it over) in the
 * shape of a Mailjet Parse API delivery, so `inboundFromMailjetParse` and the
 * rest of the inbound path need no second reader.
 */
export async function parseDeliveryFromRawEmail(raw: ArrayBuffer | Uint8Array | string): Promise<Record<string, unknown>> {
  const email = await PostalMime.parse(raw);
  const headers: Record<string, string> = {};
  for (const { key, value } of email.headers) {
    // First occurrence wins; the reader only wants one Message-ID, In-Reply-To, …
    const name = key.toLowerCase();
    const wanted = ["message-id", "in-reply-to", "references", "to", "cc", "reply-to"];
    if (!wanted.includes(name)) continue;
    const label = name.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join("-").replace("Message-Id", "Message-ID");
    headers[label] ??= value;
  }
  const from = email.from?.address ? (email.from.name ? `"${email.from.name.replace(/"/g, "")}" <${email.from.address}>` : email.from.address) : undefined;
  return {
    From: from,
    Subject: email.subject ?? "",
    Date: email.date ?? undefined,
    Headers: headers,
    "Text-part": email.text ?? "",
    "Html-part": email.html ?? "",
  };
}

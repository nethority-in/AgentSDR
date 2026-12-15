import "server-only";

import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { google } from "googleapis";
import type { PlatformCredentials, PlatformKey } from "./catalog";
import { googleServiceAccount, r2Client } from "./clients";

/**
 * One cheap authenticated call per platform, run before credentials are
 * saved, so a typo fails on the settings form rather than on the first send.
 * Throws an Error whose message is safe to show the user.
 */
export async function verifyPlatformCredentials<K extends PlatformKey>(
  key: K,
  credentials: PlatformCredentials[K],
): Promise<void> {
  if (key === "unipile") return verifyUnipile(credentials as PlatformCredentials["unipile"]);
  if (key === "google") return verifyGoogle(credentials as PlatformCredentials["google"]);
  if (key === "mailjet") return verifyMailjet(credentials as PlatformCredentials["mailjet"]);
  if (key === "zoom") return verifyZoom(credentials as PlatformCredentials["zoom"]);
  if (key === "msteams") return verifyTeams(credentials as PlatformCredentials["msteams"]);
  if (key === "r2") return verifyR2(credentials as PlatformCredentials["r2"]);
  if (key === "gologin") return verifyGoLogin(credentials as PlatformCredentials["gologin"]);
  if (key === "calcom") return verifyCalcom(credentials as PlatformCredentials["calcom"]);
  if (key === "langfuse") return verifyLangfuse(credentials as PlatformCredentials["langfuse"]);
  if (key === "elevenlabs") return verifyElevenLabs(credentials as PlatformCredentials["elevenlabs"]);
  throw new Error("Unknown integration");
}

async function verifyUnipile({ baseUrl, apiKey }: PlatformCredentials["unipile"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/accounts?limit=1`, {
      headers: { "X-API-KEY": apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach Unipile at that API URL");
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error("Unipile rejected the access token");
  }
  if (!response.ok) throw new Error(`Unipile answered ${response.status}`);
}

/**
 * GET /v3/REST/sender lists the account's senders: 401 for wrong keys. An
 * address is allowed when it is a sender itself or its whole domain is
 * (Mailjet lists that as "*@domain").
 */
async function verifyMailjet({ apiKey, secretKey, fromEmail }: PlatformCredentials["mailjet"]): Promise<void> {
  const lookup = async (email: string) => {
    let response: Response;
    try {
      response = await fetch(`https://api.mailjet.com/v3/REST/sender?Email=${encodeURIComponent(email)}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString("base64")}`, accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("Could not reach Mailjet");
    }
    if (response.status === 401 || response.status === 403) throw new Error("Mailjet rejected the API key or secret key");
    if (!response.ok) throw new Error(`Mailjet answered ${response.status}`);
    const body = (await response.json().catch(() => null)) as { Data?: Array<{ Status?: string }> } | null;
    return body?.Data?.[0] ?? null;
  };
  const sender = (await lookup(fromEmail)) ?? (await lookup(`*@${fromEmail.split("@")[1]}`));
  if (!sender) throw new Error(`${fromEmail} is not a sender in this Mailjet account. Add and verify it under Senders & domains first`);
  if (sender.Status && sender.Status !== "Active") throw new Error(`${fromEmail} is not verified in Mailjet yet (status: ${sender.Status})`);
}

/** A Server-to-Server token proves the three credentials; the host must be a user of the account. */
async function verifyZoom({ accountId, clientId, clientSecret, hostEmail }: PlatformCredentials["zoom"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach Zoom");
  }
  if (!response.ok) throw new Error("Zoom rejected these credentials. Check the account ID, client ID and secret, and that the app is activated");
  const token = ((await response.json().catch(() => null)) as { access_token?: string } | null)?.access_token;
  if (!token) throw new Error("Zoom did not return a token");
  let user: Response;
  try {
    user = await fetch(`https://api.zoom.us/v2/users/${encodeURIComponent(hostEmail)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("Could not reach Zoom");
  }
  if (user.status === 404) throw new Error(`${hostEmail} is not a user in this Zoom account`);
  // 400/401 here usually means the app lacks the user:read scope; the meeting scopes are what matter, so only a missing user fails.
}

/** A client-credentials token proves the app and secret; the host's calendar read proves the permission and the user. */
async function verifyTeams({ tenantId, clientId, clientSecret, hostEmail }: PlatformCredentials["msteams"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach Microsoft");
  }
  if (!response.ok) throw new Error("Microsoft rejected these credentials. Check the tenant ID, client ID and secret value");
  const token = ((await response.json().catch(() => null)) as { access_token?: string } | null)?.access_token;
  if (!token) throw new Error("Microsoft did not return a token");
  let calendar: Response;
  try {
    calendar = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(hostEmail)}/calendar`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("Could not reach Microsoft Graph");
  }
  if (calendar.status === 404) throw new Error(`${hostEmail} has no Microsoft 365 mailbox in this tenant`);
  if (calendar.status === 403) throw new Error("The app may not read calendars. Add the Graph application permission Calendars.ReadWrite and grant admin consent");
  if (!calendar.ok) throw new Error(`Microsoft Graph answered ${calendar.status}`);
}

async function verifyGoLogin({ apiToken }: PlatformCredentials["gologin"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch("https://api.gologin.com/browser/v2?page=1", {
      headers: { Authorization: `Bearer ${apiToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach GoLogin");
  }
  if (!response.ok) throw new Error(`GoLogin didn't accept this token (HTTP ${response.status})`);
}

/**
 * The webhook secret cannot be checked against Cal.com (it is ours as much as
 * theirs): it only has to be there. An API key, when given, gets one call.
 */
async function verifyCalcom({ webhookSecret, apiKey }: PlatformCredentials["calcom"]): Promise<void> {
  if (webhookSecret.length < 8) throw new Error("Use a webhook secret of at least 8 characters");
  if (!apiKey) return;
  let response: Response;
  try {
    response = await fetch("https://api.cal.com/v2/me", {
      headers: { Authorization: `Bearer ${apiKey}`, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach Cal.com");
  }
  if (response.status === 401 || response.status === 403) throw new Error("Cal.com didn't accept this API key");
  if (!response.ok) throw new Error(`Cal.com answered ${response.status}`);
}

/**
 * GET /api/public/projects answers a project's API keys with that one
 * project (Langfuse uses it as its own auth check), 401 for a wrong key
 * pair and 403 for an organization-level key, which cannot read prompts.
 */
async function verifyLangfuse({ baseUrl, publicKey, secretKey }: PlatformCredentials["langfuse"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/public/projects`, {
      headers: { Authorization: `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString("base64")}`, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach Langfuse at that host");
  }
  if (response.status === 401) throw new Error("Langfuse rejected these keys — check the public and secret key, and that the host is the one they were created on");
  if (response.status === 403) throw new Error("Langfuse refused these keys. Use a project's API keys (project Settings → API Keys), not an organization's");
  if (!response.ok) throw new Error(`Langfuse answered ${response.status}`);
  const body = (await response.json().catch(() => null)) as { data?: unknown } | null;
  if (!body || !Array.isArray(body.data)) throw new Error("That host did not answer like Langfuse — check the address");
}

/** The key's own user record: 401 for a wrong key; a key without user access still answers the voices list. */
async function verifyElevenLabs({ apiKey }: PlatformCredentials["elevenlabs"]): Promise<void> {
  let response: Response;
  try {
    response = await fetch("https://api.elevenlabs.io/v1/voices?page_size=1", {
      headers: { "xi-api-key": apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Could not reach ElevenLabs");
  }
  if (response.status === 401) throw new Error("ElevenLabs rejected this API key");
  if (response.status === 403) throw new Error("This ElevenLabs key may not read voices — give it access to Voices, Text to Speech and ElevenLabs Agents");
  if (!response.ok) throw new Error(`ElevenLabs answered ${response.status}`);
}

async function verifyGoogle(credentials: PlatformCredentials["google"]): Promise<void> {
  const key = googleServiceAccount(credentials);
  // A token for the service account itself proves the key is genuine and
  // live. It cannot prove domain-wide delegation — that is per mailbox, and
  // is what "Test connection" on an email account checks.
  const auth = new google.auth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  try {
    await auth.authorize();
  } catch {
    throw new Error("Google rejected this service account key");
  }
  const topic = credentials.gmailWatchTopic;
  if (topic && !/^projects\/[^/]+\/topics\/[^/]+$/.test(topic)) {
    throw new Error("Gmail Pub/Sub topic must look like projects/<project>/topics/<topic>");
  }
}

async function verifyR2(credentials: PlatformCredentials["r2"]): Promise<void> {
  const client: S3Client = r2Client(credentials);
  try {
    await client.send(new HeadBucketCommand({ Bucket: credentials.bucket }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) throw new Error(`Bucket "${credentials.bucket}" does not exist`);
    if (status === 401 || status === 403) throw new Error("R2 rejected these credentials for that bucket");
    throw new Error("Could not reach R2 with this account ID");
  } finally {
    client.destroy();
  }
}


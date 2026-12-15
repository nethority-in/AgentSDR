import "server-only";

import { isPlatformConnected } from "@/lib/platform/credentials";

/**
 * Email can run on any of three integrations: Mailjet (one verified sender), Google Workspace (a service account
 * that impersonates each mailbox) or Unipile (each mailbox is an account
 * linked in the Unipile workspace). A mailbox says which it uses
 * (outreach_mailboxes.provider); this says whether the organization has
 * either, for the gates that used to ask only about Google.
 */
export async function isEmailConnected(): Promise<boolean> {
  return (await isPlatformConnected("google")) || (await isPlatformConnected("unipile")) || (await isPlatformConnected("mailjet"));
}

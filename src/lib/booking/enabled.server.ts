import "server-only";

import { publicAppUrl } from "@/lib/http/publicAppUrl";
import { activeProviders } from "@/lib/meetingProviders/providers.server";
import { bookingPagePath } from "./rules";

/**
 * AgentSDR's own booking page is what `{{booking_link}}` becomes when the
 * organization has a meeting provider (Google Meet, Zoom, Teams) turned on and
 * connected, and the deployment knows its public address. Runs in the
 * organization's scope. With none, `{{booking_link}}` is the Cal.com page as before.
 */
export async function ownBookingPageEnabled(): Promise<boolean> {
  if (!publicAppUrl()) return false;
  return (await activeProviders()).length > 0;
}

/** The lead's link to the page, or null without a public address. */
export function ownBookingLink(code: string): string | null {
  const origin = publicAppUrl();
  return origin ? `${origin}${bookingPagePath(code)}` : null;
}

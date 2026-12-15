import { type NextRequest, NextResponse } from "next/server";
import { bookFromPage, loadBookingPage } from "@/lib/booking/bookingPage.server";
import { createRateLimiter } from "@/lib/booking/rules";

/**
 * The public booking page's data (GET) and its booking (POST). Public in
 * proxy.ts: the booking code in the address is the only credential, a time
 * is accepted only if the page offers it, and both calls are rate limited
 * (the free times cost a call to the calendar provider).
 */
const reads = createRateLimiter(60, 60_000);
const bookings = createRateLimiter(10, 10 * 60_000);

const clientKey = (request: NextRequest) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

export async function GET(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  if (!reads.allow(clientKey(request))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const page = await loadBookingPage(code);
  return page ? NextResponse.json(page) : NextResponse.json({ error: "This booking link is not valid" }, { status: 404 });
}

export async function POST(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  if (!bookings.allow(`${clientKey(request)}|${code}`)) return NextResponse.json({ error: "Too many attempts. Please try again later" }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { start?: unknown; email?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const result = await bookFromPage(code, { start: body.start, email: body.email });
  return result.ok ? NextResponse.json(result) : NextResponse.json({ error: result.error }, { status: result.status });
}

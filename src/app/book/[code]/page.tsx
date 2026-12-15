import { notFound } from "next/navigation";
import BookingClient from "@/components/booking/BookingClient";
import { loadBookingPage } from "@/lib/booking/bookingPage.server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Book a call", robots: { index: false, follow: false } };

/** The page a lead opens from `{{booking_link}}`: pick a time, and the meeting is made on the organization's own Google Meet, Zoom or Teams. */
export default async function BookPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const page = await loadBookingPage(code);
  if (!page) notFound();
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-weak-50 px-4 py-10">
      <div className="w-full max-w-lg bg-bg-white-0 border border-stroke-soft-200 rounded-2xl shadow-sm p-6 sm:p-8">
        <BookingClient code={code} initial={page} />
      </div>
    </div>
  );
}

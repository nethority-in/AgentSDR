import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "AI phone calls · AgentSDR", template: "%s · AgentSDR" },
  description: "Call ordinary phone numbers with the AI agent",
};

export default function PhoneCallsLayout({ children }: { children: React.ReactNode }) {
  return <main className="relative h-full overflow-auto bg-bg-white-0 px-4 py-5 text-text-strong-950 sm:px-6 sm:py-6 lg:px-8">{children}</main>;
}

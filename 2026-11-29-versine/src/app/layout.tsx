import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Versine clone",
  description: "Independent learning clone: an agent wallet with an MCP server (mock ledger, no real money).",
};

const links = [
  ["/", "Home"], ["/approvals", "Approvals"], ["/rules", "Rules"], ["/activity", "Activity"], ["/assistants/new", "Connect assistant"], ["/try", "Try it"],
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-sm">
            <span className="font-bold">versine<span className="text-slate-400">-clone</span></span>
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="text-slate-600 hover:text-slate-900">{label}</Link>
            ))}
            <span className="ml-auto text-xs text-slate-400">mock ledger, no real money</span>
          </nav>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}

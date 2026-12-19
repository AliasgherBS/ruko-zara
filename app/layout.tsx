import type { Metadata, Viewport } from "next";
import "./globals.css";

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: "Ruko Zara · Read it before you say yes",
  description: "Drop in an offer letter, bill or message. Ruko Zara shows what it says, what it leaves out and what to ask, with the exact line behind every flag.",
  applicationName: "Ruko Zara",
  openGraph: { title: "Ruko Zara · Read it before you say yes", description: "What it says, what it skips, and what to ask. With receipts.", type: "website", siteName: "Ruko Zara" },
  twitter: { card: "summary_large_image", title: "Ruko Zara · Read it before you say yes", description: "What it says, what it skips, and what to ask. With receipts." },
};
export const viewport: Viewport = { themeColor: "#5577BB", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ruko Zara · Think twice. Know better.",
  description: "Before you sign, buy, accept or reply: Ruko Zara reads the document, shows what it says and what it leaves out, with the exact line behind every flag.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#5577BB", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-ibm-plex-sans",
});

export const metadata: Metadata = {
  title: {
    default: "StockLedger",
    template: "%s | StockLedger",
  },
  description: "Modular inventory, sales, and profit tracking for businesses.",
  manifest: "/manifest.json",
  applicationName: "StockLedger",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "StockLedger",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f6" },
    { media: "(prefers-color-scheme: dark)", color: "#121a18" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={ibmPlexSans.variable}>
      <body className="min-h-dvh bg-canvas text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}

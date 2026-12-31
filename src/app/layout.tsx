import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { appearanceScript } from "@/lib/appearance";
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
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={ibmPlexSans.variable} data-palette="cherry" data-mode="system" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
      </head>
      <body className="min-h-dvh bg-canvas text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}

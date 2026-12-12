import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import type { ReactNode } from "react";
import "./globals.css";
import RegisterSW from "@/pwa/register-sw";
import InstallPrompt from "@/pwa/components/InstallPrompt";
import OfflineBanner from "@/pwa/components/OfflineBanner";
import PendingSyncBadge from "@/pwa/components/PendingSyncBadge";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "Ops Inventory · Snackible", template: "%s · Ops Inventory" },
  description: "Snackible operations: inward, packing, hampers, QC and dispatch.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Ops Inventory" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf5ea" },
    { media: "(prefers-color-scheme: dark)", color: "#14171a" },
  ],
};

const themeInitScript = `
try {
  var saved = localStorage.getItem('theme');
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (dark) document.documentElement.classList.add('dark');
} catch (e) {}
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-full font-sans">
        <RegisterSW />
        <Script id="theme-init" strategy="beforeInteractive">
          {themeInitScript}
        </Script>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <div className="pointer-events-none fixed inset-x-0 top-[3.5rem] z-30 flex flex-col items-center gap-1.5 px-3">
          <PendingSyncBadge />
          <OfflineBanner />
        </div>
        <InstallPrompt />
        {children}
      </body>
    </html>
  );
}

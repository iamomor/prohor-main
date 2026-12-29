import type { Metadata, Viewport } from "next";
import "./globals.css";
import { homepagePreferenceBootstrap } from "@/components/marketing/preference-bootstrap";
import { PreferenceRuntime } from "@/features/adapt/components/PreferenceRuntime";
import { LazyProhorVoice } from "@/features/voice/LazyProhorVoice";
import { VoiceStartLink } from "@/features/voice/VoiceStartLink";

export const metadata: Metadata = {
  title: { default: "PROHOR | Your care, your way", template: "%s | PROHOR" },
  description:
    "Universal Adaptive AI Maternal & Child Care Ecosystem for Bangladesh.",
  applicationName: "PROHOR",
  appleWebApp: { capable: true, title: "PROHOR", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFCF5",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Default language is Bangla everywhere except the homepage; the bootstrap
  // script in body sets the saved choice (or English on /) before first paint.
  return (
    <html lang="bn" data-theme="quiet-garden" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* Same families/weights as before, but fetched in parallel with
            the page CSS instead of serialized behind a CSS @import. */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Hind+Siliguri:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@400;500;600;700&family=Roboto+Slab:wght@400;500;600;700;800&family=Rubik:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body suppressHydrationWarning><script dangerouslySetInnerHTML={{ __html: homepagePreferenceBootstrap }} /><PreferenceRuntime /><VoiceStartLink />{children}<LazyProhorVoice /></body>
    </html>
  );
}

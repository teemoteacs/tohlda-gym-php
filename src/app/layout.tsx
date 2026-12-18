import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "TOHLDA Fitness Gym", template: "%s | TOHLDA Fitness Gym" },
  description: "Multi-branch staff login, member directory, attendance check-in, and status tracker for TOHLDA Fitness Gym.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#f4f4f4" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/assets/fonts/geist-latin-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href="/assets/app.css" />
        <link rel="stylesheet" href="/assets/css/charts.css" />
        <link rel="stylesheet" href="/assets/css/overview.css" />
        <link rel="stylesheet" href="/assets/css/members.css" />
        <link rel="stylesheet" href="/assets/css/attendance.css" />
        <link rel="stylesheet" href="/assets/css/reminders.css" />
        <link rel="stylesheet" href="/assets/css/login.css" />
        <link rel="stylesheet" href="/assets/css/intro.css" />
        <link rel="stylesheet" href="/assets/css/kiosk.css" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('tohlda-gym:theme');if(t==='light')document.documentElement.dataset.theme='light';}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import localFont from "next/font/local";
import { SiteGate } from "@/components/SiteGate";
import "./globals.css";

// The fonts live in app/fonts (latin, variable weight), so they load the same
// every time, even offline. Downloading them from Google on each compile
// sometimes failed and the page fell back to a system font.
const bricolage = localFont({
  src: "./fonts/bricolage-grotesque.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
});

const schibsted = localFont({
  src: "./fonts/schibsted-grotesk.woff2",
  variable: "--font-schibsted",
  weight: "400 900",
  display: "swap",
});

const martian = localFont({
  src: "./fonts/martian-mono.woff2",
  variable: "--font-martian",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pinnly",
  description: "Your Personal Wall for Everyone's Words",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${schibsted.variable} ${martian.variable} h-full`}
    >
      <body className="min-h-full flex flex-col">
        <SiteGate>{children}</SiteGate>
      </body>
    </html>
  );
}

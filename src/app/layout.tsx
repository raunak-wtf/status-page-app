import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Status Page — Open-Source Incident & Uptime Platform",
  description:
    "Self-hostable open-source status page built with Next.js, Neon PostgreSQL, Cloudflare R2, and Resend.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} dark`}
    >
      <body className="min-h-screen bg-black text-zinc-100 antialiased selection:bg-[#1CD86A]/25 selection:text-[#1CD86A]">
        {children}
      </body>
    </html>
  );
}

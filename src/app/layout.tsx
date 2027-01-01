import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Status Page",
  description: "Open-source self-hostable status page platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

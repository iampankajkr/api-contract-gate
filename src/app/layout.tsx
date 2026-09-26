import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "API Contract Gate",
  description: "Validate API responses against approved frontend contracts.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

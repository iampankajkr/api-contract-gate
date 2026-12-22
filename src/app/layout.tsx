import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "API Contract Gate", template: "%s · API Contract Gate" },
  description: "Check that an API returns the JSON you agreed on.",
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

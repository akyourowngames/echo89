import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Echo98 — Music, remembered",
  description: "A future-facing, local-first music player with a classic soul.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

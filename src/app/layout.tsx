import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VideoSchema — AI Video Editor",
  description: "AI menyusun JSON, kamu yang memutuskan bentuk akhirnya.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BiteLog",
  description: "Your personal nutrition diary.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

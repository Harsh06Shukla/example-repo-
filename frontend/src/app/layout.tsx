import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const notoHindi = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hindi",
});

export const metadata: Metadata = {
  title: "Dharti Agri Rentals — Fleet & Operations Platform",
  description:
    "Unified farm machinery rental management, dispatch scheduling, field operations, and billing platform for Dharti Agri Rentals, Indore.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#14532D",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${notoHindi.variable}`}>
      <body className="font-sans antialiased min-h-screen bg-earth-50 text-earth-900">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}

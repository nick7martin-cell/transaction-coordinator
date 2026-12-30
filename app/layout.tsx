import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { WorkspaceProvider } from "@/components/workspace/workspace-provider";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Handled — Transaction Coordinator",
  description:
    "Extract and manage real estate purchase agreement terms for transaction coordinators.",
  icons: {
    icon: "/favicon.png",
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-ink font-sans font-normal">
        <WorkspaceProvider>{children}</WorkspaceProvider>
      </body>
    </html>
  );
}

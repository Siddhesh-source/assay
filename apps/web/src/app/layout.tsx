import { StreakDefs } from "@assay/ui";
import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { StyleNonce } from "../components/style-nonce";
import "./globals.css";

// One family in two widths: normal for text, wider for headings (font-display).
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Assay", template: "%s · Assay" },
  description: "SOC 2 readiness that detects, records, fixes and re-tests.",
};

// No data-theme here: the OS preference decides until the user pins one (tokens.css).
// Reading the nonce makes every page render per request, which a nonce-based CSP needs (proxy.ts).
export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${archivo.variable} ${jetbrainsMono.variable}`}>
      <body>
        <StreakDefs />
        <StyleNonce nonce={nonce} />
        {children}
      </body>
    </html>
  );
}

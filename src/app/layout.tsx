import type { Metadata } from "next"
import { NextIntlClientProvider } from "next-intl"
import { getLocale } from "next-intl/server"
import { Geist, Geist_Mono } from "next/font/google"
import "./globals.css"

import { ModalProvider } from "@/components/providers/modal-provider"
import { QueryProvider } from "@/components/providers/query-provider"
import { ThemeProvider } from "@/components/providers/theme-provider"
import { Toaster } from "@/components/ui/sonner"

import { getSiteUrl } from "./(marketing)/_config/site-url"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

// Default (non-localized) metadata — localized metadata is deferred until URL-based i18n is adopted.
// `metadataBase` makes every relative canonical/OpenGraph URL absolute; the OpenGraph/Twitter defaults
// + the generated `opengraph-image` apply site-wide, and marketing pages layer per-page titles on top
// via `generateMetadata` (FT-110).
export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  applicationName: "Plate Optimizer",
  title: {
    default: "Plate Optimizer",
    template: "%s · Plate Optimizer",
  },
  description: "Automated sheet nesting for steel fabrication — minimize material waste.",
  openGraph: {
    siteName: "Plate Optimizer",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground flex min-h-screen flex-col antialiased">
        <NextIntlClientProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="dark"
            enableSystem
            disableTransitionOnChange
          >
            <QueryProvider>
              <ModalProvider>{children}</ModalProvider>
            </QueryProvider>
          </ThemeProvider>
          <Toaster />
        </NextIntlClientProvider>
      </body>
    </html>
  )
}

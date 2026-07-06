"use client"

import { ThemeProvider as NextThemesProvider } from "next-themes"
import type { ComponentProps } from "react"

/**
 * App theme provider (dark-first). Wraps next-themes; configured in the root layout
 * with `attribute="class"`, `defaultTheme="dark"`, `enableSystem`.
 */
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>
}

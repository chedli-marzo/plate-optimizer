"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        // Subtle, professional status toasts: neutral by default; success/error/
        // warning use a faint tinted background with a colored border + icon/text.
        classNames: {
          toast: "cn-toast",
          success: "bg-[var(--toast-success-bg)]! border-success! text-success!",
          error: "bg-[var(--toast-error-bg)]! border-destructive! text-destructive!",
          warning: "bg-[var(--toast-warning-bg)]! border-warning! text-warning!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

"use client"

import { useState } from "react"
import { Loader2, LogOut, Settings, User } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { signOut } from "@/lib/auth-client"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { cn } from "@/lib/utils"

/** First letters of up to two name words, else the email initial — a dependency-free avatar. */
const initials = (name: string, email: string): string => {
  const fromName = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("")
  return fromName || email[0]?.toUpperCase() || "?"
}

/**
 * User avatar + account menu (FT-090 redesign). Client. Shows an initials avatar; the dropdown carries
 * the signed-in name/email, a link to settings, and sign-out. Sign-out reuses the `LogoutButton`
 * discipline (await `signOut`, stay put + toast on failure, refresh + replace to /login on success) —
 * never claims success while the session may still be valid.
 */
export function UserMenu({
  user,
  compact = false,
}: {
  user: { name: string; email: string; image?: string | null }
  compact?: boolean
}) {
  const t = useTranslations("nav")
  const tAuth = useTranslations("auth")
  const router = useRouter()
  const [pending, setPending] = useState(false)

  const onSignOut = async () => {
    if (pending) return
    setPending(true)
    try {
      const { error } = await signOut()
      if (error) {
        toast.error(tAuth("errors.logoutFailed"))
        setPending(false)
        return
      }
      router.refresh()
      router.replace(AUTH_ROUTES.login)
    } catch {
      toast.error(tAuth("errors.logoutFailed"))
      setPending(false)
    }
  }

  const avatar = (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
    >
      {initials(user.name, user.email)}
    </span>
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={cn("h-auto gap-2 p-1", !compact && "pr-2")}
          aria-label={t("account")}
        >
          {avatar}
          {!compact && (
            <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:inline">
              {user.name}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{user.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={AUTH_ROUTES.settings}>
            <Settings className="size-4" aria-hidden /> {t("settings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={AUTH_ROUTES.dashboard}>
            <User className="size-4" aria-hidden /> {t("dashboard")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault()
            void onSignOut()
          }}
          disabled={pending}
          aria-busy={pending}
          variant="destructive"
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <LogOut className="size-4" aria-hidden />
          )}
          {tAuth("actions.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

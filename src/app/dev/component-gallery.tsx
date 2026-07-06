"use client"

import type { ReactNode } from "react"
import { useState } from "react"
import { toast } from "sonner"

import { LocaleSwitcher } from "@/components/locale-switcher"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useModal } from "@/hooks/use-modal"
import { featureFlags } from "@/lib/flags"
import { LogoutButton } from "@/modules/auth/components/logout-button"

type Entry = { id: string; label: string; render: () => ReactNode }

function ModalDemo() {
  const { showConfirm, showDialog } = useModal()

  return (
    <div className="space-y-6">
      <Row label="Confirm (via useModal)">
        <Button
          variant="destructive"
          onClick={async () => {
            const ok = await showConfirm({
              title: "Delete project?",
              description: "This action cannot be undone.",
              destructive: true,
            })
            toast(ok ? "Confirmed" : "Cancelled")
          }}
        >
          Delete…
        </Button>
      </Row>
      <Row label="Dialog (via useModal)">
        <Button
          variant="outline"
          onClick={() =>
            showDialog({
              title: "Example dialog",
              description: "Opened imperatively through the global modal provider.",
            })
          }
        >
          Open dialog
        </Button>
      </Row>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-sm">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}

const ENTRIES: Entry[] = [
  {
    id: "logout",
    label: "Logout",
    render: () => (
      <Row label="Sign out">
        <LogoutButton />
      </Row>
    ),
  },
  {
    id: "button",
    label: "Button",
    render: () => (
      <div className="space-y-6">
        <Row label="Variants">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
        </Row>
        <Row label="Sizes">
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
        </Row>
        <Row label="Disabled">
          <Button disabled>Disabled</Button>
          <Button variant="outline" disabled>
            Disabled
          </Button>
        </Row>
      </div>
    ),
  },
  {
    id: "theme",
    label: "Theme Toggle",
    render: () => (
      <Row label="Light / Dark / System">
        <ThemeToggle />
      </Row>
    ),
  },
  {
    id: "locale",
    label: "Locale Switcher",
    render: () => (
      <Row label="en / fr">
        <LocaleSwitcher />
      </Row>
    ),
  },
  {
    id: "dropdown",
    label: "Dropdown Menu",
    render: () => (
      <Row label="Menu">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Open menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Actions</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem>Edit</DropdownMenuItem>
            <DropdownMenuItem>Duplicate</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive">Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Row>
    ),
  },
  {
    id: "dialog",
    label: "Dialog",
    render: () => (
      <Row label="Modal dialog">
        <Dialog>
          <DialogTrigger asChild>
            <Button>Open dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Dialog title</DialogTitle>
              <DialogDescription>Example dialog content.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline">Cancel</Button>
              <Button>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Row>
    ),
  },
  {
    id: "alert",
    label: "Alert Dialog",
    render: () => (
      <Row label="Destructive confirm">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Delete…</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you sure?</AlertDialogTitle>
              <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Row>
    ),
  },
  {
    id: "modal",
    label: "Modal (useModal)",
    render: () => <ModalDemo />,
  },
  {
    id: "skeleton",
    label: "Skeleton",
    render: () => (
      <div className="space-y-6">
        <Row label="Primitives">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="size-12 rounded-full" />
        </Row>
        <Row label="loading.tsx layout (approximation)">
          <div className="w-full max-w-lg space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-4 w-64" />
            </div>
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          </div>
        </Row>
      </div>
    ),
  },
  {
    id: "flags",
    label: "Feature Flags",
    render: () => {
      const flags = featureFlags.all()
      return (
        <Row label="Current states (static per deployment — ADR-009)">
          <div className="w-full max-w-md space-y-2">
            {Object.entries(flags).map(([name, enabled]) => (
              <div
                key={name}
                className="flex items-center justify-between rounded-md border px-3 py-2"
              >
                <span className="font-mono text-sm">{name}</span>
                <span
                  className={
                    enabled
                      ? "text-success text-xs font-medium"
                      : "text-muted-foreground text-xs font-medium"
                  }
                >
                  {enabled ? "on" : "off"}
                </span>
              </div>
            ))}
          </div>
        </Row>
      )
    },
  },
  {
    id: "toast",
    label: "Toast (Sonner)",
    render: () => (
      <Row label="Fire toasts">
        <Button onClick={() => toast("Event created")}>Default</Button>
        <Button variant="outline" onClick={() => toast.success("Saved")}>
          Success
        </Button>
        <Button variant="destructive" onClick={() => toast.error("Something failed")}>
          Error
        </Button>
      </Row>
    ),
  },
]

export function ComponentGallery() {
  const [selected, setSelected] = useState<string>("button")
  const active = ENTRIES.find((entry) => entry.id === selected)

  return (
    <div className="flex min-h-screen">
      <aside className="bg-card w-56 shrink-0 border-r p-4">
        <h1 className="text-sm font-semibold">Component Gallery</h1>
        <p className="text-muted-foreground mb-4 text-xs">Local dev only</p>
        <nav className="flex flex-col gap-1">
          {ENTRIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setSelected(entry.id)}
              className={
                entry.id === selected
                  ? "bg-accent text-accent-foreground rounded-md px-3 py-2 text-left text-sm"
                  : "hover:bg-accent/50 rounded-md px-3 py-2 text-left text-sm transition-colors"
              }
            >
              {entry.label}
            </button>
          ))}
        </nav>
        <div className="mt-6 flex items-center gap-2 border-t pt-4">
          <ThemeToggle />
          <LocaleSwitcher />
        </div>
      </aside>

      <main className="flex-1 p-8">
        <h2 className="mb-6 text-xl font-semibold">{active?.label}</h2>
        {active?.render()}
      </main>
    </div>
  )
}

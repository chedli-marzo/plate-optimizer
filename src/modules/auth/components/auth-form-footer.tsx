import Link from "next/link"

/**
 * Footer row for the auth pages (FT-010 · R5): a prompt + a link to the other flow
 * (e.g. "Already have an account? Sign in").
 */
export function AuthFormFooter({
  prompt,
  linkLabel,
  href,
}: {
  prompt: string
  linkLabel: string
  href: string
}) {
  return (
    <p className="text-muted-foreground mt-6 text-center text-sm">
      {prompt}{" "}
      <Link href={href} className="text-primary font-medium underline-offset-4 hover:underline">
        {linkLabel}
      </Link>
    </p>
  )
}

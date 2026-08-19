interface EmailChangeEmailProps {
  url: string
}

export function EmailChangeEmail({ url }: EmailChangeEmailProps) {
  return (
    <div style={{ fontFamily: "Arial, sans-serif", padding: "20px" }}>
      <h2>Your email address change was requested</h2>
      <p>
        We received a request to change the email address on your account. If this was you, no
        action is needed — follow the verification link sent to your new address to complete the
        change.
      </p>
      <a
        href={url}
        style={{
          display: "inline-block",
          padding: "12px 24px",
          backgroundColor: "#2563eb",
          color: "#ffffff",
          textDecoration: "none",
          borderRadius: "6px",
          marginTop: "16px",
        }}
      >
        Review account activity
      </a>
      <p style={{ marginTop: "24px", color: "#666666", fontSize: "14px" }}>
        If you didn&apos;t request this change, secure your account by resetting your password
        immediately.
      </p>
    </div>
  )
}

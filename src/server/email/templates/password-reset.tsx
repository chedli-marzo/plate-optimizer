interface PasswordResetEmailProps {
  url: string
}

export function PasswordResetEmail({ url }: PasswordResetEmailProps) {
  return (
    <div style={{ fontFamily: "Arial, sans-serif", padding: "20px" }}>
      <h2>Reset your password</h2>
      <p>Click the link below to reset your password:</p>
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
        Reset Password
      </a>
      <p style={{ marginTop: "24px", color: "#666666", fontSize: "14px" }}>
        If you didn&apos;t request this, you can safely ignore this email.
      </p>
    </div>
  )
}

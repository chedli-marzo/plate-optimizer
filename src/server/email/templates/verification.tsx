interface VerificationEmailProps {
  url: string
}

export function VerificationEmail({ url }: VerificationEmailProps) {
  return (
    <div style={{ fontFamily: "Arial, sans-serif", padding: "20px" }}>
      <h2>Verify your email address</h2>
      <p>Click the link below to verify your email address:</p>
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
        Verify Email
      </a>
      <p style={{ marginTop: "24px", color: "#666666", fontSize: "14px" }}>
        If you didn&apos;t request this, you can safely ignore this email.
      </p>
    </div>
  )
}

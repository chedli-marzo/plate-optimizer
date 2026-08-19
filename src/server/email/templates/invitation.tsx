interface InvitationEmailProps {
  organizationName: string
  inviterName: string
  invitationUrl: string
}

export function InvitationEmail({
  organizationName,
  inviterName,
  invitationUrl,
}: InvitationEmailProps) {
  return (
    <div style={{ fontFamily: "Arial, sans-serif", padding: "20px" }}>
      <h2>You&apos;ve been invited!</h2>
      <p>
        {inviterName} has invited you to join <strong>{organizationName}</strong>.
      </p>
      <a
        href={invitationUrl}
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
        Accept Invitation
      </a>
      <p style={{ marginTop: "24px", color: "#666666", fontSize: "14px" }}>
        If you don&apos;t want to join, you can safely ignore this email.
      </p>
    </div>
  )
}

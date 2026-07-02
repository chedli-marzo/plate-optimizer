import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components"

/**
 * Shared presentational template for transactional auth emails (FT-010 · R4).
 *
 * **Presentation only** — every user-facing string arrives as a prop (resolved +
 * localized by the render layer). Knows nothing about subjects, locales, tokens, or
 * transport. Verification and password-reset are structurally identical (one heading,
 * one body, one CTA button, one ignore note), so they share this single component.
 *
 * Email clients require inline styles and do not support the app's Tailwind/dark-mode
 * tokens, so styles here are intentionally inline and self-contained.
 */
export interface AuthActionEmailProps {
  readonly previewText: string
  readonly heading: string
  readonly body: string
  readonly ctaLabel: string
  readonly url: string
  readonly ignoreText: string
}

const main = { backgroundColor: "#f4f4f5", fontFamily: "Arial, sans-serif" }
const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "32px",
  maxWidth: "480px",
  borderRadius: "8px",
}
const headingStyle = { fontSize: "20px", fontWeight: "bold", color: "#18181b" }
const text = { fontSize: "14px", lineHeight: "24px", color: "#3f3f46" }
const button = {
  backgroundColor: "#2563eb",
  color: "#ffffff",
  borderRadius: "6px",
  padding: "12px 20px",
  fontSize: "14px",
  fontWeight: "bold",
  textDecoration: "none",
  display: "inline-block",
}
const hr = { borderColor: "#e4e4e7", margin: "24px 0" }
const muted = { fontSize: "12px", lineHeight: "20px", color: "#71717a" }

export function AuthActionEmail({
  previewText,
  heading,
  body,
  ctaLabel,
  url,
  ignoreText,
}: AuthActionEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={headingStyle}>{heading}</Heading>
          <Text style={text}>{body}</Text>
          <Section style={{ textAlign: "center", margin: "24px 0" }}>
            <Button href={url} style={button}>
              {ctaLabel}
            </Button>
          </Section>
          <Hr style={hr} />
          <Text style={muted}>{ignoreText}</Text>
        </Container>
      </Body>
    </Html>
  )
}

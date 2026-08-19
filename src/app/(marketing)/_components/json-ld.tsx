/**
 * Renders a JSON-LD `<script>` (FT-110). Accepts one object or an array of schema.org objects. The
 * payload is our own trusted, build-time content; `<` is still escaped to `<` as defence-in-depth
 * so no value can ever break out of the script element. Server-safe.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c")
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}

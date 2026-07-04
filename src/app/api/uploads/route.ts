import { NextResponse } from "next/server"

import { toUploadedFileView } from "@/modules/uploads/uploaded-file-view"
import { projectIdParamSchema } from "@/modules/uploads/validators"
import { env } from "@/config/env"
import { getServerSession } from "@/server/auth/session"
import { uploadService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, payloadTooLarge, unauthorized, uploadErrorResponse } from "./http"

/**
 * Upload collection API (FT-030 · R5). Thin transport over `uploadService`: authenticate →
 * validate well-formedness (R3 `projectIdParamSchema`) → call the service → map the `Result`. No
 * business logic here (ownership, per-file content, count all live in the service). The Node
 * runtime is required for file handling + Prisma; the session read makes every response dynamic.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Absolute upper bound on a well-formed batch body, before multipart overhead (see below). */
const MAX_BATCH_BYTES = env.MAX_UPLOAD_BYTES * env.MAX_UPLOAD_FILES

export const POST = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  // Coarse early rejection of the obviously-huge, before buffering the body. Deliberately loose: a
  // multipart body is always larger than its raw bytes (boundaries, part headers, filenames), so a
  // request slightly over the ceiling still passes here — the real per-file cap is enforced in the
  // service post-parse. Best-effort besides: `Content-Length` can be absent or spoofed.
  const contentLength = Number(request.headers.get("content-length"))
  if (Number.isFinite(contentLength) && contentLength > MAX_BATCH_BYTES) return payloadTooLarge()

  const form = await request.formData()

  const parsed = projectIdParamSchema.safeParse({ projectId: form.get("projectId") })
  if (!parsed.success) return badRequest()

  // Ignore any non-File entries under `files` (a client could mix in text fields); map each real
  // file to the service's input shape.
  const files = await Promise.all(
    form
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File)
      .map(async (file) => ({
        filename: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      })),
  )

  const result = await uploadService.upload(session.user.id, parsed.data.projectId, files)
  if (!result.ok) return uploadErrorResponse(result.error)

  // A processed batch always returns the `{ uploaded, rejected }` body with a 2xx: 201 when at
  // least one file was created, 200 when every file was individually rejected (nothing created).
  const status = result.value.uploaded.length > 0 ? 201 : 200
  return NextResponse.json(result.value, { status })
})

export const GET = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  const params = new URL(request.url).searchParams
  const parsed = projectIdParamSchema.safeParse({ projectId: params.get("projectId") })
  if (!parsed.success) return badRequest()

  const result = await uploadService.list(session.user.id, parsed.data.projectId)
  if (!result.ok) return uploadErrorResponse(result.error)

  return NextResponse.json({ files: result.value.map(toUploadedFileView) })
})

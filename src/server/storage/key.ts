/**
 * Opaque, immutable object-storage key builder (FT-030 · R2) — the single place keys are
 * minted. Built from **server-generated cuids only** (never the user's filename), so there is
 * no path-traversal or collision surface. `.dxf` is fixed (the only MVP format). Keys are
 * immutable: a new upload always mints a fresh `fileId`, hence a fresh key — nothing is renamed
 * or overwritten (enforced by the `UploadedFile.storageKey @unique` column — R1).
 */
export const buildStorageKey = ({
  projectId,
  fileId,
}: {
  readonly projectId: string
  readonly fileId: string
}): string => `projects/${projectId}/uploads/${fileId}.dxf`

/**
 * Reports locally-verified cites to sponsor telemetry (POST /api/sponsors/claims)
 * so Sponsor Pulse counts every cite — including replay-mode events the backend
 * never verified. Server-verified claims are NOT reported (already counted at
 * guardrails.verify_output). Deduped per cite string, batched, fire-and-forget.
 */
const seen = new Set<string>()
let pendingVerified = 0
let pendingFlagged = 0
let timer = 0

function flush() {
  timer = 0
  const body = JSON.stringify({ verified: pendingVerified, flagged: pendingFlagged })
  pendingVerified = 0
  pendingFlagged = 0
  void fetch('/api/sponsors/claims', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => undefined) // offline / endpoint absent — telemetry is best-effort
}

/** Count one locally-verified cite (once per unique cite marker). */
export function reportLocalCite(citeRaw: string, verified: boolean) {
  if (seen.has(citeRaw)) return
  seen.add(citeRaw)
  if (verified) pendingVerified += 1
  else pendingFlagged += 1
  if (!timer) timer = window.setTimeout(flush, 1200)
}

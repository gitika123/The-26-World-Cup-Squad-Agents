/**
 * Minimal fetch-streamed SSE consumer (shared by the Scout screen).
 * Parses `data: {json}\n\n` blocks per CONTRACTS.md §5.
 */
import type { CommitteeEvent } from '../types'

export async function consumeSSE(
  res: Response,
  onEvent: (ev: CommitteeEvent) => void,
  cancelled: () => boolean,
): Promise<void> {
  if (!res.body) throw new Error('no response body')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (cancelled()) {
      await reader.cancel().catch(() => undefined)
      return
    }
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      for (const line of block.split('\n')) {
        const t = line.trim()
        if (!t.startsWith('data:')) continue
        try {
          onEvent(JSON.parse(t.slice(5).trim()) as CommitteeEvent)
        } catch {
          /* malformed line — skip */
        }
      }
    }
  }
}

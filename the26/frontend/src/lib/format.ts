/**
 * Shared formatting helpers — tabular numbers everywhere, flag emoji lookup
 * for nation codes AND full names (Twemoji country-flags font is bundled),
 * and human labels for percentile stat keys.
 */

/** Integer with thousands separators — "2,610". */
export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

/** Fixed decimals — fmtDec(0.414, 2) → "0.41". */
export function fmtDec(n: number, digits = 2): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Flag emoji for a nation code ("USA") or full name ("United States"). */
const FLAGS: Record<string, string> = {
  USA: '🇺🇸', 'UNITED STATES': '🇺🇸', ENG: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', ENGLAND: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  MEX: '🇲🇽', MEXICO: '🇲🇽', CAN: '🇨🇦', CANADA: '🇨🇦',
  FRA: '🇫🇷', FRANCE: '🇫🇷', BRA: '🇧🇷', BRAZIL: '🇧🇷',
  ARG: '🇦🇷', ARGENTINA: '🇦🇷', GER: '🇩🇪', GERMANY: '🇩🇪',
  ESP: '🇪🇸', SPAIN: '🇪🇸', POR: '🇵🇹', PORTUGAL: '🇵🇹',
  JPN: '🇯🇵', JAPAN: '🇯🇵', MAR: '🇲🇦', MOROCCO: '🇲🇦',
  NED: '🇳🇱', NETHERLANDS: '🇳🇱', BEL: '🇧🇪', BELGIUM: '🇧🇪',
  ITA: '🇮🇹', ITALY: '🇮🇹', CRO: '🇭🇷', CROATIA: '🇭🇷',
  URU: '🇺🇾', URUGUAY: '🇺🇾', COL: '🇨🇴', COLOMBIA: '🇨🇴',
  KOR: '🇰🇷', 'SOUTH KOREA': '🇰🇷', AUS: '🇦🇺', AUSTRALIA: '🇦🇺',
  SUI: '🇨🇭', SWITZERLAND: '🇨🇭', DEN: '🇩🇰', DENMARK: '🇩🇰',
  SEN: '🇸🇳', SENEGAL: '🇸🇳', GHA: '🇬🇭', GHANA: '🇬🇭',
  NGA: '🇳🇬', NIGERIA: '🇳🇬', ECU: '🇪🇨', ECUADOR: '🇪🇨',
  POL: '🇵🇱', POLAND: '🇵🇱', SRB: '🇷🇸', SERBIA: '🇷🇸',
  WAL: '🏴󠁧󠁢󠁷󠁬󠁳󠁿', WALES: '🏴󠁧󠁢󠁷󠁬󠁳󠁿', SCO: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', SCOTLAND: '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
  NOR: '🇳🇴', NORWAY: '🇳🇴', SWE: '🇸🇪', SWEDEN: '🇸🇪',
  AUT: '🇦🇹', AUSTRIA: '🇦🇹', TUR: '🇹🇷', TURKEY: '🇹🇷',
  KSA: '🇸🇦', 'SAUDI ARABIA': '🇸🇦', IRN: '🇮🇷', IRAN: '🇮🇷',
  PAN: '🇵🇦', PANAMA: '🇵🇦', CRC: '🇨🇷', 'COSTA RICA': '🇨🇷',
  PAR: '🇵🇾', PARAGUAY: '🇵🇾', CHI: '🇨🇱', CHILE: '🇨🇱',
  PER: '🇵🇪', PERU: '🇵🇪', QAT: '🇶🇦', QATAR: '🇶🇦',
}

/**
 * @deprecated Emoji flags don't render on Windows Chrome — use the real SVG
 * `<Flag nation size />` component (src/components/Flag.tsx) in all UI.
 * Kept only for non-visual fallbacks / tests.
 */
export function nationFlag(nation: string): string {
  return FLAGS[nation.trim().toUpperCase()] ?? '🏳️'
}

/** "key_passes" → "Key passes". */
export function statLabel(key: string): string {
  const s = key.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Percentile → bar color class (gold elite, green solid, muted otherwise). */
export function pctColor(v: number): string {
  if (v >= 80) return 'bg-gold'
  if (v >= 55) return 'bg-agent-tactical'
  return 'bg-pitch-500'
}

/** Top-N percentile entries for a player, highest first. */
export function topPercentiles(
  percentiles: Record<string, number>,
  n: number,
): Array<{ key: string; value: number }> {
  return Object.entries(percentiles)
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, n)
}

/**
 * Nation → ISO-3166 alpha-2 (flagcdn.com) lookup for REAL SVG flags.
 * Emoji flags do not render on Windows Chrome — every flag in the UI should
 * go through <Flag> (src/components/Flag.tsx), which serves the local SVGs
 * downloaded into /public/flags by scripts/fetch_assets.mjs.
 *
 * Covers full English names, common alternate spellings, and 3-letter FIFA
 * codes for every nation that can appear in the data. UK home nations use
 * flagcdn's special codes: gb-eng / gb-sct / gb-wls / gb-nir.
 */

/** Canonical name → flagcdn iso2 code. Keys are UPPERCASE. */
const NATION_ISO2: Record<string, string> = {
  // --- hosts + home nations ---------------------------------------------
  'USA': 'us', 'UNITED STATES': 'us', 'UNITED STATES OF AMERICA': 'us', 'US': 'us',
  'ENGLAND': 'gb-eng', 'ENG': 'gb-eng',
  'SCOTLAND': 'gb-sct', 'SCO': 'gb-sct',
  'WALES': 'gb-wls', 'WAL': 'gb-wls',
  'NORTHERN IRELAND': 'gb-nir', 'NIR': 'gb-nir',
  'UNITED KINGDOM': 'gb', 'GREAT BRITAIN': 'gb',
  'MEXICO': 'mx', 'MEX': 'mx',
  'CANADA': 'ca', 'CAN': 'ca',
  // --- Europe -------------------------------------------------------------
  'FRANCE': 'fr', 'FRA': 'fr',
  'GERMANY': 'de', 'GER': 'de',
  'SPAIN': 'es', 'ESP': 'es',
  'PORTUGAL': 'pt', 'POR': 'pt',
  'NETHERLANDS': 'nl', 'NED': 'nl', 'HOLLAND': 'nl',
  'ITALY': 'it', 'ITA': 'it',
  'BELGIUM': 'be', 'BEL': 'be',
  'CROATIA': 'hr', 'CRO': 'hr',
  'SWITZERLAND': 'ch', 'SUI': 'ch',
  'AUSTRIA': 'at', 'AUT': 'at',
  'POLAND': 'pl', 'POL': 'pl',
  'DENMARK': 'dk', 'DEN': 'dk',
  'SWEDEN': 'se', 'SWE': 'se',
  'NORWAY': 'no', 'NOR': 'no',
  'SERBIA': 'rs', 'SRB': 'rs',
  'TURKEY': 'tr', 'TUR': 'tr', 'TÜRKIYE': 'tr', 'TURKIYE': 'tr',
  'UKRAINE': 'ua', 'UKR': 'ua',
  'GREECE': 'gr', 'GRE': 'gr',
  'CZECHIA': 'cz', 'CZECH REPUBLIC': 'cz', 'CZE': 'cz',
  'HUNGARY': 'hu', 'HUN': 'hu',
  'ROMANIA': 'ro', 'ROU': 'ro', 'ROM': 'ro',
  'SLOVAKIA': 'sk', 'SVK': 'sk',
  'SLOVENIA': 'si', 'SVN': 'si',
  'ALBANIA': 'al', 'ALB': 'al',
  'BOSNIA': 'ba', 'BOSNIA AND HERZEGOVINA': 'ba', 'BOSNIA & HERZEGOVINA': 'ba', 'BIH': 'ba',
  'NORTH MACEDONIA': 'mk', 'MKD': 'mk',
  'FINLAND': 'fi', 'FIN': 'fi',
  'ICELAND': 'is', 'ISL': 'is',
  'IRELAND': 'ie', 'REPUBLIC OF IRELAND': 'ie', 'IRL': 'ie',
  'RUSSIA': 'ru', 'RUS': 'ru',
  'GEORGIA': 'ge', 'GEO': 'ge',
  'MONTENEGRO': 'me', 'MNE': 'me',
  'KOSOVO': 'xk', 'KOS': 'xk',
  // --- South America -------------------------------------------------------
  'BRAZIL': 'br', 'BRA': 'br',
  'ARGENTINA': 'ar', 'ARG': 'ar',
  'URUGUAY': 'uy', 'URU': 'uy',
  'COLOMBIA': 'co', 'COL': 'co',
  'ECUADOR': 'ec', 'ECU': 'ec',
  'CHILE': 'cl', 'CHI': 'cl',
  'PERU': 'pe', 'PER': 'pe',
  'PARAGUAY': 'py', 'PAR': 'py',
  'VENEZUELA': 've', 'VEN': 've',
  'BOLIVIA': 'bo', 'BOL': 'bo',
  // --- CONCACAF -------------------------------------------------------------
  'COSTA RICA': 'cr', 'CRC': 'cr',
  'PANAMA': 'pa', 'PAN': 'pa',
  'JAMAICA': 'jm', 'JAM': 'jm',
  'HONDURAS': 'hn', 'HON': 'hn',
  'EL SALVADOR': 'sv', 'SLV': 'sv',
  'GUATEMALA': 'gt', 'GUA': 'gt',
  'HAITI': 'ht', 'HAI': 'ht',
  'TRINIDAD AND TOBAGO': 'tt', 'TRI': 'tt',
  'CURACAO': 'cw', 'CURAÇAO': 'cw', 'CUW': 'cw',
  // --- Africa ----------------------------------------------------------------
  'MOROCCO': 'ma', 'MAR': 'ma',
  'SENEGAL': 'sn', 'SEN': 'sn',
  'GHANA': 'gh', 'GHA': 'gh',
  'NIGERIA': 'ng', 'NGA': 'ng',
  'IVORY COAST': 'ci', "COTE D'IVOIRE": 'ci', "CÔTE D'IVOIRE": 'ci', 'CIV': 'ci',
  'CAMEROON': 'cm', 'CMR': 'cm',
  'EGYPT': 'eg', 'EGY': 'eg',
  'ALGERIA': 'dz', 'ALG': 'dz',
  'TUNISIA': 'tn', 'TUN': 'tn',
  'SOUTH AFRICA': 'za', 'RSA': 'za',
  'MALI': 'ml', 'MLI': 'ml',
  'DR CONGO': 'cd', 'DEMOCRATIC REPUBLIC OF THE CONGO': 'cd', 'COD': 'cd',
  'BURKINA FASO': 'bf', 'BFA': 'bf',
  'GUINEA': 'gn', 'GUI': 'gn',
  'GABON': 'ga', 'GAB': 'ga',
  'CAPE VERDE': 'cv', 'CABO VERDE': 'cv', 'CPV': 'cv',
  'ZAMBIA': 'zm', 'ZAM': 'zm',
  'ANGOLA': 'ao', 'ANG': 'ao',
  // --- Asia + Oceania ----------------------------------------------------------
  'JAPAN': 'jp', 'JPN': 'jp',
  'SOUTH KOREA': 'kr', 'KOREA REPUBLIC': 'kr', 'KOR': 'kr',
  'AUSTRALIA': 'au', 'AUS': 'au',
  'IRAN': 'ir', 'IR IRAN': 'ir', 'IRN': 'ir',
  'SAUDI ARABIA': 'sa', 'KSA': 'sa',
  'QATAR': 'qa', 'QAT': 'qa',
  'IRAQ': 'iq', 'IRQ': 'iq',
  'UZBEKISTAN': 'uz', 'UZB': 'uz',
  'JORDAN': 'jo', 'JOR': 'jo',
  'UNITED ARAB EMIRATES': 'ae', 'UAE': 'ae',
  'CHINA': 'cn', 'CHN': 'cn',
  'NEW ZEALAND': 'nz', 'NZL': 'nz',
}

/**
 * Resolve any nation label ("USA", "England", "Côte d'Ivoire", "GER", …)
 * to a flagcdn iso2 code, or null when unknown.
 */
export function nationToIso2(nation: string): string | null {
  if (!nation) return null
  const key = nation.trim().toUpperCase()
  return NATION_ISO2[key] ?? null
}

/** Local URL of the bundled SVG flag, or null for unknown nations. */
export function flagSrc(nation: string): string | null {
  const iso2 = nationToIso2(nation)
  return iso2 ? `/flags/${iso2}.svg` : null
}

/** Every distinct iso2 code we bundle (used by the prefetch script + tests). */
export function bundledIso2Codes(): string[] {
  return [...new Set(Object.values(NATION_ISO2))].sort()
}

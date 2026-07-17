"""nations.py — FBref nation-code (FIFA trigram) -> readable nation name.

FBref renders nationality as e.g. "us USA" / "eng ENG"; we keep the trigram and
map it to a readable name. The 12 CURATED World-Cup nations get their exact
demo-facing names; everything else gets a proper title-cased country name from
the map below, falling back to the raw trigram if unknown.
"""

from __future__ import annotations

import re
import unicodedata

CURATED_12 = ["USA", "England", "France", "Brazil", "Argentina", "Germany",
              "Spain", "Portugal", "Japan", "Morocco", "Mexico", "Canada"]

CODE_TO_NATION = {
    # --- curated 12 ---
    "USA": "USA", "ENG": "England", "FRA": "France", "BRA": "Brazil",
    "ARG": "Argentina", "GER": "Germany", "ESP": "Spain", "POR": "Portugal",
    "JPN": "Japan", "MAR": "Morocco", "MEX": "Mexico", "CAN": "Canada",
    # --- rest of the FBref universe ---
    "ALB": "Albania", "ALG": "Algeria", "AND": "Andorra", "ANG": "Angola",
    "ARM": "Armenia", "AUS": "Australia", "AUT": "Austria", "AZE": "Azerbaijan",
    "BDI": "Burundi", "BEL": "Belgium", "BEN": "Benin", "BER": "Bermuda",
    "BFA": "Burkina Faso", "BIH": "Bosnia and Herzegovina", "BLR": "Belarus",
    "BOL": "Bolivia", "BUL": "Bulgaria", "CGO": "Congo", "CHI": "Chile",
    "CHN": "China", "CIV": "Ivory Coast", "CMR": "Cameroon",
    "COD": "DR Congo", "COL": "Colombia", "COM": "Comoros",
    "CPV": "Cape Verde", "CRC": "Costa Rica", "CRO": "Croatia",
    "CTA": "Central African Republic", "CUB": "Cuba", "CUW": "Curacao",
    "CYP": "Cyprus", "CZE": "Czechia", "DEN": "Denmark",
    "DOM": "Dominican Republic", "ECU": "Ecuador", "EGY": "Egypt",
    "EQG": "Equatorial Guinea", "ERI": "Eritrea", "EST": "Estonia",
    "ETH": "Ethiopia", "FIN": "Finland", "FRO": "Faroe Islands",
    "GAB": "Gabon", "GAM": "Gambia", "GEO": "Georgia", "GHA": "Ghana",
    "GIB": "Gibraltar", "GLP": "Guadeloupe", "GNB": "Guinea-Bissau",
    "GRE": "Greece", "GRN": "Grenada", "GUF": "French Guiana",
    "GUI": "Guinea", "GUY": "Guyana", "HAI": "Haiti", "HON": "Honduras",
    "HUN": "Hungary", "IDN": "Indonesia", "IND": "India", "IRL": "Ireland",
    "IRN": "Iran", "IRQ": "Iraq", "ISL": "Iceland", "ISR": "Israel",
    "ITA": "Italy", "JAM": "Jamaica", "JOR": "Jordan", "KEN": "Kenya",
    "KOR": "South Korea", "KSA": "Saudi Arabia", "KVX": "Kosovo",
    "LBR": "Liberia", "LBY": "Libya", "LIE": "Liechtenstein",
    "LTU": "Lithuania", "LUX": "Luxembourg", "LVA": "Latvia",
    "MAD": "Madagascar", "MKD": "North Macedonia", "MLI": "Mali",
    "MLT": "Malta", "MNE": "Montenegro", "MOZ": "Mozambique",
    "MSR": "Montserrat", "MTN": "Mauritania", "MTQ": "Martinique",
    "NAM": "Namibia", "NCL": "New Caledonia", "NED": "Netherlands",
    "NGA": "Nigeria", "NIG": "Niger", "NIR": "Northern Ireland",
    "NOR": "Norway", "NZL": "New Zealand", "PAN": "Panama",
    "PAR": "Paraguay", "PER": "Peru", "PHI": "Philippines",
    "POL": "Poland", "PUR": "Puerto Rico", "QAT": "Qatar",
    "ROU": "Romania", "RSA": "South Africa", "RUS": "Russia",
    "RWA": "Rwanda", "SCO": "Scotland", "SEN": "Senegal", "SRB": "Serbia",
    "SLE": "Sierra Leone", "SUI": "Switzerland", "SUR": "Suriname",
    "SVK": "Slovakia", "SVN": "Slovenia", "SWE": "Sweden", "SYR": "Syria",
    "TAN": "Tanzania", "TOG": "Togo", "TRI": "Trinidad and Tobago",
    "TUN": "Tunisia", "TUR": "Turkey", "UGA": "Uganda", "UKR": "Ukraine",
    "URU": "Uruguay", "UZB": "Uzbekistan", "VEN": "Venezuela",
    "WAL": "Wales", "ZAM": "Zambia", "ZIM": "Zimbabwe",
}


def nation_from_fbref(raw: str) -> str:
    """'us USA' / 'eng ENG' / 'USA' -> readable nation name (fallback: trigram)."""
    if not raw:
        return "Unknown"
    code = raw.strip().split()[-1].upper()
    return CODE_TO_NATION.get(code, code)


def nation_slug(nation: str) -> str:
    """Readable nation -> player_id slug: 'USA'->'usa', 'Ivory Coast'->'ivory-coast'."""
    norm = unicodedata.normalize("NFKD", nation).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")
    return slug or "unknown"

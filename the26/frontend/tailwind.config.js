/** @type {import('tailwindcss').Config} */
// "Federation War Room" theme — binding design tokens from CONTRACTS.md §8.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        pitch: {
          950: '#0A1612', // background — near-black pitch green
          900: '#10201A', // panels
          800: '#16281F',
          700: '#1E3A2F', // borders
          500: '#2A5C45', // pitch lines
        },
        ink: {
          DEFAULT: '#EDF5F0', // text
          muted: '#8FA89C', // muted text
        },
        gold: {
          DEFAULT: '#C9A227', // trophies, picks, badges
          soft: '#E7C65A',
          deep: '#8F7218',
        },
        hot: {
          DEFAULT: '#E4572E', // dissent, injury
          soft: '#F07B57',
        },
        amber: {
          DEFAULT: '#E3B341', // ⚠ unverified citation chips (contract §8)
          dim: '#8A6A1F',
        },
        terminal: '#9ECFB6', // judges-panel raw JSON readout
        agent: {
          gaffer: '#C9A227',
          tactical: '#4C9F70',
          analyst: '#58A6FF',
          durability: '#D2A8FF',
          advocate: '#E4572E',
        },
      },
      fontFamily: {
        display: ['"Archivo Black"', '"Space Grotesk"', 'system-ui', 'sans-serif'],
        heading: ['"Twemoji Country Flags"', '"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        body: ['"Twemoji Country Flags"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        // landing page (monochrome marketing scope) only
        lsans: ['Inter', 'system-ui', 'sans-serif'],
        lserif: ['"Instrument Serif"', 'Georgia', 'serif'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(42, 92, 69, 0.35), 0 8px 32px rgba(0, 0, 0, 0.5)',
        'glow-gold': '0 0 18px rgba(201, 162, 39, 0.28), 0 0 46px rgba(201, 162, 39, 0.12)',
        'glow-hot': '0 0 18px rgba(228, 87, 46, 0.30)',
        card: '0 1px 0 rgba(237,245,240,0.04) inset, 0 10px 28px rgba(0,0,0,0.45)',
      },
      letterSpacing: {
        tightest: '-0.04em',
        broad: '0.18em',
      },
    },
  },
  plugins: [],
}

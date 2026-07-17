import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill'
// font copied from the package (its exports field hides the file from bundlers)
import flagFontUrl from './assets/TwemojiCountryFlags.woff2?url'
import './index.css'
import App from './App'
import './lib/voice' // Deepgram speech layer (self-mounting VoiceControls)

// Windows Chromium cannot render flag emojis natively — bundle the Twemoji
// country-flags font (offline, no CDN) so the nation grid looks right everywhere.
polyfillCountryFlagEmojis('Twemoji Country Flags', flagFontUrl)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

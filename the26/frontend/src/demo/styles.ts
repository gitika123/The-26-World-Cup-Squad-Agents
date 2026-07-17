/**
 * Scoped keyframes for the SHOWTIME layer, injected via <style> tags so no
 * existing stylesheet (index.css) needs editing. All names are d26-prefixed
 * to avoid collisions with the app's animation vocabulary.
 */

export const DIRECTOR_CSS = `
@keyframes d26-bar-in-top { from { transform: translateY(-101%); } to { transform: translateY(0); } }
@keyframes d26-bar-in-bottom { from { transform: translateY(101%); } to { transform: translateY(0); } }
@keyframes d26-bar-out-top { from { transform: translateY(0); } to { transform: translateY(-101%); } }
@keyframes d26-bar-out-bottom { from { transform: translateY(0); } to { transform: translateY(101%); } }
.d26-bar-top    { animation: d26-bar-in-top    .55s cubic-bezier(.22,1,.36,1) both; }
.d26-bar-bottom { animation: d26-bar-in-bottom .55s cubic-bezier(.22,1,.36,1) both; }
.d26-bar-top.d26-out    { animation: d26-bar-out-top    .5s cubic-bezier(.55,0,.55,.2) both; }
.d26-bar-bottom.d26-out { animation: d26-bar-out-bottom .5s cubic-bezier(.55,0,.55,.2) both; }

@keyframes d26-vignette-in { from { opacity: 0; } to { opacity: 1; } }
.d26-vignette {
  animation: d26-vignette-in .7s ease-out both;
  background: radial-gradient(ellipse at center, transparent 52%, rgba(4, 10, 8, .55) 100%);
}
.d26-vignette.d26-out { animation: d26-vignette-in .45s ease-in both reverse; }

@keyframes d26-finale-in {
  from { opacity: 0; transform: scale(.9) translateY(16px); filter: blur(4px); }
  to   { opacity: 1; transform: scale(1)  translateY(0);    filter: blur(0); }
}
.d26-finale { animation: d26-finale-in .7s cubic-bezier(.22,1,.36,1) both; }

@keyframes d26-lockup-sheen { from { background-position: -180% 0; } to { background-position: 280% 0; } }
.d26-lockup-sheen {
  background-image: linear-gradient(100deg, rgba(231,198,90,0) 42%, rgba(244,221,134,.95) 50%, rgba(231,198,90,0) 58%),
                    linear-gradient(160deg, #f4dd86 0%, #c9a227 38%, #8f7218 62%, #e7c65a 88%);
  background-size: 220% 100%, 100% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: d26-lockup-sheen 2.6s ease-in-out .4s infinite;
  filter: drop-shadow(0 2px 22px rgba(201,162,39,.35));
}

@keyframes d26-dot-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(201,162,39,.6); }
  60%      { box-shadow: 0 0 0 6px rgba(201,162,39,0); }
}
.d26-dot-active { animation: d26-dot-pulse 1.4s ease-out infinite; }
`

export const ROSTER_CSS = `
@keyframes d26-wave { 0%, 100% { transform: scaleY(.25); } 50% { transform: scaleY(1); } }
.d26-wave span {
  display: inline-block;
  width: 3px;
  border-radius: 2px;
  transform-origin: center;
  animation: d26-wave .8s ease-in-out infinite;
}
.d26-wave span:nth-child(2) { animation-delay: .12s; }
.d26-wave span:nth-child(3) { animation-delay: .24s; }
.d26-wave span:nth-child(4) { animation-delay: .36s; }

@keyframes d26-ignite {
  0%   { transform: scale(1); }
  30%  { transform: scale(1.16); }
  100% { transform: scale(1.06); }
}
.d26-ignite { animation: d26-ignite .35s cubic-bezier(.34,1.56,.64,1) both; }

/* demo-sync spotlight — soft gold halo on the persona the narration is about */
@keyframes d26-spot {
  0%, 100% { box-shadow: 0 0 0 2px rgba(201,162,39,.40), 0 0 14px rgba(201,162,39,.28); }
  50%      { box-shadow: 0 0 0 3px rgba(201,162,39,.85), 0 0 24px rgba(201,162,39,.50); }
}
.d26-spotlight { animation: d26-spot 1.7s ease-in-out infinite; }
`

export const SPONSOR_CSS = `
@keyframes d26-flash {
  0%   { transform: scale(1.22); text-shadow: 0 0 16px currentColor; }
  100% { transform: scale(1);    text-shadow: 0 0 0 transparent; }
}
.d26-flash { display: inline-block; animation: d26-flash .55s ease-out both; }
`

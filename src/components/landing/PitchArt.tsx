/**
 * Original football artwork drawn in code (no photo needed): a floodlit pitch seen from the stands, with a ball.
 * Used behind the landing page headline and banner when no photo has been chosen in Admin → Content.
 */
export function PitchArt({ className, ball = true }: { className?: string; ball?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      <defs>
        <linearGradient id="pa-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070f" />
          <stop offset="1" stopColor="#0b1430" />
        </linearGradient>
        <linearGradient id="pa-grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0c5a2a" />
          <stop offset="1" stopColor="#063d1b" />
        </linearGradient>
        <radialGradient id="pa-glow" cx="0.5" cy="0.47" r="0.5">
          <stop offset="0" stopColor="#ffd28a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd28a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="pa-ball" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9ced8" />
        </radialGradient>
      </defs>
      <rect width="1200" height="600" fill="url(#pa-sky)" />
      {/* floodlights */}
      {[150, 1050].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="70" rx="330" ry="260" fill="url(#pa-glow)" />
          <rect x={x - 3} y="60" width="6" height="210" fill="#1b2440" />
          <rect x={x - 34} y="44" width="68" height="26" rx="4" fill="#28335a" />
          {[-24, -8, 8, 24].map((d) => (
            <circle key={d} cx={x + d} cy="57" r="5" fill="#fff3d6" />
          ))}
        </g>
      ))}
      {/* stand */}
      <path d="M0 250 L1200 250 L1200 300 L0 300 Z" fill="#0d1226" />
      {Array.from({ length: 60 }, (_, i) => (
        <circle key={i} cx={10 + i * 20} cy={262 + (i % 3) * 9} r="3" fill={i % 5 === 0 ? "#ff9300" : "#2a3560"} opacity="0.8" />
      ))}
      {/* pitch in perspective, mown in stripes */}
      <path d="M0 300 L1200 300 L1200 600 L0 600 Z" fill="url(#pa-grass)" />
      {[0, 2, 4, 6, 8, 10].map((i) => (
        <path key={i} d={`M${600 + (i - 6) * 60} 300 L${600 + (i - 5) * 60} 300 L${600 + (i - 5) * 260} 600 L${600 + (i - 6) * 260} 600 Z`} fill="#ffffff" opacity="0.045" />
      ))}
      <g fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3">
        <path d="M240 318 L960 318 L1500 640 L-300 640 Z" />
        <path d="M600 318 L600 640" />
        <ellipse cx="600" cy="430" rx="150" ry="46" />
      </g>
      <circle cx="600" cy="430" r="4" fill="#ffffff" fillOpacity="0.7" />
      {ball && (
        <g transform="translate(868 492)">
          <ellipse cx="6" cy="44" rx="46" ry="9" fill="#000000" opacity="0.35" />
          <circle r="40" fill="url(#pa-ball)" />
          <g fill="#11162a">
            <path d="M0 -15 L14 -5 L9 12 L-9 12 L-14 -5 Z" />
            <path d="M-36 -14 L-24 -22 L-18 -8 L-28 2 L-39 -2 Z" />
            <path d="M36 -14 L24 -22 L18 -8 L28 2 L39 -2 Z" />
            <path d="M-12 34 L-8 22 L8 22 L12 34 L0 39 Z" />
            <path d="M-8 -38 L0 -30 L8 -38 L0 -40 Z" />
          </g>
          <g stroke="#11162a" strokeWidth="2" fill="none" opacity="0.6">
            <path d="M0 -15 L0 -30 M14 -5 L18 -8 M-14 -5 L-18 -8 M9 12 L8 22 M-9 12 L-8 22 M28 2 L26 22 L12 34 M-28 2 L-26 22 L-12 34" />
          </g>
        </g>
      )}
    </svg>
  );
}

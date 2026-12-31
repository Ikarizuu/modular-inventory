// Inline so each panel of the illustration follows the selected palette.
export function StockIllustration() {
  return (
    <svg width="100%" height="100%" preserveAspectRatio="xMidYMax meet" viewBox="0 0 520 384" fill="none" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <pattern id="floor" width="84" height="42" patternUnits="userSpaceOnUse">
          <path d="M0 0 84 42M84 0 0 42" stroke="var(--box-line)" strokeWidth=".7"/>
          <path d="M39 21h6m-3-3v6" stroke="var(--box-paper)"/>
        </pattern>
        <linearGradient id="fade" x2="0" y2="1">
          <stop stopColor="white" stopOpacity="0"/>
          <stop offset=".5" stopColor="white"/>
          <stop offset="1" stopColor="white" stopOpacity=".45"/>
        </linearGradient>
        <mask id="plane"><rect y="46" width="520" height="338" fill="url(#fade)"/></mask>
        <linearGradient id="edges">
          <stop stopColor="white" stopOpacity="0"/>
          <stop offset=".16" stopColor="white"/>
          <stop offset=".84" stopColor="white"/>
          <stop offset="1" stopColor="white" stopOpacity="0"/>
        </linearGradient>
        <mask id="grid"><rect width="520" height="384" fill="url(#edges)" mask="url(#plane)"/></mask>
        <g id="package" stroke="var(--box-line)" strokeWidth="1.45">
          <path fill="var(--box-side)" d="M-90 45v75l90 45 90-45V45"/>
          <path fill="var(--box-shade)" d="M0 90v75l90-45V45Z"/>
          <path fill="var(--box-top)" d="m0 0 90 45L0 90l-90-45Z"/>
          <path stroke="var(--box-line)" d="M0 90v75"/>
          <path fill="var(--box-tape)" stroke="none" d="m-55 28 20-10 90 45v23l-5-1-5 6-5-1-5 6V73Z"/>
          <path d="M-45 22.5 45 67.5" stroke="var(--box-shade)" strokeWidth="1"/>
          <g transform="matrix(1 .5 0 1 -81 61)" stroke="none" fill="var(--box-paper)">
            <rect width="32" height="24" rx="1"/>
            <path stroke="var(--box-shade)" d="M4 5h13M4 9h23M4 12h15M4 17h9M4 20h9"/>
            <path stroke="var(--box-shade)" d="M19 16v5m3-5v5m2-5v5m3-5v5" strokeWidth="2"/>
          </g>
          <g transform="matrix(1 -.5 0 1 64 109)" strokeWidth="1.8">
            <path d="M0 0h17M4-4v-12m-3 4 3-4 3 4m6 8v-12m-3 4 3-4 3 4"/>
          </g>
          <path d="m-82 110 22 11m-22-6 14 7" strokeWidth="1" opacity=".65"/>
        </g>
        <g id="slats" stroke="var(--box-line)" strokeWidth="1.4">
          <path d="M0 0h202v7H0zM0 19h202v6H0z" fill="var(--box-top)"/>
          <path d="M0 7h21v12H0zM91 7h20v12H91zM181 7h21v12h-21z" fill="var(--box-shade)"/>
          <path d="M23 7v12m90-12v12m-24-12v12m90-12v12" opacity=".35"/>
        </g>
      </defs>
      <rect width="520" height="384" fill="url(#floor)" opacity=".28" mask="url(#grid)"/>
      <g stroke="var(--box-line)" strokeWidth="1.3" opacity=".7">
        <path d="M29 234 247 343q13 7 26 0l218-109M39 262l142 71m150 3 142-71" strokeDasharray="6 7"/>
        <path d="M81 272v-34m353 37v-34M165 15v-9m-5 5h10M438 124v-9m-4 4.5h8M42 131v-9m-4 4.5h8"/>
      </g>
      <path d="m260 100 202 101v25L260 327 58 226v-25Z" fill="var(--box-shade)"/>
      <path d="m260 100 202 101-202 101L58 201Z" fill="var(--box-top)" stroke="var(--box-line)"/>
      <use href="#slats" transform="matrix(1 .5 0 1 58 201)"/>
      <use href="#slats" transform="matrix(-1 .5 0 1 462 201)"/>
      <use href="#package" x="260" y="37"/>
      <use href="#package" x="166" y="84"/>
      <use href="#package" x="354" y="84"/>
      <use href="#package" x="260" y="131"/>
      <use href="#package" x="166" y="8"/>
    </svg>
  );
}

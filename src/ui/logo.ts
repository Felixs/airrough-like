/**
 * The game's logo, the Battler Crest: an amber-rimmed shield with the ATC Tower, an airliner climbing across it and
 * Runway chevrons at its base. Inline SVG (no ids, so it can appear more than once on a page). The favicon,
 * public/favicon.svg, is a simpler version of it that stays readable at 16 px.
 */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" class="logo" role="img" aria-label="Airport Auto Battler">
<path d="M128,10 L230,44 L230,124 C230,186 186,226 128,248 C70,226 26,186 26,124 L26,44 Z" fill="#0b1210" stroke="#f0b54a" stroke-width="8" stroke-linejoin="round"/>
<path d="M128,28 L214,56 L214,124 C214,178 176,212 128,231 C80,212 42,178 42,124 L42,56 Z" fill="#12302a"/>
<path d="M72,200 L128,174 L184,200 L184,210 L128,184 L72,210 Z" fill="#38d0b0"/>
<path d="M90,218 L128,200 L166,218 L166,226 L128,208 L90,226 Z" fill="#38d0b0" opacity="0.6"/>
<g>
<rect x="110" y="152" width="36" height="20" rx="2" fill="#7fe0c9"/>
<rect x="114" y="158" width="28" height="4" fill="#0b1210" opacity="0.6"/>
<path d="M121,152 L123,100 L133,100 L135,152 Z" fill="#7fe0c9"/>
<rect x="127" y="108" width="2" height="38" fill="#d6e9e3" opacity="0.8"/>
<path d="M114,100 L142,100 L138,92 L118,92 Z" fill="#7fe0c9"/>
<path d="M106,92 L150,92 L144,70 L112,70 Z" fill="#d6e9e3"/>
<path d="M120,70 L118,92 M128,70 L128,92 M136,70 L138,92" stroke="#0b1210" stroke-width="1.6"/>
<rect x="104" y="64" width="48" height="7" rx="3" fill="#7fe0c9"/>
<circle cx="140" cy="60" r="5" fill="#7fe0c9"/>
<rect x="117" y="44" width="2.4" height="20" fill="#7fe0c9"/>
<circle cx="118.2" cy="43" r="2.4" fill="#ff6b5e"/>
</g><g transform="translate(124 136) rotate(-18) scale(1.12)"><g stroke="#0b1210" stroke-width="6" stroke-linejoin="round">
<path d="M-50,-7 L-68,-36 L-57,-36 L-34,-8 Z" fill="#0b1210"/>
<path d="M-56,-31 L-64,-31 L-60,-24 L-52,-24 Z" fill="#0b1210"/>
<path d="M-56,1 L-74,-5 L-66,-5 L-48,1 Z" fill="#0b1210"/>
<path d="M-64,0 C-64,-6 -58,-9 -48,-9 L46,-9 C58,-9 68,-5 73,1 C69,7 60,10 48,10 L-52,10 C-60,10 -64,6 -64,0 Z" fill="#0b1210"/>
<path d="M57,-5.5 L65,-4.2 L68.5,-0.8 L58,-0.8 Z" fill="#0b1210"/>
<circle cx="-40" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-33" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-26" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-19" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-12" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-5" cy="-3" r="1.5" fill="#0b1210"/><circle cx="2" cy="-3" r="1.5" fill="#0b1210"/><circle cx="9" cy="-3" r="1.5" fill="#0b1210"/><circle cx="16" cy="-3" r="1.5" fill="#0b1210"/><circle cx="23" cy="-3" r="1.5" fill="#0b1210"/><circle cx="30" cy="-3" r="1.5" fill="#0b1210"/><circle cx="37" cy="-3" r="1.5" fill="#0b1210"/><circle cx="44" cy="-3" r="1.5" fill="#0b1210"/>
<path d="M10,4 L-20,32 L-9,32 L26,6 Z" fill="#0b1210"/>
<rect x="-2" y="12" width="22" height="9" rx="4.5" fill="#0b1210"/>
<rect x="15" y="13.5" width="4" height="6" rx="2" fill="#0b1210"/>
</g>
<path d="M-50,-7 L-68,-36 L-57,-36 L-34,-8 Z" fill="#e8f1ee"/>
<path d="M-56,-31 L-64,-31 L-60,-24 L-52,-24 Z" fill="#38d0b0"/>
<path d="M-56,1 L-74,-5 L-66,-5 L-48,1 Z" fill="#b9c9c3"/>
<path d="M-64,0 C-64,-6 -58,-9 -48,-9 L46,-9 C58,-9 68,-5 73,1 C69,7 60,10 48,10 L-52,10 C-60,10 -64,6 -64,0 Z" fill="#e8f1ee"/>
<path d="M-58,3 L60,3" stroke="#38d0b0" stroke-width="2.2"/>
<path d="M57,-5.5 L65,-4.2 L68.5,-0.8 L58,-0.8 Z" fill="#0b1210"/>
<circle cx="-40" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-33" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-26" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-19" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-12" cy="-3" r="1.5" fill="#0b1210"/><circle cx="-5" cy="-3" r="1.5" fill="#0b1210"/><circle cx="2" cy="-3" r="1.5" fill="#0b1210"/><circle cx="9" cy="-3" r="1.5" fill="#0b1210"/><circle cx="16" cy="-3" r="1.5" fill="#0b1210"/><circle cx="23" cy="-3" r="1.5" fill="#0b1210"/><circle cx="30" cy="-3" r="1.5" fill="#0b1210"/><circle cx="37" cy="-3" r="1.5" fill="#0b1210"/><circle cx="44" cy="-3" r="1.5" fill="#0b1210"/>
<path d="M10,4 L-20,32 L-9,32 L26,6 Z" fill="#b9c9c3"/>
<rect x="-2" y="12" width="22" height="9" rx="4.5" fill="#b9c9c3"/>
<rect x="15" y="13.5" width="4" height="6" rx="2" fill="#0b1210"/>
</g>
</svg>`;

/** The logo at a size (CSS pixels), decorative next to the game's name. */
export const logo = (size: number) =>
  LOGO_SVG.replace(
    'class="logo" role="img" aria-label="Airport Auto Battler"',
    `class="logo" width="${size}" height="${size}" aria-hidden="true"`,
  );

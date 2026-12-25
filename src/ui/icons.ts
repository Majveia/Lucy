/** One family: a 24 px box, 1.75 px strokes, round ends. The same drawing on the button, in the hint and in the table of controls. */
export const ICON = {
  /** a note on a rising wave of light */
  sing: '<path d="M9.700 17.600V5.200c.300 2.600 5.300 2.900 5.300 7.100"/><ellipse cx="7.300" cy="17.700" rx="2.500" ry="2" transform="rotate(-18 7.300 17.700)" class="full"/><path d="M18.200 7.300a7.600 7.600 0 0 1 0 9.400" class="soft"/>',
  leap: '<path d="M12 16.200V4.300M7 9.200l5-5 5 5"/><path d="M5 20.400c4.500-1.800 9.500-1.800 14 0" class="soft"/>',
  close: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  thirds: '<rect x="4" y="4" width="16" height="16" rx="2.400"/><path d="M9.330 4v16M14.670 4v16M4 9.330h16M4 14.670h16" class="soft"/>',
  /** the rider from behind: hood, halo, and the mantle that streams off to one side */
  rider: '<circle cx="14.300" cy="5.700" r="4.500" class="soft"/><path d="M14.300 3.500c1.300 0 2 1.100 2 2.300 0 .800-.300 1.300-.700 1.700 1.500.500 2.300 1.500 2.500 3.200l.500 3.600-1.500.200-.600-2.700-.300 2.600.900 5.400h-1.900l-1.100-4.600-1.300 4.300h-1.900l1.200-4.500c-1.500 2.800-4.600 4.800-9.800 4.700 3.800-1.900 5.400-4.500 6.700-7.400 1-2.300 2.200-4.100 4-4.800-.400-.400-.700-.900-.700-1.700 0-1.200.700-2.300 2-2.300z" class="full"/><path d="M8.200 21.600c3.600.700 7.800.500 12-.500"/>',
} as const;
export type Icon = keyof typeof ICON;

/** a small ring that never moves: glass, edge, its twelve ticks, and a bead for what is switched on. 80 units, `r` the ring's radius */
const RIM = (r: number) => { let d = ''; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, s = Math.sin(a), c = -Math.cos(a), p = (k: number) => `${(s * k).toFixed(2)} ${(c * k).toFixed(2)}`; d += `M${p(r - 2.2)}L${p(r - 5.4)}`; } return `<circle r="${r}" class="glass"/><path d="${d}" class="cut"/><circle r="${r}" class="ring"/>`; };
export const disc = (icon: Icon, size = 26, r = 27.5) => `${RIM(r)}<g class="pic" transform="translate(${-size / 2} ${-size / 2}) scale(${size / 24})">${ICON[icon]}</g><circle cy="${-r}" r="5" class="bead"/>`;
/** the way out, always in the corner where the mark was: the key that does it, or a cross */
export const exit = (r = 27.5) => `${RIM(r)}<g class="pic x" transform="translate(-13 -13) scale(1.083)">${ICON.close}</g><text y="5.600" class="esc">esc</text>`;

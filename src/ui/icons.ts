/** One family: a 24 px box, 1.75 px strokes, round ends. The same drawing on the button, in the hint and in the table of controls. */
import { spikes, ticks } from './halo';
export const ICON = {
  /** a note on a rising wave of light */
  sing: '<path d="M9.700 17.600V5.200c.300 2.600 5.300 2.900 5.300 7.100"/><ellipse cx="7.300" cy="17.700" rx="2.500" ry="2" transform="rotate(-18 7.300 17.700)" class="full"/><path d="M18.200 7.300a7.600 7.600 0 0 1 0 9.400" class="soft"/>',
  leap: '<path d="M12 16.200V4.300M7 9.200l5-5 5 5"/><path d="M5 20.400c4.500-1.800 9.500-1.800 14 0" class="soft"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  close: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  thirds: '<rect x="4" y="4" width="16" height="16" rx="2.400"/><path d="M9.330 4v16M14.670 4v16M4 9.330h16M4 14.670h16" class="soft"/>',
  rose: '<circle cx="12" cy="12" r="8.300"/><path d="M12 12c-3.400-2.600-3.400-5.700 0-8.300 3.400 2.600 3.400 5.700 0 8.300zM12 12c3.400 2.600 3.400 5.700 0 8.300-3.400-2.600-3.400-5.700 0-8.300zM12 12c-2.600 3.400-5.700 3.400-8.300 0 2.600-3.400 5.700-3.400 8.300 0zM12 12c2.600-3.400 5.700-3.400 8.300 0-2.600 3.400-5.700 3.400-8.300 0z"/>',
  /** her: a head inside its halo, and shoulders */
  rider: '<circle cx="12" cy="8.600" r="2.300" class="full"/><path d="M8.300 12.400a5.300 5.300 0 1 1 7.400 0"/><path d="M5.500 20.300c.500-3.900 2.900-5.800 6.500-5.800s6 1.900 6.500 5.800"/>',
  gone: '<circle cx="12" cy="8.600" r="2.300"/><path d="M8.300 12.400a5.300 5.300 0 1 1 7.400 0"/><path d="M5.500 20.300c.500-3.900 2.900-5.800 6.500-5.800s6 1.900 6.500 5.800M4 4l16 16.500"/>',
} as const;
export type Icon = keyof typeof ICON;

/** a round button cut from the halo: glass, ring, engraving, eight rays, and a gold ring that fills while it is held. 80 units, disc 56 */
export const disc = (icon: Icon, size = 26) => `<circle r="28" class="glass"/><g transform="scale(.255)"><path d="${ticks(40, 0, 39, 5, 5)}" class="cut"/><path d="${spikes(114, 128)}" class="crown"/></g><circle r="25.500" class="ring"/><circle r="25.500" class="fill" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" transform="rotate(-90)"/><g class="pic" transform="translate(${-size / 2} ${-size / 2}) scale(${size / 24})">${ICON[icon]}</g>`;

/** what the player has chosen; remembered where the browser allows it */
export type QualityMode = 'auto' | 'light' | 'balanced' | 'full';
export interface Settings { master: number; music: number; captions: boolean; quality: QualityMode; invertY: boolean; lefty: boolean; sens: number; haptics: boolean; /** realms in the order they were first seen */ seen: string[] }
const KEY = 'lucy.ui.1'; const first: Settings = { master: 1, music: 1, captions: true, quality: 'auto', invertY: false, lefty: false, sens: 1, haptics: true, seen: [] };
const num = (v: any, d: number, a: number, b: number) => (Number.isFinite(+v) && v !== null ? Math.min(b, Math.max(a, +v)) : d);
export function loadSettings(): Settings {
  let s: any = null; try { s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* private mode */ } if (!s || typeof s !== 'object') return { ...first, seen: [] };
  return { master: num(s.master, 1, 0, 1), music: num(s.music, 1, 0, 1), captions: s.captions !== false, quality: ['auto', 'light', 'balanced', 'full'].includes(s.quality) ? s.quality : 'auto', invertY: !!s.invertY, lefty: !!s.lefty, sens: num(s.sens, 1, 0.3, 2.5), haptics: s.haptics !== false, seen: Array.isArray(s.seen) ? [...new Set(s.seen.map(String))].slice(0, 12) as string[] : [] };
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* fine */ } }

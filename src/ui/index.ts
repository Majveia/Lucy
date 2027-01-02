import './ui.css';
import type { Ctx, RealmId, UIAPI } from '../core/types';
import { SONGS } from '../core/types';
import { clamp, smooth } from '../core/math';
import { Captions } from './captions';
import { Chapter } from './chapter';
import { Flow } from './flow';
import { Hints } from './hints';
import { Light } from './light';
import { Photo } from './photo';
import { Freeze } from './time';
import { Touch } from './touch';
import { Veil } from './veil';
import { V, calm, edges, el, glass, svg } from './dom';
import { heart, mini } from './halo';
import { Glide, Plate } from './plate';
import { REST, Ring, core } from './ring';
import { loadSettings, saveSettings } from './settings';

export interface LucyUI extends UIAPI {
  /** an invitation that stays until it is cleared with '' ("begin") */
  prompt(text: string): void;
  pause(on?: boolean): void; photo(on?: boolean): void;
  readonly paused: boolean;
}
const PLACES: RealmId[] = ['deep', 'nave', 'sea', 'garden', 'dunes', 'eye'];

/**
 * The interface is one object, an astrolabe (ring.ts). It stands over the name of a place, and when the name fades it goes to work: with a mouse it settles in the
 * corner, on glass it comes to the thumb. It opens into the menu and rolls down as the scale of the lens. Whatever else can be pressed is a plate that slides out of it
 * (plate.ts). One of them never leaves: the corner, whose flower closes to a cross as soon as something is open. Words appear when she speaks; nothing else stays.
 */
export async function createUI(ctx: Ctx): Promise<LucyUI> {
  const root = el('div', '', document.body); root.id = 'ui'; glass(); if (calm()) root.classList.add('calm'); const S = loadSettings(), i = ctx.input, shot = ctx.shot;
  const F = (f: string, t?: string) => document.fonts.load(f, t).catch(() => []); await Promise.race([Promise.all([F('600 30px "Lucy Voice"'), F('700 24px "Lucy Voice"'), F('italic 700 20px "Lucy Voice"'), F('500 13px "Lucy Tools"')]), new Promise(r => setTimeout(r, 1600))]);

  const light = new Light(ctx), freeze = new Freeze(ctx), flow = new Flow(root, ctx), captions = new Captions(root, ctx); const busy = () => captions.active || chapter.active;
  const under = el('div', 'layer', root), ring = new Ring(root, ctx), touch = new Touch(under, ctx, S, ring), /* seconds since anybody touched anything */ quiet = { t: 0 }, songs = () => SONGS.map(s => ctx.story.awakened.has(s)); for (const k of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(k, () => { quiet.t = 0; }, { capture: true, passive: true });
  /** where the ring belongs while nothing is open: in the corner, or where a thumb falls */
  const home = () => ring.go(i.device === 'touch' ? 'thumb' : 'rest'), /* it comes back, and everybody may see where it went */ back = () => { linger = Math.max(linger, 2); home(); }; let linger = 0, landed = false;
  const chapter: Chapter = new Chapter(under, ctx, ring, film => { if (veil.open || photo.on) return; if (film) ring.fadeTo(i.device === 'touch' ? 'thumb' : 'rest'); else { home(); linger = 7; } });
  const hints = new Hints(under, ctx, busy, a => touch.seat(a), () => (ring.pose === 'rest' ? { ...ring.at.rest, y: ring.at.rest.top + REST, r: REST } : ring.spot)); const reticle = el('i', 'reticle', under); svg('-120 -120 240 240', mini(100), '', reticle);
  const hold = (on: boolean) => { if (on) freeze.hold(photo.open ? 0 : 0.2); else freeze.release(0.5); captions.hold(on); chapter.hold(on); };

  // ---------------------------------------------------------------- choices
  const q = ctx.quality, was = { min: q.minScale, max: q.maxScale, dynamic: q.dynamic, scale: q.scale }; let mode = 'auto', audio: any = null;
  const apply = () => {
    captions.enabled = S.captions; if (!S.captions) captions.clear(); i.invertY = S.invertY; i.sens = S.sens; i.haptics = S.haptics; if (i.lefty !== S.lefty) { i.lefty = S.lefty; touch.layout(); } audio = ctx.audio; try { audio.setMaster(S.master); audio.setMusic(S.music); } catch { /* silent */ }
    if (S.quality !== mode && !shot) { mode = S.quality; const set = (dynamic: boolean, scale: number, max: number) => { q.dynamic = dynamic; q.scale = scale; q.maxScale = max; dispatchEvent(new Event('resize')); }; if (mode === 'auto') set(was.dynamic, was.scale, was.max); else if (mode === 'light') set(false, was.min, was.max); else if (mode === 'balanced') set(true, Math.min(0.72, was.max), Math.min(0.78, was.max)); else set(false, was.max, was.max); }
    if (!shot) saveSettings(S);
  };
  const photo: Photo = new Photo(root, ctx, { settings: S, hold, home: back, menu: () => { root.classList.add('swap'); veil.enter(true); }, menuOpen: () => veil.open, label: () => ({ deep: 'the deep', nave: 'the nave', sea: 'the mirror sea', garden: 'the garden', dunes: 'the dust', eye: 'the eye', night: 'first night' } as Record<string, string>)[ctx.realm?.id ?? ''] ?? 'somewhere' }, ring);
  const veil: Veil = new Veil(root, ctx, { settings: S, apply, home: back, photo: () => { root.classList.add('swap'); photo.enter(true); }, hold, canTravel: () => !ctx.story.busy && ctx.realm?.id !== 'between' && ctx.pipeline.transition.uTrans.value.x < 0.01 }, ring);
  // the corner: the flower is the menu. When something is open its leaves close to needles and it is the cross that leads out
  const shut = new Glide(0, 0.004, 15, 0.72), corner: Plate = new Plate(root, 'dot', (g, x, y) => { const k = clamp(shut.x, -0.06, 1.1); heart(g, x, y, core(REST) * (1 + 0.04 * k), { p: 40 ** Math.max(0, k), turn: (k * Math.PI) / 4, pale: clamp(k), full: songs() }); }, REST, ['menu', 'esc']); corner.whole = true; const dot = corner.e as HTMLButtonElement;
  dot.addEventListener('click', () => { if (photo.on) photo.close(true); /* a key goes back one step, a finger closes everything */ else if (veil.open) { if (i.device === 'mouse') veil.back(true); else veil.close(true); } else open(); });
  const seat = () => { const e = edges(), x = V.w - e.r - 24, y = e.t + 24; corner.place(x, y); ring.place('rest', x, y - REST, REST); }; addEventListener('resize', seat); seat();
  const open = () => { if (!veil.open && !photo.on && ctx.realm && !hints.asking) { root.classList.remove('swap'); chapter.release(); veil.enter(); /* opened once, it needs no name any more */ if (!S.known.includes('menu')) { S.known.push('menu'); if (!shot) saveSettings(S); } } }; apply();

  // ---------------------------------------------------------------- the page around it
  // whatever the interface uses, nobody else gets to see: a press on the menu must not skip a film
  i.guard = e => { const t = e.target as HTMLElement; if (e.type === 'pointerdown') { if (photo.on) return photo.down(e as PointerEvent); if (veil.open || photo.open) return true; return !!t?.closest?.('button.plate'); } const k = e as KeyboardEvent; if (photo.on) return photo.key(k); if (veil.open) return veil.key(k); if (photo.open) return photo.key(k); return k.code === 'Escape' || k.code === 'KeyP' || k.code === 'Tab' || (t === dot && (k.code === 'Enter' || k.code === 'Space')); };
  const unlock = () => { if (!ctx.audio.unlocked) ctx.audio.unlock().catch(() => {}); }; if (!shot) for (const k of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(k, unlock, { capture: true, passive: true }); // touch may only wake the speakers when it ends
  ctx.events.on('realm', ({ id }) => { chapter.clear(); if (PLACES.includes(id as RealmId) && !S.seen.includes(id)) { S.seen.push(id); if (!shot) saveSettings(S); } touch.wake(); });
  let look = 0, said = '', visible = true, over = false, talking = false, hand = '', k = 0.5, cur = '', still = 0, cx = 0, cy = 0, lx = 0, ly = 0; addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; cx = e.clientX / V.s; cy = e.clientY / V.s; if (Math.hypot(cx - lx, cy - ly) > 1.5) { still = 0; lx = cx; ly = cy; } });

  /** warm white by night, near black at noon; a line that is already being read changes its ink only when it has to */
  const zone = { head: [0.1, 0.16, 0.9, 0.44], foot: [0.2, 0.7, 0.8, 0.96] } as const, noon = { head: false, foot: false }, since = { head: 9, foot: 9 };
  const ink = (dt: number, free: boolean) => { for (const z of ['head', 'foot'] as const) { since[z] += dt; const r = light.noon(...(zone[z] as unknown as [number, number, number, number])), n = noon[z] ? r > 0.72 : r > (free ? 1 : 1.25); if (n !== noon[z] && (free || since[z] > 1.2)) { noon[z] = n; since[z] = 0; root.classList.toggle(z + '-noon', n); } } };

  const api: LucyUI = {
    caption(id) { captions.show(id); }, clearCaption() { captions.clear(); }, hint(text, seconds) { hints.show(text, seconds); }, prompt(text) { hints.prompt(text); },
    chapter(title, sub) { hints.quiet = false; ink(0, true); chapter.show(title, sub); },
    setVisible(v) { visible = v; root.classList.toggle('hide', !v); hints.quiet = !v; }, pause(on = true) { if (on) open(); else veil.close(); }, photo(on = true) { if (on) photo.enter(); else photo.close(); }, get paused() { return veil.open || photo.open; },
    update(dt) {
      if (ctx.audio !== audio) apply(); freeze.update(dt); if (i.device !== hand) { hand = i.device; root.dataset.device = hand; }
      if (i.photo) { if (photo.on) photo.close(false, false); else if (!hints.asking) { const m = veil.open; if (m) veil.close(false, false); photo.enter(m); } } else if (i.menu) { if (photo.on) photo.close(); else if (veil.open) veil.back(); else open(); } else if (veil.open && !photo.on && i.nav.back) veil.back();
      const o = veil.open || photo.open; if (o !== over) { over = o; root.classList.toggle('over', o); } const g = o ? 0 : dt, play = visible && !o && i.enabled && !ctx.story.busy && !!ctx.realm;
      quiet.t += dt; const idle = Math.min(quiet.t, i.idle), glassy = i.device === 'touch'; chapter.update(g); if (chapter.sealed && (i.stick.on || (glassy && !visible))) chapter.release(); /* a thumb does not wait for a title */
      if (ring.pose === 'rest' || ring.pose === 'thumb') home(); /* mouse or glass */ touch.update(dt, play && !chapter.sealed, hints.asked, idle); hints.update(g); flow.update(dt, visible && !o);
      // the corner: with a mouse only while it is needed, and for a while after the ring has come home; on glass always, and quietly
      linger = Math.max(0, linger - dt); still += dt; const live = visible && !!ctx.realm && !hints.asking && !chapter.sealed, free = glassy || linger > 0 || (shot ? (api as any).dev.mark : !i.locked && still < 2.2), known = S.known.includes('menu'), on = o || (live && free); ring.seat = live && (free || ring.spot.r > REST + 1);
      const at = corner.out > 0.5, home1 = ring.pose === 'rest' && ring.home; corner.whole = !home1; if (home1) { /* the ring has arrived and is the corner from here on */ if (on && !at && !landed) corner.settle(); corner.want = on; } else corner.want = on && (o || at || ring.pose !== 'rest'); landed = home1; shut.g = o ? 1 : 0; if (calm()) shut.set(shut.g); else shut.step(dt); const mine = home1; Object.assign(corner.rim, { a: ring.angle, ba: mine ? 1 : 0, lit: mine ? 0.95 : 0 }); corner.key = `${shut.x.toFixed(2)}${ctx.story.awakened.size}`;
      corner.named = !o && (!known || idle > 8); corner.faint = o && ring.quiet ? 0.14 : 1; corner.al = o ? 1 : glassy && known && idle <= 8 && linger <= 0 ? 0.45 : 0.94; corner.update(dt, ring.pose === 'rest' ? corner.spot : ring.spot); dot.classList.toggle('open', o); const way = !o ? 'menu' : photo.on ? 'leave photo mode' : veil.deep && !glassy ? 'back to the menu' : 'back to the world'; if (way !== said) { said = way; dot.setAttribute('aria-label', way); }
      ring.update(dt); photo.update(dt, idle); veil.update(dt);
      // words carry only as much shade as the picture behind them asks for
      if ((look -= dt) <= 0) { look = 0.35; const f = (x: number, y: number, r?: number) => (o ? 0 : light.behind(x, y, r)); corner.light(photo.on ? light.behind(corner.spot.x, corner.spot.y) : f(corner.spot.x, corner.spot.y)); touch.light(f); hints.light(f); if (photo.on) photo.light((x, y, r) => light.behind(x, y, r)); ring.noon = f(ring.spot.x, ring.spot.y); }
      const talk = captions.active; if (talk !== talking) { talking = talk; root.classList.toggle('talk', talk); } const words = busy() || hints.active; light.update(dt, words); ink(dt, !words); const [, hi] = light.range(0.2, 0.72, 0.8, 0.96), want = 0.4 + 0.6 * smooth(0.02, 0.3, hi); if (Math.abs(want - k) > 0.05) { k += clamp(want - k, -0.2, 0.2); root.style.setProperty('--k', k.toFixed(2)); }
      // the cursor is only there while it is needed
      const steer = i.cursorSteer && !i.locked && !o && i.device === 'mouse', c = o || hints.asking ? '' : steer || i.locked || still > 1.6 ? 'none' : ''; if (c !== cur) { cur = c; ctx.renderer.domElement.style.cursor = c; } reticle.classList.toggle('on', steer && still < 1.2 && i.enabled); if (steer) reticle.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      if (shot) step(dt);
    },
  };
  /** captures have no wall clock: move every animation by the simulated time instead */
  const step = (dt: number) => { for (const a of document.getAnimations()) { if (a.playState === 'running') a.pause(); if (dt <= 0 || a.playState === 'finished') continue; const end = Number(a.effect?.getComputedTiming().endTime ?? 0), t = Number(a.currentTime ?? 0) + dt * 1000; if (t >= end) a.finish(); else a.currentTime = t; } };
  if (shot) (api as any).dev = { quiet, corner, captions, chapter, hints, touch, flow, veil, photo, light, ring, settings: S };
  return api;
}

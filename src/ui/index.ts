import './ui.css';
import type { Ctx, RealmId, UIAPI } from '../core/types';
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
import { calm, el, svg } from './dom';
import { mini } from './halo';
import { Ring } from './ring';
import { loadSettings, saveSettings } from './settings';

export interface LucyUI extends UIAPI {
  /** an invitation that stays until it is cleared with '' ("begin") */
  prompt(text: string): void;
  pause(on?: boolean): void; photo(on?: boolean): void;
  readonly paused: boolean;
}
const PLACES: RealmId[] = ['deep', 'nave', 'sea', 'garden', 'dunes', 'eye'];

/**
 * The interface barely exists. Nothing stays on the screen: words appear when she speaks, light answers a finger,
 * and everything else waits behind one small ring in the corner (ring.ts), which becomes the menu and the scale of the lens. All of it is HTML over the canvas and moves with
 * transforms and opacity only.
 */
export async function createUI(ctx: Ctx): Promise<LucyUI> {
  const root = el('div', '', document.body); root.id = 'ui'; if (calm()) root.classList.add('calm'); const S = loadSettings(), i = ctx.input, shot = ctx.shot;
  const F = (f: string, t?: string) => document.fonts.load(f, t).catch(() => []); await Promise.race([Promise.all([F('600 30px "Lucy Voice"'), F('700 24px "Lucy Voice"'), F('italic 700 20px "Lucy Voice"'), F('500 13px "Lucy Tools"'), F('400 20px "Lucy Geez"', '፩')]), new Promise(r => setTimeout(r, 1600))]);

  const light = new Light(ctx), freeze = new Freeze(ctx), flow = new Flow(root, ctx), captions = new Captions(root, ctx), chapter = new Chapter(root, ctx); const busy = () => captions.active || chapter.active; const touch = new Touch(root, ctx, S), hints = new Hints(root, ctx, busy, a => touch.seat(a));
  const reticle = el('i', 'reticle', root); svg('-120 -120 240 240', mini(100), '', reticle); const ring = new Ring(root, ctx), dot = ring.mark; dot.addEventListener('click', () => open());
  const hold = (on: boolean) => { if (on) freeze.hold(photo.open ? 0 : 0.2); else freeze.release(0.5); captions.hold(on); chapter.hold(on); };

  // ---------------------------------------------------------------- choices
  const q = ctx.quality, was = { min: q.minScale, max: q.maxScale, dynamic: q.dynamic, scale: q.scale }; let mode = 'auto', audio: any = null;
  const apply = () => {
    captions.enabled = S.captions; if (!S.captions) captions.clear(); i.invertY = S.invertY; i.sens = S.sens; i.haptics = S.haptics; if (i.lefty !== S.lefty) { i.lefty = S.lefty; touch.layout(); } audio = ctx.audio; try { audio.setMaster(S.master); audio.setMusic(S.music); } catch { /* silent */ }
    if (S.quality !== mode && !shot) { mode = S.quality; const set = (dynamic: boolean, scale: number, max: number) => { q.dynamic = dynamic; q.scale = scale; q.maxScale = max; dispatchEvent(new Event('resize')); }; if (mode === 'auto') set(was.dynamic, was.scale, was.max); else if (mode === 'light') set(false, was.min, was.max); else if (mode === 'balanced') set(true, Math.min(0.72, was.max), Math.min(0.78, was.max)); else set(false, was.max, was.max); }
    if (!shot) saveSettings(S);
  };
  const photo: Photo = new Photo(root, ctx, { settings: S, hold, menu: () => { root.classList.add('swap'); veil.enter(true); }, menuOpen: () => veil.open, label: () => ({ deep: 'the deep', nave: 'the nave', sea: 'the mirror sea', garden: 'the garden', dunes: 'the dust', eye: 'the eye', night: 'first night' } as Record<string, string>)[ctx.realm?.id ?? ''] ?? 'somewhere' }, ring);
  const veil: Veil = new Veil(root, ctx, { settings: S, apply, photo: () => { root.classList.add('swap'); photo.enter(true); }, hold, canTravel: () => !ctx.story.busy && ctx.realm?.id !== 'between' && ctx.pipeline.transition.uTrans.value.x < 0.01 }, ring);
  const open = () => { if (!veil.open && !photo.on && ctx.realm && !hints.asking) { root.classList.remove('swap'); veil.enter(); /* opened once, it needs no name any more */ ring.call = 0; if (!S.known.includes('menu')) { S.known.push('menu'); if (!shot) saveSettings(S); } } };
  if (S.known.includes('menu')) ring.call = 0; apply();

  // ---------------------------------------------------------------- the page around it
  // whatever the interface uses, nobody else gets to see: a press on the menu must not skip a film
  i.guard = e => { const t = e.target as HTMLElement; if (e.type === 'pointerdown') { if (photo.on) return photo.down(e as PointerEvent); if (veil.open || photo.open) return true; return !!t?.closest?.('.dot'); } const k = e as KeyboardEvent; if (photo.on) return photo.key(k); if (veil.open) return veil.key(k); if (photo.open) return photo.key(k); return k.code === 'Escape' || k.code === 'KeyP' || k.code === 'Tab' || (t === dot && (k.code === 'Enter' || k.code === 'Space')); };
  const unlock = () => { if (!ctx.audio.unlocked) ctx.audio.unlock().catch(() => {}); }; if (!shot) for (const k of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(k, unlock, { capture: true, passive: true }); // touch may only wake the speakers when it ends
  ctx.events.on('realm', ({ id }) => { chapter.clear(); if (PLACES.includes(id as RealmId) && !S.seen.includes(id)) { S.seen.push(id); if (!shot) saveSettings(S); } touch.wake(); });
  let visible = true, over = false, talking = false, hand = '', k = 0.5, cur = '', still = 0, cx = 0, cy = 0, lx = 0, ly = 0, dotOn = false; addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; cx = e.clientX; cy = e.clientY; if (Math.hypot(cx - lx, cy - ly) > 1.5) { still = 0; lx = cx; ly = cy; } });

  /** warm white by night, near black at noon; a line that is already being read changes its ink only when it has to */
  const zone = { head: [0.1, 0.16, 0.9, 0.44], foot: [0.2, 0.7, 0.8, 0.96] } as const, noon = { head: false, foot: false }, since = { head: 9, foot: 9 };
  const ink = (dt: number, free: boolean) => { for (const z of ['head', 'foot'] as const) { since[z] += dt; const r = light.noon(...(zone[z] as unknown as [number, number, number, number])), n = noon[z] ? r > 0.72 : r > (free ? 1 : 1.25); if (n !== noon[z] && (free || since[z] > 1.2)) { noon[z] = n; since[z] = 0; root.classList.toggle(z + '-noon', n); } } };

  const api: LucyUI = {
    caption(id) { captions.show(id); }, clearCaption() { captions.clear(); }, hint(text, seconds) { hints.show(text, seconds); }, prompt(text) { hints.prompt(text); },
    chapter(title, sub) { hints.quiet = false; const n = S.seen.filter(x => x !== 'eye').indexOf(ctx.realm?.id ?? '') + 1; ink(0, true); chapter.show(title, sub, ctx.realm?.id === 'eye' ? S.seen.length : n); },
    setVisible(v) { visible = v; root.classList.toggle('hide', !v); hints.quiet = !v; }, pause(on = true) { if (on) open(); else veil.close(); }, photo(on = true) { if (on) photo.enter(); else photo.close(); }, get paused() { return veil.open || photo.open; },
    update(dt) {
      if (ctx.audio !== audio) apply(); freeze.update(dt); if (i.device !== hand) { hand = i.device; root.dataset.device = hand; }
      if (i.photo) { if (photo.on) photo.close(false, false); else if (!hints.asking) { const m = veil.open; if (m) veil.close(false, false); photo.enter(m); } } else if (i.menu) { if (photo.on) photo.close(); else if (veil.open) veil.back(); else open(); } else if (veil.open && !photo.on && i.nav.back) veil.back();
      const o = veil.open || photo.open; if (o !== over) { over = o; root.classList.toggle('over', o); } const g = o ? 0 : dt, play = visible && !o && i.enabled && !ctx.story.busy && !!ctx.realm;
      chapter.update(g); touch.update(dt, play, hints.asked); hints.update(g); flow.update(dt, visible && !o); photo.update(dt); ring.update(dt); veil.update(dt);
      // words carry only as much shade as the picture behind them asks for
      const talk = captions.active; if (talk !== talking) { talking = talk; root.classList.toggle('talk', talk); } const words = busy() || hints.active; light.update(dt, words); ink(dt, !words); const [, hi] = light.range(0.2, 0.72, 0.8, 0.96), want = 0.4 + 0.6 * smooth(0.02, 0.3, hi); if (Math.abs(want - k) > 0.05) { k += clamp(want - k, -0.2, 0.2); root.style.setProperty('--k', k.toFixed(2)); }
      // the cursor is only there while it is needed
      still += dt; const steer = i.cursorSteer && !i.locked && !o && i.device === 'mouse', c = o || hints.asking ? '' : steer || i.locked || still > 1.6 ? 'none' : ''; if (c !== cur) { cur = c; ctx.renderer.domElement.style.cursor = c; } reticle.classList.toggle('on', steer && still < 1.2 && i.enabled); if (steer) reticle.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      const d = !o && visible && !!ctx.realm && !hints.asking && (i.device === 'touch' || (shot ? (api as any).dev.mark : !i.locked && still < 2.2)); if (d !== dotOn) { dotOn = d; dot.classList.toggle('on', d); }
      if (shot) step(o ? dt : dt);
    },
  };
  /** captures have no wall clock: move every animation by the simulated time instead */
  const step = (dt: number) => { for (const a of document.getAnimations()) { if (a.playState === 'running') a.pause(); if (dt <= 0 || a.playState === 'finished') continue; const end = Number(a.effect?.getComputedTiming().endTime ?? 0), t = Number(a.currentTime ?? 0) + dt * 1000; if (t >= end) a.finish(); else a.currentTime = t; } };
  if (shot) (api as any).dev = { captions, chapter, hints, touch, flow, veil, photo, light, ring, settings: S };
  return api;
}

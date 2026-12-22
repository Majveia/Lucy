import { Engine } from './core/engine';
import { installHarness } from './core/harness';
import type { RealmId } from './core/types';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const boot = document.getElementById('boot')!;
const engine = new Engine(canvas);
/* the four companions live in their own folders and may be missing while they are being built */
const PARTS = import.meta.glob(['./rider/index.ts', './audio/index.ts', './ui/index.ts', './story/index.ts']) as Record<string, () => Promise<any>>;

function oops(e: any) {
  console.error('[LUCY]', e?.stack ?? e); if (document.getElementById('oops')) return;
  const d = document.createElement('div'); d.id = 'oops'; d.textContent = /WebGL|context/i.test(String(e)) ? 'This universe needs WebGL 2. Try a recent browser with hardware acceleration switched on.' : 'Something slipped in the dark. Reload to begin again.'; document.body.appendChild(d);
}
engine.onError = oops;

(async () => {
  const ctx = await engine.init(params);
  const skip = (params.get('without') ?? (params.has('solo') ? 'audio,ui,story' : '')).split(',');
  const part = async (name: string, make: string) => { const l = PARTS[`./${name}/index.ts`]; if (!l || skip.includes(name)) return null; try { return (await l())[make](ctx); } catch (e) { console.error(`[${name}] failed to load`, e); return null; } };
  const [rider, audio, ui, story] = await Promise.all([part('rider', 'createRider'), part('audio', 'createAudio'), part('ui', 'createUI'), part('story', 'createStory')]);
  if (audio) ctx.audio = audio; if (ui) ctx.ui = ui; if (rider) ctx.rider = rider; if (story) ctx.story = story;
  await ctx.rider.init();
  (window as any).__LUCY__ = installHarness(engine);
  if (params.has('stats') || (window as any).LUCY_PREVIEW) (await import('./core/stats')).installStats(engine);
  if (ctx.shot) { boot.remove(); (window as any).__LUCY__.booted = true; return; }
  const direct = (params.get('realm') ?? (window as any).LUCY_PREVIEW?.realm ?? null) as RealmId | null; // a preview build may start inside a finished world
  if (story && !direct) { engine.start(); await ctx.story.start(); }
  else { await engine.enter(direct ?? (['deep', 'dunes', 'sea', 'garden', 'nave', 'test'] as RealmId[]).find(r => engine.has(r))!); engine.start(); canvas.addEventListener('pointerdown', () => ctx.audio.unlock(), { once: true }); }
  boot.style.opacity = '0'; setTimeout(() => boot.remove(), 1700);
})().catch(oops);

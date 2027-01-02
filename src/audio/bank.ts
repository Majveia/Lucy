import man from './manifest.json';

/** Everything that ships as a file. Bytes may be fetched early; decoding needs a context. */
export interface Clip { buf: AudioBuffer; at: number; dur: number }
export interface StemInfo { at: number; b0: number; b1: number; dur: number; /** beats after which it returns; 64 if not said */ cyc?: number }
export const MAN = man as unknown as { mark: number; head: number; stems: Record<string, StemInfo>; sprites: Record<string, Record<string, [number, number]>>; /** phrases of the films and the great events: [start, length] */ reels: Record<string, [number, number]>; /** of a phrase that can stand: where its loop begins and ends, seconds from its start */ holds?: Record<string, [number, number]>; /** lines that were mastered again: id -> file */ takes: Record<string, string>; loops: Record<string, { at: number; dur: number }> };

export class Bank {
  private bytes = new Map<string, Promise<ArrayBuffer | null>>(); private jobs = new Map<string, Promise<void>>();
  /** decoded files with the position of their marker: codec delay differs between browsers, so it is measured, never assumed */
  readonly ready = new Map<string, { buf: AudioBuffer; zero: number }>();
  constructor(private base: string) {}
  /** the dev server answers unknown paths with a page: only ask for what the manifest knows */
  private static known(f: string) { return f.startsWith('vo') || f in MAN.stems || f in MAN.loops || f in MAN.sprites || f in MAN.reels; }
  prefetch(file: string) {
    let p = this.bytes.get(file); if (p) return p; if (!Bank.known(file)) return Promise.resolve(null); const url = file.startsWith('vo/') ? `${this.base}${file}.mp3` : `${this.base}audio/${file}.mp3`;
    p = (async () => { for (let k = 0; k < 3; k++) { try { const r = await fetch(url); if (r.ok) return await r.arrayBuffer(); if (r.status === 404) return null; } catch { /* offline for a moment */ } await new Promise(r => setTimeout(r, 400 * (k + 1))); } return null; })();
    this.bytes.set(file, p); p.then(b => { if (!b) this.bytes.delete(file); }); return p;
  }
  load(ac: BaseAudioContext, file: string): Promise<void> {
    let j = this.jobs.get(file); if (j) return j;
    j = (async () => {
      const b = await this.prefetch(file); this.bytes.delete(file); if (!b) { this.jobs.delete(file); return; }
      try { const buf = await new Promise<AudioBuffer>((ok, no) => { const p: any = ac.decodeAudioData(b, ok, no); p?.catch?.(() => {}); }); this.ready.set(file, { buf, zero: file.startsWith('vo/') ? 0 : Bank.marker(buf) }); }
      catch (e) { console.warn('[audio] could not decode', file); this.jobs.delete(file); }
    })(); this.jobs.set(file, j); return j;
  }
  /** time of the marker pulse in the decoded data, to a fraction of a sample */
  static marker(buf: AudioBuffer) {
    const d = buf.getChannelData(0), n = Math.min(d.length - 2, Math.floor(buf.sampleRate * 0.125)); let k = 1, best = 0; for (let i = 1; i < n; i++) { const a = Math.abs(d[i]); if (a > best) { best = a; k = i; } }
    if (best < 0.12) return man.mark; const a = Math.abs(d[k - 1]), b = Math.abs(d[k]), c = Math.abs(d[k + 1]); const den = a - 2 * b + c; return (k + (Math.abs(den) > 1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0)) / buf.sampleRate;
  }
  clip(sprite: string, name: string): Clip | null { const f = this.ready.get(sprite), s = MAN.sprites[sprite]?.[name]; return f && s ? { buf: f.buf, at: f.zero + s[0], dur: s[1] } : null; }
  reel(name: string): Clip | null { const f = this.ready.get(name), s = MAN.reels[name]; return f && s ? { buf: f.buf, at: f.zero + s[0], dur: s[1] } : null; }
  drop(file: string) { this.ready.delete(file); this.jobs.delete(file); }
}

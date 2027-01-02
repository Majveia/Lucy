export interface GameEvents {
  pulse: { x: number; y: number; z: number }; spark: { chain: number; index: number }; sparkPathDone: { index: number };
  land: { speed: number; kind: string }; jump: {}; surge: { on: boolean }; trick: { type: 'roll' | 'flip' | 'spin'; dir: number }; trickLanded: {};
  heart: {}; awakenStart: { id: string }; awakenDone: { id: string }; realm: { id: string }; travel: { from: string | null; to: string }; gateNear: { to: string }; beat: { bar: number; beat: number }; photo: {};
}
type Fn = (e: any) => void;
export class Emitter {
  private m = new Map<string, Set<Fn>>();
  on<K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) { let s = this.m.get(k); if (!s) this.m.set(k, (s = new Set())); s.add(f); return () => { s!.delete(f); }; }
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) { this.m.get(k)?.forEach(f => { try { f(e); } catch (err) { console.error('[event ' + k + ']', err); } }); }
}

import type { Ctx, Realm } from '../../core/types';

/** Light that answers the rider: the song, the surge, landings, tricks. Lives in `realm.fx`, owned by whoever owns the threads of light. */
export class Fx {
  constructor(private ctx: Ctx) {}
  attach(_r: Realm) {}
  detach() {}
  update(_dt: number) { void this.ctx; }
}

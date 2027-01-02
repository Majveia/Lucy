/** the same two render slots tools/shot.mjs uses, so that my own sessions wait their turn as well */
import fs from 'node:fs';
import path from 'node:path';
export async function slot(root) {
  const dir = path.join(root, '.render-slots'), n = +(process.env.LUCY_SLOTS ?? 2); fs.mkdirSync(dir, { recursive: true }); let mine = null; const free = () => { if (mine) { try { fs.rmSync(mine, { recursive: true, force: true }); } catch { /* gone */ } mine = null; } }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { free(); process.exit(130); }); const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  while (!mine) { for (let i = 0; i < n && !mine; i++) { const d = path.join(dir, String(i)); try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); mine = d; } catch { try { const pid = +fs.readFileSync(path.join(d, 'pid'), 'utf8'); if (pid && !alive(pid)) fs.rmSync(d, { recursive: true, force: true }); } catch { /* being written */ } } } if (!mine) await new Promise(r => setTimeout(r, 400 + Math.random() * 400)); } return free;
}

// Her eye from a hand's breadth away: the iris, and the skin round it, as height fields. Nothing here is photographed.
//   g++ -O3 -march=native -o /tmp/eye tools/night/eye.cpp && /tmp/eye OUTDIR && python3 tools/night/eye-pack.py OUTDIR public/night
// iris.pgm  angle x radius (pupil .. limbus), upper half height, lower half pigment. Fibres are drawn one by one: they run
//           from the ruffled ring round the pupil to the rim, bend round the holes between them and lie over one another.
// skin.pgm  a tile of skin: plates between two sets of fine furrows, pores where furrows meet, finer plates inside.
// lid.pgm   once round the opening (outer corner, upper lid, inner corner, lower lid) x outward: folds, lines, coarse pores.
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>
#include <algorithm>
using namespace std; typedef float F; typedef vector<F> Map;
static uint32_t S = 1974; static F rnd() { S ^= S << 13; S ^= S >> 17; S ^= S << 5; return (S >> 8) * (1.0f / 16777216.0f); }
static F clampf(F x, F a = 0, F b = 1) { return x < a ? a : x > b ? b : x; } static F mix(F a, F b, F t) { return a + (b - a) * t; } static F sm(F a, F b, F x) { F t = clampf((x - a) / (b - a)); return t * t * (3 - 2 * t); }
static F h2(int x, int y, int s) { uint32_t n = x * 374761393u + y * 668265263u + s * 2147483647u; n = (n ^ (n >> 13)) * 1274126177u; return ((n ^ (n >> 16)) & 0xffffff) / 16777216.0f; }
static int wr(int a, int n) { return n ? ((a % n) + n) % n : a; }
/** value noise, periodic in x (px) and y (py) when they are not 0 */
static F vn(F x, F y, int s, int px = 0, int py = 0) { int i = (int)floorf(x), j = (int)floorf(y); F u = x - i, v = y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); return mix(mix(h2(wr(i, px), wr(j, py), s), h2(wr(i + 1, px), wr(j, py), s), u), mix(h2(wr(i, px), wr(j + 1, py), s), h2(wr(i + 1, px), wr(j + 1, py), s), u), v); }
static F fbm(F x, F y, int s, int px = 0, int py = 0, int o = 4) { F a = 0.5f, r = 0, t = 0; for (int i = 0; i < o; i++) { r += a * vn(x, y, s + i * 17, px, py); t += a; x *= 2; y *= 2; px *= 2; py *= 2; a *= 0.5f; } return r / t; }
static void save(const string& f, const Map& m, int w, int h) { FILE* o = fopen(f.c_str(), "wb"); fprintf(o, "P5\n%d %d\n255\n", w, h); vector<uint8_t> b(w * h); for (int i = 0; i < w * h; i++) b[i] = (uint8_t)(clampf(m[i]) * 255 + 0.5f); fwrite(b.data(), 1, b.size(), o); fclose(o); printf("%s %dx%d\n", f.c_str(), w, h); }
static Map blur(const Map& a, int w, int h, int r, bool wrapY) { Map t(a.size()), o(a); for (int k = 0; k < 2; k++) { for (int y = 0; y < h; y++) { double s = 0; for (int x = -r; x <= r; x++) s += o[y * w + wr(x, w)]; for (int x = 0; x < w; x++) { t[y * w + x] = s / (2 * r + 1); s += o[y * w + wr(x + r + 1, w)] - o[y * w + wr(x - r, w)]; } } for (int x = 0; x < w; x++) { auto Y = [&](int y) { return wrapY ? wr(y, h) : min(max(y, 0), h - 1); }; double s = 0; for (int y = -r; y <= r; y++) s += t[Y(y) * w + x]; for (int y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Y(y + r + 1) * w + x] - t[Y(y - r) * w + x]; } } } return o; }

// ---------------------------------------------------------------- the iris
const int IW = 4096, IH = 768; static Map H(IW* IH, 0.0f), G(IW* IH, 0.0f);
struct Crypt { F th, v, a, b, d; }; static vector<Crypt> crypts;
static F wrapd(F d) { return d - floorf(d + 0.5f); }
static F ruff(F th) { return 0.335f + 0.055f * (vn(th * 9, 1.5f, 3, 9) - 0.5f) + 0.050f * (vn(th * 34, 2.5f, 5, 34) - 0.5f) + 0.018f * (vn(th * 110, 3.5f, 6, 110) - 0.5f); }
/** the fibres part before a hole and close behind it */
static F part(F th, F base, F v, F keep) { for (auto& c : crypts) { F y = (v - c.v) / c.b; if (fabsf(y) > 1.6f) continue; F x = wrapd(th - c.th) / c.a; if (fabsf(x) > 5) continue; F w = powf(max(0.0f, 1 - powf(fabsf(y) / 1.6f, 1.5f)), 1.25f) * keep; F s = wrapd(base - c.th) < 0 ? -1.f : 1.f, xs = x * s; /* a fibre never changes sides */ F to = xs > 0 ? sqrtf(xs * xs + w * w) : w + xs * (1 - w); th += (s * to - x) * c.a * (1 - sm(3.0f, 5.0f, fabsf(x))); } return th; }
struct Fib { F th, v0, v1, w, z, dz, p, wav, keep, tw; int s; };
static void draw(const Fib& f) {
  int n = (int)((f.v1 - f.v0) * IH * 1.6f); F last = 0; for (int i = 0; i <= n; i++) {
    F q = (F)i / n, v = mix(f.v0, f.v1, q); int y = (int)(v * IH); if (y < 0 || y >= IH) continue;
    F th = f.th + f.wav * 0.0145f * (fbm(f.th * 26, v * 2.6f, 31, 26, 0, 3) - 0.5f) + f.wav * 0.0040f * (vn(f.s * 7.31f, v * 9.0f, 41) - 0.5f) + 0.0011f * f.wav * (vn(f.s * 3.7f, v * 27.0f, 43) - 0.5f); th = part(th, f.th, v, f.keep);
    F sl = i ? wrapd(th - last) * IW / ((f.v1 - f.v0) / n * IH) : 0; last = th; F W = f.w * (0.62f + 0.38f * sinf(3.14159f * powf(q, 0.55f))) * (1 + 0.30f * (vn(f.s * 1.7f, v * 16, 47) - 0.5f)) * sqrtf(1 + min(sl * sl, 3.0f)); F ends = min(sm(0, 0.05f, q), 1 - sm(0.90f, 1.0f, q)); F z = f.z + f.dz * (vn(f.s * 2.3f, v * 5, 53) - 0.5f) - 0.22f * (1 - ends); F cx = th * IW;
    for (int x = (int)floorf(cx - W); x <= (int)ceilf(cx + W); x++) { F d = (x + 0.5f - cx) / W; if (fabsf(d) >= 1) continue; F c = sqrtf(1 - d * d), h = z + f.tw * c; int k = y * IW + wr(x, IW); if (h > H[k]) { H[k] = h; F st = 0.90f + 0.20f * vn((x + f.s * 13) * 0.8f, v * 40, 59); G[k] = f.p * (0.70f + 0.30f * c) * st; } } } }
static void iris(const string& out) {
  for (int i = 0; i < 40; i++) crypts.push_back({ (i + 0.75f * rnd()) / 40, 0.40f + 0.10f * rnd(), 0.0050f + 0.0085f * rnd() * rnd(), 0.055f + 0.10f * rnd(), 1 });
  for (int i = 0; i < 64; i++) crypts.push_back({ rnd(), 0.56f + 0.36f * rnd(), 0.0024f + 0.0040f * rnd(), 0.040f + 0.09f * rnd(), 0.7f });
  for (int i = 0; i < 90; i++) crypts.push_back({ rnd(), 0.06f + 0.22f * rnd(), 0.0010f + 0.0016f * rnd(), 0.030f + 0.05f * rnd(), 0.6f });
  // the dark sheet behind everything, with its own fine radial grain
  for (int y = 0; y < IH; y++) for (int x = 0; x < IW; x++) { F a = (F)x / IW, v = (F)y / IH; F n = vn(a * 900, v * 5, 61, 900); H[y * IW + x] = 0.03f + 0.07f * n; G[y * IW + x] = 0.10f + 0.10f * n; }
  int id = 0; auto fib = [&](F th, F v0, F v1, F w, F z, F dz, F p, F wav, F keep, F tw) { draw({ th, v0, v1, w, z, dz, p, wav, keep, tw, id++ }); };
  for (int i = 0; i < 1500; i++) fib(rnd(), 0.0f, 1.03f, 1.0f + 1.5f * rnd(), 0.08f + 0.10f * rnd(), 0.05f, 0.18f + 0.20f * rnd(), 0.6f, 0.15f, 0.05f);
  for (int i = 0; i < 1700; i++) { F t = rnd(), c = ruff(t); fib(t, c - 0.02f, 1.03f, 1.8f + 3.2f * rnd(), 0.24f + 0.20f * rnd(), 0.10f, 0.32f + 0.34f * rnd(), 1.0f, 0.85f, 0.10f); }
  for (int i = 0; i < 1500; i++) { F t = rnd(), c = ruff(t); fib(t, 0.012f, c + 0.03f * rnd(), 1.1f + 1.6f * rnd(), 0.26f + 0.18f * rnd(), 0.06f, 0.42f + 0.42f * rnd(), 0.45f, 0.9f, 0.09f); }
  for (int i = 0; i < 1050; i++) { F t = (i + rnd()) / 1050, c = ruff(t); F e = rnd() < 0.50f ? 1.03f : 0.50f + 0.45f * rnd(); fib(t, c - 0.015f, e, 1.9f + 4.2f * rnd() * rnd() * rnd() + 1.6f * rnd(), 0.42f + 0.32f * rnd(), 0.18f, 0.40f + 0.50f * rnd(), 1.20f, 1.0f, 0.13f); }
  for (int i = 0; i < 130; i++) { F t = (i + rnd()) / 130, c = ruff(t); fib(t, c - 0.03f, 0.55f + 0.49f * rnd(), 3.4f + 5.0f * rnd() * rnd(), 0.64f + 0.16f * rnd(), 0.14f, 0.66f + 0.34f * rnd(), 1.5f, 1.0f, 0.17f); }
  // the ruffled ring: strands that run round, over and under one another
  for (int k = 0; k < 13; k++) for (int x = 0; x < IW * 2; x++) { F a = (F)x / (IW * 2), v = ruff(a) + 0.052f * (vn(a * 74, k * 3.1f, 71, 74) - 0.5f) + 0.060f * (vn(a * 27, k * 5.3f, 73, 27) - 0.5f) + (k - 6) * 0.0052f, w = (2.0f + 4.6f * vn(a * 46, k * 1.7f, 75, 46)), on = sm(0.40f, 0.58f, vn(a * 23, k * 9.1f, 77, 23)); if (on <= 0) continue; F cy = v * IH; for (int y = (int)(cy - w); y <= (int)(cy + w); y++) { if (y < 0 || y >= IH) continue; F d = (y + 0.5f - cy) / w; if (fabsf(d) >= 1) continue; F c = sqrtf(1 - d * d), h = 0.60f + 0.20f * on + 0.10f * vn(a * 90, k + 0.5f, 79, 90) + 0.16f * c * on; int i = y * IW + (x / 2); if (h > H[i]) { H[i] = h; G[i] = (0.72f + 0.28f * vn(a * 200, k, 81, 200)) * (0.7f + 0.3f * c); } } }
  // the frill at the edge of the pupil: beads of dark pigment
  for (int y = 0; y < IH / 14; y++) for (int x = 0; x < IW; x++) { F a = (F)x / IW, v = (F)y / IH; F n = 150, q = a * n + 0.35f * (vn(a * 60, 4.5f, 91, 60) - 0.5f), b = fabsf(q - floorf(q) - 0.5f) * 2, len = 0.022f + 0.022f * vn(floorf(q), 7.5f, 93), e = 1 - (v / len) * (v / len) - b * b * 0.9f; if (e > 0) { F h = 0.40f + 0.30f * sqrtf(e); int k = y * IW + x; H[k] = max(H[k] * 0.6f, h); G[k] = 0.10f + 0.10f * e; } }
  // rings where the iris folds when the pupil opens
  for (int k = 0; k < 5; k++) for (int x = 0; x < IW; x++) { F a = (F)x / IW, v = 0.56f + 0.095f * k + 0.035f * (vn(a * 6, k * 2.3f, 95, 6) - 0.5f) + 0.012f * (vn(a * 31, k * 2.3f, 96, 31) - 0.5f), on = sm(0.36f, 0.60f, vn(a * 8, k * 6.7f, 97, 8)); for (int y = 0; y < IH; y++) { F d = ((F)y / IH - v) / 0.014f; if (fabsf(d) > 3) continue; F k2 = on * expf(-d * d) * (0.35f + 0.65f * vn(a * 120, k + 0.5f, 98, 120)); H[y * IW + x] *= 1 - 0.26f * k2; G[y * IW + x] *= 1 - 0.10f * k2; } }
  // what the light cannot reach: the deeper, the darker
  Map b1 = blur(H, IW, IH, 4, false), b2 = blur(H, IW, IH, 14, false), b3 = blur(H, IW, IH, 40, false), P(IW * IH * 2); for (int i = 0; i < IW * IH; i++) { F h = H[i], ao = clampf(1 - 1.5f * max(0.f, b1[i] - h) - 1.4f * max(0.f, b2[i] - h) - 1.0f * max(0.f, b3[i] - h) + 0.35f * max(0.f, h - b2[i]), 0.08f, 1.35f); F v = (F)(i / IW) / IH, a = (F)(i % IW) / IW; F zone = 1 + 0.30f * expf(-powf((v - 0.40f) / 0.16f, 2.f)) + 0.30f * (fbm(a * 5, v * 2, 101, 5, 0, 3) - 0.5f) + 0.22f * (vn(a * 48, v * 7, 103, 48) - 0.5f); P[i] = clampf(h / 1.02f); P[i + IW * IH] = clampf(G[i] * ao * zone * (0.45f + 0.55f * h) * 1.15f); }
  save(out + "/iris.pgm", P, IW, IH * 2);
}

// ---------------------------------------------------------------- a tile of skin
const int SN = 1024;
/** distance to the nearest and second nearest plate, periodic over n x m plates */
static void cells(F x, F y, int n, int m, int s, F jit, F& f1, F& f2, F& id) { int i = (int)floorf(x), j = (int)floorf(y); f1 = f2 = 9; id = 0; for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) { int ci = wr(i + a, n), cj = wr(j + b, m); F ox = (cj & 1) * 0.5f; F px = i + a + 0.25f + ox * 0.5f + jit * (h2(ci, cj, s) - 0.5f) + 0.25f, py = j + b + 0.5f + jit * (h2(ci, cj, s + 1) - 0.5f); F d = hypotf(px - x, py - y); if (d < f1) { f2 = f1; f1 = d; id = h2(ci, cj, s + 2); } else if (d < f2) f2 = d; } }
static void skin(const string& out) { Map h(SN * SN);
  for (int y = 0; y < SN; y++) for (int x = 0; x < SN; x++) { F u = (F)x / SN, v = (F)y / SN; F wx = 0.012f * (fbm(u * 6, v * 6, 201, 6, 6) - 0.5f), wy = 0.012f * (fbm(u * 6, v * 6, 211, 6, 6) - 0.5f), U = u + wx, V = v + wy; F f1, f2, id, g1, g2, ie, e1, e2, ig;
    cells(U * 13 + 13, V * 19 + 19, 13, 19, 220, 0.95f, f1, f2, id); cells(U * 37 + 37, V * 51 + 51, 37, 51, 230, 0.95f, g1, g2, ie); cells(U * 96 + 96, V * 120 + 120, 96, 120, 240, 0.95f, e1, e2, ig);
    F deep = 0.45f + 0.75f * sm(0.25f, 0.75f, fbm(u * 5, v * 5, 251, 5, 5)); F p1 = 1 - expf(-powf((f2 - f1) / 0.135f, 1.25f)), p2 = 1 - expf(-powf((g2 - g1) / 0.17f, 1.2f)), p3 = 1 - expf(-(e2 - e1) / 0.20f);
    F q = 0.50f * mix(1, p1, clampf(deep)) + 0.10f * (1 - f1 * f1) + 0.050f * (id - 0.5f); q += 0.185f * p2 * (0.55f + 0.45f * p1) + 0.05f * (ie - 0.5f) * p1; q += 0.055f * p3 + 0.05f * (fbm(u * 160, v * 160, 261, 160, 160, 2) - 0.5f);
    // long fine lines that run with the lid
    F l1 = fabsf(2 * fbm(u * 3, v * 26 + 1.2f * vn(u * 7, v * 5, 271, 7, 5), 273, 3, 0, 2) - 1); (void)l1; h[y * SN + x] = q; }
  // pores, each with a soft lip
  for (int k = 0; k < 150; k++) { F cx = rnd() * SN, cy = rnd() * SN, r = 3.4f + 4.6f * rnd() * rnd(), dp = 0.18f + 0.26f * rnd(); int R = (int)(r * 3.4f); for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) { F d = hypotf(i * 0.82f, j * 1.1f) / r; int id = wr((int)cy + j, SN) * SN + wr((int)cx + i, SN); h[id] += -dp * expf(-d * d * 1.3f) + 0.055f * expf(-(d - 1.9f) * (d - 1.9f) * 2.2f); } }
  F lo = 9, hi = -9; for (F q : h) lo = min(lo, q), hi = max(hi, q); printf("skin %f %f\n", lo, hi); for (F& q : h) q = clampf((q - 0.02f) / 0.92f); save(out + "/skin.pgm", h, SN, SN);
}

// ---------------------------------------------------------------- round the opening
const int LW = 3072, LH = 768; // u: 0 outer corner, 0..0.5 upper lid, 0.5 inner corner, 0.5..1 lower lid; v: 0..14 mm from the edge of the lid
static void lid(const string& out) { Map h(LW * LH, 0.5f);
  struct Line { F v, amp, w, wan; int s; F u0, u1; }; vector<Line> L; const F mm = 1.0f / 14;
  // upper lid: fine lines that lie parallel to the edge, one deep fold, and the soft ones above it
  for (int k = 0; k < 11; k++) L.push_back({ (0.55f + 0.42f * k + 0.18f * rnd()) * mm, 0.050f + 0.045f * rnd(), (0.045f + 0.035f * rnd()) * mm, 0.42f * mm, 300 + k, 0.03f + 0.12f * rnd(), 0.47f - 0.13f * rnd() }); L.push_back({ 5.0f * mm, 0.42f, 0.20f * mm, 0.55f * mm, 330, 0.0f, 0.49f }); for (int k = 0; k < 9; k++) L.push_back({ (5.7f + 0.85f * k + 0.35f * rnd()) * mm, 0.14f + 0.13f * rnd(), (0.10f + 0.07f * rnd()) * mm, 0.9f * mm, 340 + k, 0.02f + 0.10f * rnd(), 0.48f - 0.12f * rnd() });
  // lower lid: arcs that spring from the inner corner
  for (int k = 0; k < 15; k++) L.push_back({ (0.50f + 0.44f * k + 0.20f * rnd()) * mm, 0.070f + 0.075f * rnd() + 0.006f * k, (0.050f + 0.045f * rnd()) * mm, 0.55f * mm, 360 + k, 0.52f + 0.14f * rnd(), 0.98f - 0.20f * rnd() }); for (int k = 0; k < 7; k++) L.push_back({ (7.4f + 0.95f * k) * mm, 0.16f + 0.12f * rnd(), (0.11f + 0.07f * rnd()) * mm, 1.0f * mm, 390 + k, 0.52f + 0.05f * rnd(), 0.99f - 0.10f * rnd() });
  // folds fanning out of the two corners
  struct Ray { F u, amp, w; int s; F v0, v1; }; vector<Ray> R; for (int k = 0; k < 17; k++) { F u = -0.105f + 0.21f * (k + 0.5f * rnd()) / 17; R.push_back({ u, 0.14f + 0.16f * rnd(), 0.0010f + 0.0010f * rnd(), 420 + k, (0.6f + 1.4f * rnd()) * mm, (7 + 6 * rnd()) * mm }); } for (int k = 0; k < 9; k++) { F u = 0.5f - 0.05f + 0.10f * (k + 0.5f * rnd()) / 9; R.push_back({ u, 0.10f + 0.12f * rnd(), 0.0010f + 0.0010f * rnd(), 450 + k, (0.8f + rnd()) * mm, (4 + 5 * rnd()) * mm }); }
  for (int x = 0; x < LW; x++) { F u = (F)x / LW; for (int y = 0; y < LH; y++) { F v = (F)y / LH; F q = 0; F wob = 0.10f * mm * (vn(u * 260, v * 40, 460, 260) - 0.5f) + 0.045f * mm * (vn(u * 700, v * 120, 461, 700) - 0.5f);
      for (auto& l : L) { if (u < l.u0 || u > l.u1) continue; F c = l.v + 1.5f * l.wan * (fbm(u * 11, l.s * 1.37f, l.s, 11, 0, 3) - 0.5f) + 0.10f * (0.15f + l.v) * (fbm(u * 6, l.v * 5, 455, 6, 0, 3) - 0.5f) * 2 + wob; F d = (v - c) / l.w; if (d < -9 || d > 9) continue; F on = sm(l.u0, l.u0 + 0.05f, u) * (1 - sm(l.u1 - 0.06f, l.u1, u)) * (0.45f + 0.75f * vn(u * 30, l.s * 2.1f, l.s + 5, 30)); q -= l.amp * on * (expf(-fabsf(d) * 1.35f) - 0.34f * expf(-powf((fabsf(d) - 3.0f) / 1.9f, 2.f))); }
      for (auto& r : R) { F du = u - r.u; du -= floorf(du + 0.5f); F c = 0.0085f * (vn(v * 9, r.s * 1.7f, r.s) - 0.5f) + 0.0016f * (vn(v * 40, r.s * 1.7f, r.s + 3) - 0.5f); F d = (du - c) / (r.w * (0.6f + 5.0f * v)); if (fabsf(d) > 9) continue; F on = sm(r.v0, r.v0 + 0.08f, v) * (1 - sm(r.v1 - 0.18f, r.v1, v)); q -= r.amp * on * (expf(-fabsf(d) * 1.3f) - 0.34f * expf(-powf((fabsf(d) - 3.0f) / 1.9f, 2.f))); }
      q += 0.20f * (fbm(u * 44, v * 12, 470, 44) - 0.5f) + 0.09f * (vn(u * 150, v * 40, 471, 150) - 0.5f); h[y * LW + x] = q; } }
  for (int k = 0; k < 2600; k++) { F v = powf(rnd(), 0.75f), u = rnd(), r = (0.030f + 0.045f * rnd() * rnd()) * mm * LH, dp = 0.10f + 0.16f * rnd(); if (v < 0.05f) continue; F cx = u * LW, cy = v * LH, ax = (F)LW / ((46 + 60 * v)) * 14 / LH; int Ry = (int)(r * 3) + 1, Rx = (int)(r * 3 * ax) + 1; for (int j = -Ry; j <= Ry; j++) for (int i = -Rx; i <= Rx; i++) { int yy = (int)cy + j; if (yy < 0 || yy >= LH) continue; F d = hypotf(i / ax, (F)j) / r; h[yy * LW + wr((int)cx + i, LW)] += -dp * expf(-d * d * 1.3f) + 0.05f * expf(-(d - 1.9f) * (d - 1.9f) * 2.2f); } }
  F lo = 9, hi = -9; for (F q : h) lo = min(lo, q), hi = max(hi, q); printf("lid %f %f\n", lo, hi); for (F& q : h) q = clampf((q + 0.62f) / 0.95f); save(out + "/lid.pgm", h, LW, LH);
}
int main(int c, char** v) { string out = c > 1 ? v[1] : "."; string only = c > 2 ? v[2] : ""; if (only.empty() || only == "iris") iris(out); if (only.empty() || only == "skin") skin(out); if (only.empty() || only == "lid") lid(out); }

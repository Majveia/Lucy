// LUCY rider sculpting kit: math, surface nets, QEM decimation, BVH, clay renderer.
#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cfloat>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <queue>
#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <vector>

static const float PI = 3.14159265358979f;
struct V3 {
  float x, y, z;
  V3() : x(0), y(0), z(0) {}
  V3(float a) : x(a), y(a), z(a) {}
  V3(float a, float b, float c) : x(a), y(b), z(c) {}
  float operator[](int i) const { return (&x)[i]; }
  float &operator[](int i) { return (&x)[i]; }
};
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator-(V3 a) { return {-a.x, -a.y, -a.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline V3 operator*(float s, V3 a) { return {a.x * s, a.y * s, a.z * s}; }
inline V3 operator*(V3 a, V3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline V3 operator/(V3 a, float s) { return a * (1.0f / s); }
inline V3 operator/(V3 a, V3 b) { return {a.x / b.x, a.y / b.y, a.z / b.z}; }
inline V3 &operator+=(V3 &a, V3 b) { a = a + b; return a; }
inline V3 &operator-=(V3 &a, V3 b) { a = a - b; return a; }
inline V3 &operator*=(V3 &a, float s) { a = a * s; return a; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float len(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 norm(V3 a) { float l = len(a); return l > 1e-20f ? a * (1.0f / l) : V3(0, 1, 0); }
inline V3 mix(V3 a, V3 b, float t) { return a + (b - a) * t; }
inline float mix(float a, float b, float t) { return a + (b - a) * t; }
inline float clampf(float x, float a = 0, float b = 1) { return x < a ? a : (x > b ? b : x); }
inline float sstep(float a, float b, float x) { float t = clampf((x - a) / (b - a)); return t * t * (3 - 2 * t); }
inline float sq(float x) { return x * x; }
inline V3 vmin(V3 a, V3 b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
inline V3 vmax(V3 a, V3 b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }
inline V3 vabs(V3 a) { return {std::fabs(a.x), std::fabs(a.y), std::fabs(a.z)}; }
/** rotate v about unit axis k */
inline V3 rotAx(V3 v, V3 k, float a) { float c = std::cos(a), s = std::sin(a); return v * c + cross(k, v) * s + k * (dot(k, v) * (1 - c)); }

/* smooth booleans (quadratic, k = blend width) */
inline float smin(float a, float b, float k) { float h = std::max(k - std::fabs(a - b), 0.0f) / k; return std::min(a, b) - h * h * k * 0.25f; }
inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }

/* deterministic noise */
inline uint32_t hash32(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
inline float hash3i(int x, int y, int z, int s = 0) { return (hash32((uint32_t)x * 73856093u ^ hash32((uint32_t)y * 19349663u ^ hash32((uint32_t)z * 83492791u + (uint32_t)s * 2654435761u))) & 0xffffff) / 16777216.0f; }
inline float vnoise(V3 p, int seed = 0) {
  int ix = (int)std::floor(p.x), iy = (int)std::floor(p.y), iz = (int)std::floor(p.z);
  float fx = p.x - ix, fy = p.y - iy, fz = p.z - iz;
  auto q = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  float ux = q(fx), uy = q(fy), uz = q(fz);
  auto h = [&](int a, int b, int c) { return hash3i(ix + a, iy + b, iz + c, seed); };
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), ux), mix(h(0, 1, 0), h(1, 1, 0), ux), uy), mix(mix(h(0, 0, 1), h(1, 0, 1), ux), mix(h(0, 1, 1), h(1, 1, 1), ux), uy), uz) * 2 - 1;
}
inline float fbm(V3 p, int oct = 4, int seed = 0) { float a = 0.5f, s = 0; for (int i = 0; i < oct; i++) { s += a * vnoise(p, seed + i); p = p * 2.03f + V3(1.7f, 9.2f, 3.1f); a *= 0.5f; } return s; }

/* primitives */
inline float sdSphere(V3 p, V3 c, float r) { return len(p - c) - r; }
inline float sdEllipsoid(V3 p, V3 c, V3 r) { V3 q = p - c; float k0 = len(q / r), k1 = len(q / (r * r)); return k1 > 1e-9f ? k0 * (k0 - 1.0f) / k1 : -std::min(r.x, std::min(r.y, r.z)); }
inline float sdCapsule(V3 p, V3 a, V3 b, float r) { V3 pa = p - a, ba = b - a; float h = clampf(dot(pa, ba) / dot(ba, ba)); return len(pa - ba * h) - r; }
/** capsule with linearly varying radius (cheap, slightly non-metric) */
inline float sdCone(V3 p, V3 a, V3 b, float ra, float rb) { V3 pa = p - a, ba = b - a; float h = clampf(dot(pa, ba) / dot(ba, ba)); return len(pa - ba * h) - mix(ra, rb, h); }
inline float sdBox(V3 p, V3 b) { V3 q = vabs(p) - b; return len(vmax(q, V3(0))) + std::min(std::max(q.x, std::max(q.y, q.z)), 0.0f); }

/* orthonormal frame: T along a->b, F = "front", L = lateral */
struct Frame {
  V3 o, T, F_, L; float len_;
  Frame() {}
  Frame(V3 a, V3 b, V3 frontHint) { o = a; len_ = len(b - a); T = norm(b - a); F_ = norm(frontHint - T * dot(frontHint, T)); L = cross(F_, T); if (L.x < 0) L = -L; }
  /** local coords: x lateral, y along (metres), z front */
  V3 to(V3 p) const { V3 d = p - o; return {dot(d, L), dot(d, T), dot(d, F_)}; }
  V3 at(float x, float y, float z) const { return o + L * x + T * y + F_ * z; }
  V3 dir(V3 v) const { return L * v.x + T * v.y + F_ * v.z; }
};
/** muscle belly along a->b with radii ra (origin), rm (belly at tm), rb (insertion); fl scales thickness along axis fd (fl<1 = flat) */
inline float sdMuscle(V3 p, V3 a, V3 b, float ra, float rm, float rb, float tm, V3 fd = V3(0, 0, 1), float fl = 1.0f) {
  V3 ba = b - a, pa = p - a; float L2 = dot(ba, ba); float t = clampf(dot(pa, ba) / L2); V3 q = pa - ba * t;
  if (fl != 1.0f) { float c = dot(q, fd); q = q + fd * (c * (1.0f / fl - 1.0f)); }
  float u = t < tm ? t / tm : (1 - t) / (1 - tm); u = u * u * (3 - 2 * u); float r = mix(t < tm ? ra : rb, rm, u);
  return (len(q) - r) * std::min(1.0f, fl);
}

struct Mesh {
  std::vector<V3> p, n; std::vector<std::array<int, 3>> t;
  void append(const Mesh &o) { int b = (int)p.size(); p.insert(p.end(), o.p.begin(), o.p.end()); n.insert(n.end(), o.n.begin(), o.n.end()); for (auto &q : o.t) t.push_back({q[0] + b, q[1] + b, q[2] + b}); }
  void bounds(V3 &lo, V3 &hi) const { lo = V3(1e9f); hi = V3(-1e9f); for (auto &v : p) { lo = vmin(lo, v); hi = vmax(hi, v); } }
  void smoothNormals() { n.assign(p.size(), V3(0)); for (auto &q : t) { V3 a = p[q[0]], b = p[q[1]], c = p[q[2]]; V3 fn = cross(b - a, c - a); for (int k = 0; k < 3; k++) n[q[k]] += fn; } for (auto &v : n) v = norm(v); }
};

struct Timer { std::chrono::steady_clock::time_point t0 = std::chrono::steady_clock::now(); double s() { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); } };
static int THREADS = 2;
template <class Fn> void parallelFor(int n, Fn f, int chunk = 1) {
  std::atomic<int> next(0); std::vector<std::thread> th; int k = std::max(1, THREADS);
  auto run = [&]() { for (;;) { int i = next.fetch_add(chunk); if (i >= n) break; for (int j = i; j < std::min(n, i + chunk); j++) f(j); } };
  for (int i = 1; i < k; i++) th.emplace_back(run); run(); for (auto &x : th) x.join();
}

template <class Fn> V3 gradient(const Fn &f, V3 p, float e) {
  const V3 a(1, -1, -1), b(-1, -1, 1), c(-1, 1, -1), d(1, 1, 1);
  V3 g = a * f(p + a * e) + b * f(p + b * e) + c * f(p + c * e) + d * f(p + d * e); return g / (4 * e);
}

/** Sparse surface nets of f=0, projected onto the surface, outward normals from the gradient. */
template <class Fn> Mesh surfaceNets(const Fn &f, V3 lo, V3 hi, float h, float eps = 0.0006f, int project = 3, float slack = 1.7f) {
  const int B = 8, C = 9; V3 ext = hi - lo; int bx = (int)std::ceil(ext.x / (h * B)), by = (int)std::ceil(ext.y / (h * B)), bz = (int)std::ceil(ext.z / (h * B));
  struct Blk { int x, y, z; float v[C * C * C]; int vid[B * B * B]; };
  std::vector<int> lut((size_t)bx * by * bz, -1); std::vector<uint8_t> act((size_t)bx * by * bz, 0); float diag = h * B * 0.5f * 1.7321f;
  parallelFor(by, [&](int y) { for (int z = 0; z < bz; z++) for (int x = 0; x < bx; x++) { V3 c = lo + V3(x + 0.5f, y + 0.5f, z + 0.5f) * (h * B); if (std::fabs(f(c)) < diag * slack + 0.003f) act[((size_t)y * bz + z) * bx + x] = 1; } });
  std::vector<Blk> bl; for (int y = 0; y < by; y++) for (int z = 0; z < bz; z++) for (int x = 0; x < bx; x++) { size_t i = ((size_t)y * bz + z) * bx + x; if (act[i]) { lut[i] = (int)bl.size(); bl.emplace_back(); bl.back().x = x; bl.back().y = y; bl.back().z = z; } }
  parallelFor((int)bl.size(), [&](int bi) { Blk &b = bl[bi]; V3 o = lo + V3(b.x, b.y, b.z) * (h * B); for (int y = 0; y < C; y++) for (int z = 0; z < C; z++) for (int x = 0; x < C; x++) b.v[(y * C + z) * C + x] = f(o + V3(x, y, z) * h); }, 4);
  Mesh m;
  for (auto &b : bl) { V3 o = lo + V3(b.x, b.y, b.z) * (h * B);
    for (int y = 0; y < B; y++) for (int z = 0; z < B; z++) for (int x = 0; x < B; x++) { float c[8]; int s = 0; for (int k = 0; k < 8; k++) { c[k] = b.v[((y + (k >> 1 & 1)) * C + (z + (k >> 2))) * C + x + (k & 1)]; if (c[k] < 0) s |= 1 << k; } int &id = b.vid[(y * B + z) * B + x]; id = -1; if (s == 0 || s == 255) continue;
      static const int E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}}; V3 a(0); int n = 0;
      for (auto &e : E) { bool i0 = c[e[0]] < 0, i1 = c[e[1]] < 0; if (i0 == i1) continue; float t = c[e[0]] / (c[e[0]] - c[e[1]]); V3 p0(e[0] & 1, e[0] >> 1 & 1, e[0] >> 2), p1(e[1] & 1, e[1] >> 1 & 1, e[1] >> 2); a += mix(p0, p1, t); n++; }
      id = (int)m.p.size(); m.p.push_back(o + (V3(x, y, z) + a / (float)n) * h); } }
  auto vid = [&](int gx, int gy, int gz) -> int { if (gx < 0 || gy < 0 || gz < 0) return -1; int X = gx / B, Y = gy / B, Z = gz / B; if (X >= bx || Y >= by || Z >= bz) return -1; int bi = lut[((size_t)Y * bz + Z) * bx + X]; if (bi < 0) return -1; return bl[bi].vid[((gy % B) * B + gz % B) * B + gx % B]; };
  auto quad = [&](int a, int b, int c, int d, bool flip) { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) std::swap(b, d); if (len(m.p[a] - m.p[c]) < len(m.p[b] - m.p[d])) { m.t.push_back({a, b, c}); m.t.push_back({a, c, d}); } else { m.t.push_back({a, b, d}); m.t.push_back({b, c, d}); } };
  for (auto &b : bl) for (int y = 0; y < B; y++) for (int z = 0; z < B; z++) for (int x = 0; x < B; x++) { float v0 = b.v[(y * C + z) * C + x]; bool i0 = v0 < 0; int gx = b.x * B + x, gy = b.y * B + y, gz = b.z * B + z;
    float vx = b.v[(y * C + z) * C + x + 1], vy = b.v[((y + 1) * C + z) * C + x], vz = b.v[(y * C + z + 1) * C + x];
    if ((vx < 0) != i0) quad(vid(gx, gy - 1, gz - 1), vid(gx, gy, gz - 1), vid(gx, gy, gz), vid(gx, gy - 1, gz), !i0);
    if ((vy < 0) != i0) quad(vid(gx - 1, gy, gz - 1), vid(gx - 1, gy, gz), vid(gx, gy, gz), vid(gx, gy, gz - 1), !i0);
    if ((vz < 0) != i0) quad(vid(gx - 1, gy - 1, gz), vid(gx, gy - 1, gz), vid(gx, gy, gz), vid(gx - 1, gy, gz), !i0); }
  m.n.resize(m.p.size());
  parallelFor((int)m.p.size(), [&](int i) { V3 p = m.p[i], p0 = p; for (int k = 0; k < project; k++) { float d = f(p); V3 g = gradient(f, p, eps); float g2 = dot(g, g); if (g2 < 1e-6f) break; V3 s = g * (d / g2); float l = len(s); if (l > h) s = s * (h / l); p = p - s; if (l < 1e-6f) break; } if (len(p - p0) > 1.5f * h) p = p0; m.p[i] = p; m.n[i] = norm(gradient(f, p, eps)); }, 256);
  return m;
}

/** keep only triangles whose three vertices satisfy keep(v) */
template <class Fn> void filterMesh(Mesh &m, Fn keepTri) { std::vector<std::array<int, 3>> t; for (size_t i = 0; i < m.t.size(); i++) if (keepTri((int)i)) t.push_back(m.t[i]); std::vector<int> re(m.p.size(), -1); Mesh o; for (auto &q : t) { std::array<int, 3> r; for (int k = 0; k < 3; k++) { int v = q[k]; if (re[v] < 0) { re[v] = (int)o.p.size(); o.p.push_back(m.p[v]); if (!m.n.empty()) o.n.push_back(m.n[v]); } r[k] = re[v]; } o.t.push_back(r); } m = std::move(o); }
/** drop connected components with fewer triangles than minTris */
inline void dropSmall(Mesh &m, int minTris) { std::vector<int> par(m.p.size()); for (size_t i = 0; i < par.size(); i++) par[i] = (int)i; std::function<int(int)> find = [&](int a) { while (par[a] != a) { par[a] = par[par[a]]; a = par[a]; } return a; }; for (auto &q : m.t) { int a = find(q[0]), b = find(q[1]), c = find(q[2]); par[b] = a; par[c] = a; } std::unordered_map<int, int> cnt; for (auto &q : m.t) cnt[find(q[0])]++; filterMesh(m, [&](int i) { return cnt[find(m.t[i][0])] >= minTris; }); }

/* ---------------------------------------------------------------- QEM */
struct Quadric { double a[10] = {0}; void plane(double x, double y, double z, double d, double w) { a[0] += w * x * x; a[1] += w * x * y; a[2] += w * x * z; a[3] += w * x * d; a[4] += w * y * y; a[5] += w * y * z; a[6] += w * y * d; a[7] += w * z * z; a[8] += w * z * d; a[9] += w * d * d; }
  void add(const Quadric &o) { for (int i = 0; i < 10; i++) a[i] += o.a[i]; }
  double eval(double x, double y, double z) const { return a[0] * x * x + 2 * a[1] * x * y + 2 * a[2] * x * z + 2 * a[3] * x + a[4] * y * y + 2 * a[5] * y * z + 2 * a[6] * y + a[7] * z * z + 2 * a[8] * z + a[9]; } };
/** Quadric edge collapse. vw = optional importance per vertex (bigger keeps more). reg pushes towards even triangles. */
inline void decimate(Mesh &m, int target, const std::vector<float> *vw = nullptr, double reg = 2e-4, double maxCost = 1e30) {
  int nv = (int)m.p.size(), nt = (int)m.t.size(); if (nt <= target) return; std::vector<Quadric> Q(nv); std::vector<std::vector<int>> v2t(nv); std::vector<uint8_t> talive(nt, 1), valive(nv, 1); std::vector<int> ver(nv, 0); std::vector<float> W(nv, 1.0f); if (vw) W = *vw;
  auto fn = [&](int t) { V3 a = m.p[m.t[t][0]], b = m.p[m.t[t][1]], c = m.p[m.t[t][2]]; return cross(b - a, c - a); };
  std::unordered_map<uint64_t, int> ec; ec.reserve(nt * 2); auto key = [](int a, int b) { if (a > b) std::swap(a, b); return ((uint64_t)a << 32) | (uint32_t)b; };
  for (int i = 0; i < nt; i++) { V3 n = fn(i); float A = len(n) * 0.5f; n = norm(n); double d = -dot(n, m.p[m.t[i][0]]); for (int k = 0; k < 3; k++) { int v = m.t[i][k]; Q[v].plane(n.x, n.y, n.z, d, A * W[v]); v2t[v].push_back(i); ec[key(v, m.t[i][(k + 1) % 3])]++; } }
  for (int i = 0; i < nt; i++) { V3 n = norm(fn(i)); for (int k = 0; k < 3; k++) { int a = m.t[i][k], b = m.t[i][(k + 1) % 3]; if (ec[key(a, b)] == 1) { V3 e = m.p[b] - m.p[a]; V3 bn = norm(cross(e, n)); double d = -dot(bn, m.p[a]); double w = dot(e, e) * 6.0 * W[a]; Q[a].plane(bn.x, bn.y, bn.z, d, w); Q[b].plane(bn.x, bn.y, bn.z, d, w); } } }
  struct Item { double c; int a, b, va, vb; float x, y, z; bool operator<(const Item &o) const { return c > o.c; } }; std::priority_queue<Item> heap;
  auto push = [&](int a, int b) { Quadric q = Q[a]; q.add(Q[b]); V3 pa = m.p[a], pb = m.p[b]; double A = q.a[0], Bq = q.a[1], C = q.a[2], D = q.a[4], E = q.a[5], F_ = q.a[7]; double bx = -q.a[3], by = -q.a[6], bz = -q.a[8]; double det = A * (D * F_ - E * E) - Bq * (Bq * F_ - E * C) + C * (Bq * E - D * C); V3 best = (pa + pb) * 0.5f; double L2 = dot(pb - pa, pb - pa); double c = q.eval(best.x, best.y, best.z);
    double ca = q.eval(pa.x, pa.y, pa.z), cb = q.eval(pb.x, pb.y, pb.z); if (ca < c) { c = ca; best = pa; } if (cb < c) { c = cb; best = pb; }
    double tr = A + D + F_; if (std::fabs(det) > 1e-7 * tr * tr * tr) { double x = (bx * (D * F_ - E * E) - Bq * (by * F_ - E * bz) + C * (by * E - D * bz)) / det, y = (A * (by * F_ - bz * E) - bx * (Bq * F_ - E * C) + C * (Bq * bz - by * C)) / det, z = (A * (D * bz - E * by) - Bq * (Bq * bz - by * C) + bx * (Bq * E - D * C)) / det; V3 o((float)x, (float)y, (float)z); if (dot(o - (pa + pb) * 0.5f, o - (pa + pb) * 0.5f) < L2 * 1.5) { double co = q.eval(x, y, z); if (co < c) { c = co; best = o; } } }
    c = std::max(c, 0.0) + reg * L2 * L2 * std::max(W[a], W[b]); heap.push({c, a, b, ver[a], ver[b], best.x, best.y, best.z}); };
  for (auto &e : ec) push((int)(e.first >> 32), (int)(e.first & 0xffffffff));
  int alive = nt; std::vector<int> na, nb;
  while (alive > target && !heap.empty()) {
    Item it = heap.top(); heap.pop(); int a = it.a, b = it.b; if (!valive[a] || !valive[b] || ver[a] != it.va || ver[b] != it.vb) continue; if (it.c > maxCost) break; V3 np(it.x, it.y, it.z);
    na.clear(); nb.clear(); for (int t : v2t[a]) if (talive[t]) for (int k = 0; k < 3; k++) if (m.t[t][k] != a) na.push_back(m.t[t][k]); for (int t : v2t[b]) if (talive[t]) for (int k = 0; k < 3; k++) if (m.t[t][k] != b) nb.push_back(m.t[t][k]);
    std::sort(na.begin(), na.end()); na.erase(std::unique(na.begin(), na.end()), na.end()); std::sort(nb.begin(), nb.end()); nb.erase(std::unique(nb.begin(), nb.end()), nb.end()); int common = 0, shared = 0; { size_t i = 0, j = 0; while (i < na.size() && j < nb.size()) { if (na[i] < nb[j]) i++; else if (na[i] > nb[j]) j++; else { common++; i++; j++; } } } for (int t : v2t[a]) if (talive[t]) for (int k = 0; k < 3; k++) if (m.t[t][k] == b) shared++;
    if (common != shared || shared == 0) continue; bool ok = true;
    for (int side = 0; side < 2 && ok; side++) { int v = side ? b : a, o = side ? a : b; for (int t : v2t[v]) { if (!talive[t]) continue; bool has = false; V3 q[3]; for (int k = 0; k < 3; k++) { int id = m.t[t][k]; if (id == o) has = true; q[k] = id == v ? np : m.p[id]; } if (has) continue; V3 n0 = fn(t), n1 = cross(q[1] - q[0], q[2] - q[0]); float l0 = len(n0), l1 = len(n1); if (l1 < 1e-14f || dot(n0, n1) < 0.25f * l0 * l1) { ok = false; break; } float e = std::max(dot(q[1] - q[0], q[1] - q[0]), std::max(dot(q[2] - q[1], q[2] - q[1]), dot(q[0] - q[2], q[0] - q[2]))); if (l1 < 0.06f * e && l1 / e < l0 / std::max(1e-12f, std::max(dot(m.p[m.t[t][1]] - m.p[m.t[t][0]], m.p[m.t[t][1]] - m.p[m.t[t][0]]), std::max(dot(m.p[m.t[t][2]] - m.p[m.t[t][1]], m.p[m.t[t][2]] - m.p[m.t[t][1]]), dot(m.p[m.t[t][0]] - m.p[m.t[t][2]], m.p[m.t[t][0]] - m.p[m.t[t][2]]))))) { ok = false; break; } } }
    if (!ok) continue;
    m.p[a] = np; Q[a].add(Q[b]); W[a] = std::max(W[a], W[b]); valive[b] = 0; ver[a]++; std::vector<int> keep; for (int t : v2t[a]) if (talive[t]) { bool has = false; for (int k = 0; k < 3; k++) if (m.t[t][k] == b) has = true; if (has) { talive[t] = 0; alive--; } else keep.push_back(t); } for (int t : v2t[b]) if (talive[t]) { for (int k = 0; k < 3; k++) if (m.t[t][k] == b) m.t[t][k] = a; keep.push_back(t); } v2t[a].swap(keep); std::vector<int>().swap(v2t[b]);
    na.clear(); for (int t : v2t[a]) for (int k = 0; k < 3; k++) if (m.t[t][k] != a) na.push_back(m.t[t][k]); std::sort(na.begin(), na.end()); na.erase(std::unique(na.begin(), na.end()), na.end()); for (int n : na) push(a, n);
  }
  filterMesh(m, [&](int i) { return (bool)talive[i]; });
}

/* ---------------------------------------------------------------- BVH */
struct BVH {
  struct Node { V3 lo, hi; int l, r, s, n; }; std::vector<Node> nodes; std::vector<int> tri; const Mesh *m = nullptr;
  void build(const Mesh &mesh) { m = &mesh; int n = (int)mesh.t.size(); tri.resize(n); std::vector<V3> c(n); for (int i = 0; i < n; i++) { tri[i] = i; auto &t = mesh.t[i]; c[i] = (mesh.p[t[0]] + mesh.p[t[1]] + mesh.p[t[2]]) / 3.0f; } nodes.clear(); nodes.reserve(n); if (n) rec(0, n, c); }
  int rec(int s, int e, std::vector<V3> &c) { int id = (int)nodes.size(); nodes.emplace_back(); V3 lo(1e9f), hi(-1e9f), cl(1e9f), ch(-1e9f); for (int i = s; i < e; i++) { auto &t = m->t[tri[i]]; for (int k = 0; k < 3; k++) { lo = vmin(lo, m->p[t[k]]); hi = vmax(hi, m->p[t[k]]); } cl = vmin(cl, c[tri[i]]); ch = vmax(ch, c[tri[i]]); } Node nd; nd.lo = lo; nd.hi = hi; nd.l = nd.r = -1; nd.s = s; nd.n = e - s; if (e - s > 4) { V3 d = ch - cl; int ax = d.x > d.y ? (d.x > d.z ? 0 : 2) : (d.y > d.z ? 1 : 2); int mid = (s + e) / 2; std::nth_element(tri.begin() + s, tri.begin() + mid, tri.begin() + e, [&](int a, int b) { return c[a][ax] < c[b][ax]; }); nd.n = 0; nodes[id] = nd; int l = rec(s, mid, c), r = rec(mid, e, c); nodes[id].l = l; nodes[id].r = r; } else nodes[id] = nd; return id; }
  static bool box(const Node &n, V3 o, V3 inv, float tmax) { float a = (n.lo.x - o.x) * inv.x, b = (n.hi.x - o.x) * inv.x; float t0 = std::min(a, b), t1 = std::max(a, b); a = (n.lo.y - o.y) * inv.y; b = (n.hi.y - o.y) * inv.y; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b)); a = (n.lo.z - o.z) * inv.z; b = (n.hi.z - o.z) * inv.z; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b)); return t1 >= std::max(t0, 0.0f) && t0 < tmax; }
  /** nearest hit; returns tri index or -1 */
  int cast(V3 o, V3 d, float &t, float &u, float &v, bool any = false) const { if (nodes.empty()) return -1; V3 inv(1 / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1 / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1 / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f)); int st[64], sp = 0; st[sp++] = 0; int hit = -1;
    while (sp) { const Node &n = nodes[st[--sp]]; if (!box(n, o, inv, t)) continue; if (n.l < 0) { for (int i = n.s; i < n.s + n.n; i++) { auto &q = m->t[tri[i]]; V3 a = m->p[q[0]], e1 = m->p[q[1]] - a, e2 = m->p[q[2]] - a; V3 pv = cross(d, e2); float det = dot(e1, pv); if (std::fabs(det) < 1e-14f) continue; float id = 1 / det; V3 tv = o - a; float uu = dot(tv, pv) * id; if (uu < 0 || uu > 1) continue; V3 qv = cross(tv, e1); float vv = dot(d, qv) * id; if (vv < 0 || uu + vv > 1) continue; float tt = dot(e2, qv) * id; if (tt > 1e-5f && tt < t) { t = tt; u = uu; v = vv; hit = tri[i]; if (any) return hit; } } } else { V3 c0 = (nodes[n.l].lo + nodes[n.l].hi) * 0.5f, c1 = (nodes[n.r].lo + nodes[n.r].hi) * 0.5f; if (dot(c0 - o, d) < dot(c1 - o, d)) { st[sp++] = n.r; st[sp++] = n.l; } else { st[sp++] = n.l; st[sp++] = n.r; } } } return hit; }
  static float d2box(const Node &n, V3 p) { V3 q = vmax(vmax(n.lo - p, p - n.hi), V3(0)); return dot(q, q); }
  static V3 closestTri(V3 p, V3 a, V3 b, V3 c, float &u, float &v) { V3 ab = b - a, ac = c - a, ap = p - a; float d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) { u = v = 0; return a; } V3 bp = p - b; float d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; return b; } float vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; return a + ab * u; } V3 cp = p - c; float d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; return c; } float vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); return a + ac * v; } float va = d3 * d6 - d5 * d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { float w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 1 - w; v = w; return b + (c - b) * w; } float dn = 1 / (va + vb + vc); u = vb * dn; v = vc * dn; return a + ab * u + ac * v; }
  int closest(V3 p, float &best2, float &u, float &v) const { int st[64], sp = 0, hit = -1; st[sp++] = 0; while (sp) { const Node &n = nodes[st[--sp]]; if (d2box(n, p) >= best2) continue; if (n.l < 0) { for (int i = n.s; i < n.s + n.n; i++) { auto &q = m->t[tri[i]]; float uu, vv; V3 c = closestTri(p, m->p[q[0]], m->p[q[1]], m->p[q[2]], uu, vv); float d = dot(c - p, c - p); if (d < best2) { best2 = d; u = uu; v = vv; hit = tri[i]; } } } else { float a = d2box(nodes[n.l], p), b = d2box(nodes[n.r], p); if (a < b) { st[sp++] = n.r; st[sp++] = n.l; } else { st[sp++] = n.l; st[sp++] = n.r; } } } return hit; }
};

/* ---------------------------------------------------------------- clay renderer */
struct Shot { V3 pos, target; float fov; };
struct Clay {
  const Mesh *m; BVH bvh; std::vector<V3> col; // per triangle colour (optional)
  std::vector<float> gloss;
  void init(const Mesh &mesh) { m = &mesh; bvh.build(mesh); }
  void render(const std::vector<Shot> &shots, int w, int h, int cols, const char *file, int ao = 12, int ss = 1) {
    int n = (int)shots.size(), rows = (n + cols - 1) / cols; std::vector<uint8_t> img((size_t)w * cols * h * rows * 3, 0);
    for (int si = 0; si < n; si++) { const Shot &s = shots[si]; V3 f = norm(s.target - s.pos), r = norm(cross(f, V3(0, 1, 0))), u = cross(r, f); float k = std::tan(s.fov * PI / 360); int ox = (si % cols) * w, oy = (si / cols) * h;
      V3 key = norm(r * -0.55f + u * 0.75f - f * 0.55f), rim = norm(r * 0.7f + u * 0.35f + f * 0.75f), rim2 = norm(r * -0.8f + u * 0.2f + f * 0.6f);
      parallelFor(h, [&](int y) { uint32_t seed = hash32(y * 7919 + si * 104729 + 1); auto rnd = [&]() { seed = seed * 1664525u + 1013904223u; return (seed >> 8) / 16777216.0f; };
        for (int x = 0; x < w; x++) { V3 acc(0); for (int q = 0; q < ss * ss; q++) { float px = (x + ((q % ss) + 0.5f) / ss) / w * 2 - 1, py = 1 - (y + ((q / ss) + 0.5f) / ss) / h * 2; V3 d = norm(f + r * (px * k * w / h) + u * (py * k)); float t = 1e9f, bu, bv; int hit = bvh.cast(s.pos, d, t, bu, bv); V3 c;
            if (hit < 0) { float g = 0.16f + 0.10f * (1 - py); c = V3(g, g * 1.02f, g * 1.06f); } else { auto &T = m->t[hit]; V3 N = norm(m->n[T[0]] * (1 - bu - bv) + m->n[T[1]] * bu + m->n[T[2]] * bv); V3 P = s.pos + d * t; if (dot(N, d) > 0) N = -N; V3 al = col.empty() ? V3(0.55f) : col[hit]; float gl = gloss.empty() ? 0.15f : gloss[hit]; V3 tt, bb; { float sg = N.z >= 0 ? 1 : -1, a = -1 / (sg + N.z), cc = N.x * N.y * a; tt = V3(1 + sg * N.x * N.x * a, sg * cc, -sg * N.x); bb = V3(cc, sg + N.y * N.y * a, -N.y); }
              float A = 0; for (int i = 0; i < ao; i++) { float r1 = (i + rnd()) / ao, r2 = rnd() * 2 * PI, rr = std::sqrt(r1); V3 dd = tt * (rr * std::cos(r2)) + bb * (rr * std::sin(r2)) + N * std::sqrt(std::max(0.0f, 1 - r1)); float tm = 0.35f, a, b; if (bvh.cast(P + N * 0.0006f, dd, tm, a, b, true) < 0) A += 1; else A += clampf(tm / 0.35f) * 0.6f; } A = ao ? A / ao : 1;
              auto lit = [&](V3 L, int ns) { float nl = dot(N, L); if (nl <= 0) return 0.0f; float v = 0; for (int i = 0; i < ns; i++) { V3 j = norm(L + V3(rnd() - 0.5f, rnd() - 0.5f, rnd() - 0.5f) * 0.12f); float tm = 5, a, b; if (bvh.cast(P + N * 0.0008f, j, tm, a, b, true) < 0) v += 1; } return nl * v / ns; };
              float K = lit(key, 3); float R1 = lit(rim, 1), R2 = lit(rim2, 1); V3 V = -d; auto spec = [&](V3 L, float pw) { V3 H = norm(L + V); return std::pow(std::max(0.0f, dot(N, H)), pw); }; float up = 0.5f + 0.5f * N.y; V3 amb = mix(V3(0.17f, 0.15f, 0.14f), V3(0.30f, 0.34f, 0.40f), up) * A; c = al * (amb + V3(1.0f, 0.95f, 0.86f) * (K * 1.15f) + V3(0.5f, 0.65f, 0.9f) * (R1 * 0.55f) + V3(0.9f, 0.6f, 0.4f) * (R2 * 0.35f)); float fr = std::pow(1 - std::max(0.0f, dot(N, V)), 4.0f); c += V3(1) * (gl * (K > 0 ? spec(key, 60) * 1.6f : 0) + gl * spec(rim, 30) * 0.7f * (R1 > 0) + fr * 0.10f * A); }
            acc += c; } acc = acc / (float)(ss * ss); uint8_t *o = &img[((size_t)(oy + y) * w * cols + ox + x) * 3]; for (int k2 = 0; k2 < 3; k2++) o[k2] = (uint8_t)(255 * std::pow(clampf(acc[k2]), 1 / 2.2f)); } }, 4); }
    FILE *fp = fopen(file, "wb"); fprintf(fp, "P6\n%d %d\n255\n", w * cols, h * rows); fwrite(img.data(), 1, img.size(), fp); fclose(fp);
  }
};

// Offline cloth: small-step XPBD on particle grids draped over the figure's distance field.
#pragma once
#include "geo.h"

/** trilinear cache of a distance function */
struct SDFGrid {
  V3 lo; float h = 0.006f; int nx = 0, ny = 0, nz = 0; std::vector<float> d;
  template <class Fn> void build(const Fn &f, V3 l, V3 hi, float cell) { lo = l; h = cell; nx = (int)std::ceil((hi.x - l.x) / h) + 1; ny = (int)std::ceil((hi.y - l.y) / h) + 1; nz = (int)std::ceil((hi.z - l.z) / h) + 1; d.resize((size_t)nx * ny * nz); parallelFor(ny, [&](int y) { for (int z = 0; z < nz; z++) for (int x = 0; x < nx; x++) d[((size_t)y * nz + z) * nx + x] = f(lo + V3(x, y, z) * h); }); }
  float at(V3 p) const { V3 q = (p - lo) / h; q.x = clampf(q.x, 0, nx - 1.001f); q.y = clampf(q.y, 0, ny - 1.001f); q.z = clampf(q.z, 0, nz - 1.001f); int x = (int)q.x, y = (int)q.y, z = (int)q.z; float fx = q.x - x, fy = q.y - y, fz = q.z - z; const float *b = &d[((size_t)y * nz + z) * nx + x], *c = b + (size_t)nx * nz; auto l = [&](const float *a) { return mix(mix(a[0], a[1], fx), mix(a[nx], a[nx + 1], fx), fz); }; return mix(l(b), l(c), fy); }
  V3 grad(V3 p) const { float e = h * 0.75f; return norm(V3(at(p + V3(e, 0, 0)) - at(p - V3(e, 0, 0)), at(p + V3(0, e, 0)) - at(p - V3(0, e, 0)), at(p + V3(0, 0, e)) - at(p - V3(0, 0, e)))); }
};

struct Cloth {
  struct Dist { int a, b; float l, c; }; // rest length, compliance
  std::vector<V3> x, v, p; std::vector<float> im; std::vector<Dist> D; std::vector<std::array<int, 3>> tri; const SDFGrid *col = nullptr;
  float thick = 0.004f, fric = 0.5f, damp = 1.5f, selfR = 0; V3 g = V3(0, -9.8f, 0); std::vector<int> selfGroup; // particles with |group diff| small ignore each other via rest distance
  std::vector<V3> rest; std::function<void(Cloth &, float, float)> extra; std::unordered_set<uint64_t> seen;
  int add(V3 q, float m = 1) { x.push_back(q); v.push_back(V3(0)); im.push_back(m); return (int)x.size() - 1; }
  void link(int a, int b, float l, float c) { if (a == b || a < 0 || b < 0) return; uint64_t k = a < b ? ((uint64_t)a << 32 | (uint32_t)b) : ((uint64_t)b << 32 | (uint32_t)a); if (!seen.insert(k).second) return; D.push_back({a, b, l, c}); }
  void shuffle(uint32_t s = 7) { for (size_t i = D.size(); i > 1; i--) { s = hash32(s + (uint32_t)i); std::swap(D[i - 1], D[s % i]); } }
  void selfCollide() {
    float r = selfR, inv = 1 / r; int n = (int)x.size(); const int H = 1 << 17; static std::vector<int> head, next; head.assign(H, -1); next.resize(n); auto cell = [&](int a, int b, int c) { return (int)(hash32((uint32_t)a * 73856093u ^ (uint32_t)b * 19349663u ^ (uint32_t)c * 83492791u) & (H - 1)); };
    for (int i = 0; i < n; i++) { int h = cell((int)std::floor(p[i].x * inv), (int)std::floor(p[i].y * inv), (int)std::floor(p[i].z * inv)); next[i] = head[h]; head[h] = i; }
    for (int i = 0; i < n; i++) { int cx = (int)std::floor(p[i].x * inv), cy = (int)std::floor(p[i].y * inv), cz = (int)std::floor(p[i].z * inv); for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) for (int j = head[cell(cx + a, cy + b, cz + c)]; j >= 0; j = next[j]) { if (j <= i) continue; V3 d = p[i] - p[j]; float l2 = dot(d, d); if (l2 > r * r || l2 < 1e-14f) continue; V3 rd = rest[i] - rest[j]; if (dot(rd, rd) < r * r * 6.0f) continue; float l = std::sqrt(l2), w = im[i] + im[j]; if (w <= 0) continue; V3 s = d * ((r - l) / l / w * 0.6f); p[i] += s * im[i]; p[j] -= s * im[j]; } }
  }
  void run(float T, float dt) {
    if (rest.empty()) rest = x; int steps = (int)(T / dt), n = (int)x.size(); p = x; float idt2 = 1 / (dt * dt); float kd = std::exp(-damp * dt);
    for (int s = 0; s < steps; s++) {
      for (int i = 0; i < n; i++) if (im[i] > 0) { v[i] = (v[i] + g * dt) * kd; float l = len(v[i]); if (l > 4.0f) v[i] *= 4.0f / l; p[i] = x[i] + v[i] * dt; } else p[i] = x[i];
      for (auto &c : D) { V3 d = p[c.a] - p[c.b]; float l = std::sqrt(dot(d, d)); if (l < 1e-9f) continue; float w = im[c.a] + im[c.b]; if (w <= 0) continue; float k = -(l - c.l) / (w + c.c * idt2) / l; p[c.a] += d * (k * im[c.a]); p[c.b] -= d * (k * im[c.b]); }
      if (extra) extra(*this, s * dt, dt);
      if (selfR > 0 && s % 3 == 0) selfCollide();
      if (col) for (int i = 0; i < n; i++) if (im[i] > 0) { float d = col->at(p[i]); if (d < thick) { V3 nn = col->grad(p[i]); float pen = thick - d; p[i] += nn * pen; V3 dx = p[i] - x[i]; V3 t = dx - nn * dot(dx, nn); float tl = len(t); if (tl > 1e-9f) p[i] -= t * std::min(1.0f, fric * pen / tl + 0.02f); } }
      for (int i = 0; i < n; i++) { v[i] = (p[i] - x[i]) / dt; x[i] = p[i]; }
    }
  }
  float maxStretch() const { double s = 0; int n = 0; float m = 0; for (auto &c : D) if (c.c < 1e-9f) { float e = len(x[c.a] - x[c.b]) / c.l; m = std::max(m, e); s += e; n++; } printf("   stretch mean %.3f max %.3f\n", s / std::max(1, n), m); return m; }
};

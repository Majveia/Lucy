// Sculpting library for THE DUST: exact-ish signed distances, smooth booleans, 2D profiles, noise and erosion.
#pragma once
#include <cmath>
#include <cstdint>
#include <algorithm>
#include <vector>
#include <functional>
#include <string>
struct V { float x, y, z; V(float a = 0) : x(a), y(a), z(a) {} V(float a, float b, float c) : x(a), y(b), z(c) {} };
static inline V operator+(V a, V b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V operator-(V a, V b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V operator-(V a) { return V(-a.x, -a.y, -a.z); }
static inline V operator*(V a, V b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline V operator*(V a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline V operator*(float s, V a) { return a * s; }
static inline V operator/(V a, V b) { return V(a.x / b.x, a.y / b.y, a.z / b.z); }
static inline V operator/(V a, float s) { return a * (1.f / s); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline float len(V a) { return std::sqrt(dot(a, a)); }
static inline V norm(V a) { float l = len(a); return l > 1e-12f ? a / l : V(0, 1, 0); }
static inline V vabs(V a) { return V(std::fabs(a.x), std::fabs(a.y), std::fabs(a.z)); }
static inline V vmax(V a, float b) { return V(std::max(a.x, b), std::max(a.y, b), std::max(a.z, b)); }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline V mix(V a, V b, float t) { return a + (b - a) * t; }
static inline float sstep(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float sq(float x) { return x * x; }
static inline float hyp(float a, float b) { return std::sqrt(a * a + b * b); }
static const float PI = 3.14159265f, TAU = 6.2831853f, DEG = PI / 180.f;
// ---- transforms (inverse rotations applied to the sample point)
static inline V rotX(V p, float a) { float c = std::cos(a), s = std::sin(a); return V(p.x, c * p.y + s * p.z, -s * p.y + c * p.z); }
static inline V rotY(V p, float a) { float c = std::cos(a), s = std::sin(a); return V(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }
static inline V rotZ(V p, float a) { float c = std::cos(a), s = std::sin(a); return V(c * p.x + s * p.y, -s * p.x + c * p.y, p.z); }
// ---- booleans
static inline float smin(float a, float b, float k) { if (k <= 0) return std::min(a, b); float h = std::max(k - std::fabs(a - b), 0.f) / k; return std::min(a, b) - h * h * k * 0.25f; }
static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
static inline float U(float a, float b) { return std::min(a, b); }
static inline float cut(float a, float b, float k = 0) { return smax(a, -b, k); }
// ---- primitives
static inline float sphere(V p, float r) { return len(p) - r; }
static inline float ellipsoid(V p, V r) { float k0 = len(p / r), k1 = len(p / (r * r)); return k1 < 1e-9f ? -std::min(r.x, std::min(r.y, r.z)) : k0 * (k0 - 1.f) / k1; }
static inline float box(V p, V b, float r = 0) { V q = vabs(p) - b + V(r); return len(vmax(q, 0)) + std::min(std::max(q.x, std::max(q.y, q.z)), 0.f) - r; }
static inline float capsule(V p, V a, V b, float r) { V pa = p - a, ba = b - a; float h = clampf(dot(pa, ba) / dot(ba, ba), 0, 1); return len(pa - ba * h) - r; }
static inline float roundCone(V p, V a, V b, float r1, float r2) { V ba = b - a; float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1.f / l2; V pa = p - a; float y = dot(pa, ba), z = y - l2; V q = pa * l2 - ba * y; float x2 = dot(q, q), y2 = y * y * l2, z2 = z * z * l2; float k = (rr > 0 ? 1.f : rr < 0 ? -1.f : 0.f) * rr * rr * x2; if ((z > 0 ? 1.f : -1.f) * a2 * z2 > k) return std::sqrt(x2 + z2) * il2 - r2; if ((y > 0 ? 1.f : -1.f) * a2 * y2 < k) return std::sqrt(x2 + y2) * il2 - r1; return (std::sqrt(x2 * a2 * il2) + y * rr) * il2 - r1; }
static inline float cylY(V p, float h, float r, float rd = 0) { float dx = hyp(p.x, p.z) - r + rd, dy = std::fabs(p.y) - h + rd; return std::min(std::max(dx, dy), 0.f) + hyp(std::max(dx, 0.f), std::max(dy, 0.f)) - rd; }
static inline float cylZ(V p, float h, float r, float rd = 0) { return cylY(V(p.x, p.z, p.y), h, r, rd); }
static inline float cylX(V p, float h, float r, float rd = 0) { return cylY(V(p.y, p.x, p.z), h, r, rd); }
static inline float torusZ(V p, float R, float r) { return hyp(hyp(p.x, p.y) - R, p.z) - r; }
static inline float torusY(V p, float R, float r) { return hyp(hyp(p.x, p.z) - R, p.y) - r; }
static inline float plane(V p, V n, float d) { return dot(p, n) - d; }
struct P2 { float x, y; };
static inline float seg2(float x, float y, P2 a, P2 b) { float pax = x - a.x, pay = y - a.y, bx = b.x - a.x, by = b.y - a.y; float h = clampf((pax * bx + pay * by) / (bx * bx + by * by + 1e-12f), 0, 1); return hyp(pax - bx * h, pay - by * h); }
static inline float poly2(float x, float y, const P2* v, int n) { float d = 1e18f, s = 1; for (int i = 0, j = n - 1; i < n; j = i, i++) { float ex = v[j].x - v[i].x, ey = v[j].y - v[i].y, wx = x - v[i].x, wy = y - v[i].y; float h = clampf((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12f), 0, 1); float bx = wx - ex * h, by = wy - ey * h; d = std::min(d, bx * bx + by * by); bool c1 = y >= v[i].y, c2 = y < v[j].y, c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * std::sqrt(d); }
static inline float extrude(float d2, float z, float h, float rd = 0) { float a = d2 + rd, b = std::fabs(z) - h + rd; return std::min(std::max(a, b), 0.f) + hyp(std::max(a, 0.f), std::max(b, 0.f)) - rd; }
static inline float ring2(float x, float y, float R, float w) { return std::fabs(hyp(x, y) - R) - w; }
// polyline tube with varying radius
struct TP { V p; float r; };
static inline float tube(V p, const TP* t, int n, float k = 0) { float d = 1e9f; for (int i = 0; i + 1 < n; i++) { float s = roundCone(p, t[i].p, t[i + 1].p, t[i].r, t[i + 1].r); d = k > 0 ? smin(d, s, k) : std::min(d, s); } return d; }
// quadratic bezier curve sampled as a tube
static inline float bez(V p, V a, V b, V c, float r0, float r1, float r2, int n = 8) { float d = 1e9f; V q0 = a; float s0 = r0; for (int i = 1; i <= n; i++) { float t = i / (float)n, u = 1 - t; V q = a * (u * u) + b * (2 * u * t) + c * (t * t); float s = r0 * u * u + r1 * 2 * u * t + r2 * t * t; d = std::min(d, roundCone(p, q0, q, s0, s)); q0 = q; s0 = s; } return d; }
// ---- noise
static inline uint32_t h3(int x, int y, int z) { uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)z * 2147483647u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; h *= 2246822519u; return h ^ (h >> 13); }
static inline float rnd(int x, int y = 0, int z = 0) { return h3(x, y, z) * (1.f / 4294967296.f); }
static inline float vn(V p) { int ix = (int)std::floor(p.x), iy = (int)std::floor(p.y), iz = (int)std::floor(p.z); float fx = p.x - ix, fy = p.y - iy, fz = p.z - iz; fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  auto g = [](uint32_t h, float x, float y, float z) { switch (h & 15) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x + z; case 5: return -x + z; case 6: return x - z; case 7: return -x - z; case 8: return y + z; case 9: return -y + z; case 10: return y - z; case 11: return -y - z; case 12: return x + y; case 13: return -y + z; case 14: return -x + y; default: return -y - z; } };
  float X = p.x - ix, Y = p.y - iy, Z = p.z - iz; float a = g(h3(ix, iy, iz), X, Y, Z), b = g(h3(ix + 1, iy, iz), X - 1, Y, Z), c = g(h3(ix, iy + 1, iz), X, Y - 1, Z), d = g(h3(ix + 1, iy + 1, iz), X - 1, Y - 1, Z), e = g(h3(ix, iy, iz + 1), X, Y, Z - 1), f = g(h3(ix + 1, iy, iz + 1), X - 1, Y, Z - 1), h = g(h3(ix, iy + 1, iz + 1), X, Y - 1, Z - 1), i = g(h3(ix + 1, iy + 1, iz + 1), X - 1, Y - 1, Z - 1);
  return mixf(mixf(mixf(a, b, fx), mixf(c, d, fx), fy), mixf(mixf(e, f, fx), mixf(h, i, fx), fy), fz); }
static inline float fbm(V p, int o = 4) { float s = 0, a = 0.5f; for (int i = 0; i < o; i++) { s += a * vn(p); p = p * 2.03f + V(17.1f, 3.7f, 9.2f); a *= 0.5f; } return s; }
static inline float ridged(V p, int o = 4) { float s = 0, a = 0.5f; for (int i = 0; i < o; i++) { s += a * (1 - 2 * std::fabs(vn(p))); p = p * 2.03f + V(7.1f, 13.7f, 1.2f); a *= 0.5f; } return s; }
// cellular: distance to the nearest border between cells
static inline float voroBorder(V p, float* id = nullptr) { int ix = (int)std::floor(p.x), iy = (int)std::floor(p.y), iz = (int)std::floor(p.z); float f1 = 1e9f, f2 = 1e9f; V r1; int best = 0; V rs[27]; int n = 0; for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { uint32_t h = h3(ix + i, iy + j, iz + k); V o(ix + i + 0.15f + 0.7f * ((h & 1023) / 1023.f), iy + j + 0.15f + 0.7f * (((h >> 10) & 1023) / 1023.f), iz + k + 0.15f + 0.7f * (((h >> 20) & 1023) / 1023.f)); V r = o - p; float d = dot(r, r); rs[n++] = r; if (d < f1) { f1 = d; r1 = r; best = (int)(h >> 8); } } for (int q = 0; q < 27; q++) { V df = rs[q] - r1; float l = dot(df, df); if (l > 1e-6f) f2 = std::min(f2, dot((rs[q] + r1) * 0.5f, df / std::sqrt(l))); } if (id) *id = (best & 65535) / 65535.f; return f2; }

// A figure: signed distance in metres, y up, faces +Z, sand level given by `sand`
struct Figure { std::string name; std::function<float(V)> d; V lo, hi; float cell; int target; float sand; float vein; };

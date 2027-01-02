// Clothing patterns, armour plates, wraps, attribute fields and skin weights.
#pragma once
#include "body.h"
#include "cloth.h"

enum Mat { M_SUIT, M_OBSIDIAN, M_CERAMIC, M_MANTLE, M_TROUSER, M_LINEN, M_HAND, M_MASK, M_BOOT, M_GOLD, M_LINING, M_SASH };

struct Attr { uint8_t bi[4] = {0, 0, 0, 0}; float bw[4] = {1, 0, 0, 0}; float ao = 1, curv = 0, flow = 0; float s0 = 0.3f, s1 = 0.3f, s2 = 0.3f, e = 0.3f; float u = 0, v = 0; };
struct Part { std::string name; Mesh m; int mat = 0; std::vector<Attr> a; };

inline float sdRBox2(float x, float y, float hx, float hy, float r) { float qx = std::fabs(x) - hx + r, qy = std::fabs(y) - hy + r; return std::sqrt(sq(std::max(qx, 0.0f)) + sq(std::max(qy, 0.0f))) + std::min(std::max(qx, qy), 0.0f) - r; }
inline float sdVesica2(float x, float y, float a, float b) { float R = (a * a + b * b) / (2 * b), d = R - b; return std::sqrt(sq(std::fabs(x) + d) + y * y) - R; }
/** armour plate hugging `base`: region<0 inside the outline, crowned towards the middle */
inline float plate(float base, float region, float lift, float t, float bev) { float crown = t * (0.50f + 0.50f * sstep(0.0f, 0.020f, -region)); return smax(smax(base - lift - crown, region, bev), lift - base, 0.0008f); }

/* ------------------------------------------------ plates (q mirrored, x>=0) */
inline float torsoArm(V3 q) { return smin(torsoSDF(q), sdEllipsoid(q, {0.0f, 1.36f, 0.018f}, {0.150f, 0.180f, 0.108f}), 0.06f); }
inline float regCuirass(V3 q) { float lo = (1.262f - 0.62f * q.x - q.y) * 0.85f; float side = 0.012f - q.z; return smax(smax(lo, q.y - 1.50f, 0.01f), side, 0.030f); }
inline float pCuirass(V3 q) { float r = regCuirass(q); float b = torsoArm(q); float ridge = 0.0035f * std::exp(-sq(q.x / 0.010f)); float arc = q.y - 1.335f + 0.30f * sq(q.x / 0.12f) * 0.12f; ridge += 0.0065f * sstep(-0.0030f, 0.0030f, arc) - 0.0030f * std::exp(-sq((arc + 0.040f + 0.25f * q.x) / 0.0035f)) * sstep(0.02f, 0.05f, q.x); return plate(b - ridge, r, 0.004f, 0.0085f, 0.0035f); }
inline float regBack(V3 q) { float lo = (1.165f + 0.62f * q.x - q.y) * 0.85f; float side = q.z + 0.034f; return smax(smax(lo, q.y - 1.52f, 0.01f), side, 0.030f); }
inline float pBack(V3 q) { float r = regBack(q); return plate(torsoSDF(q), r, 0.004f, 0.0075f, 0.003f); }
inline float regLame(V3 q, int i) { float yc = 1.196f - i * 0.040f; float y = q.y + 0.42f * q.x - 0.6f * q.x * q.x; float w = 0.098f - i * 0.006f; float ax = std::atan2(q.x, q.z + 0.02f) * 0.095f; return std::max(sdRBox2(ax, y - yc, w, 0.0245f, 0.007f), 0.0f - q.z); }
inline float pLame(V3 q, int i) { float yc = 1.196f - i * 0.040f; float y = q.y + 0.42f * q.x - 0.6f * q.x * q.x; float slope = clampf((yc + 0.024f - y) / 0.048f); return plate(torsoSDF(q), regLame(q, i), 0.0016f + 0.0052f * slope, 0.0048f, 0.0022f); }
inline V3 limb(const Frame &f, V3 q, float R) { V3 l = f.to(q); return {std::atan2(l.x, l.z) * R, l.y, l.z}; }
inline float regBand(V3 q) { V3 l = limb(F_UP, q, 0.043f); float pt = 0.030f * std::max(0.0f, 1 - std::fabs(l.x - 0.065f) / 0.05f); return std::max(std::fabs(l.y - 0.205f) - 0.027f - pt * 0.8f, -1.0f) * 0.9f; }
inline float pBand(V3 q) { return plate(upperArmSDF(q), regBand(q), 0.0022f, 0.0055f, 0.0024f); }
inline float regTasset(V3 q) { V3 c(0.092f, 0, 0.0f); float a = std::atan2(q.z - c.z, q.x - 0.030f); float arc = (a - 0.10f) * 0.135f; float y = q.y - 0.925f; return smax(sdVesica2(arc, y, 0.150f, 0.066f), y - 0.120f, 0.012f); }
inline float hipBase(V3 q) { return smin(torsoSDF(q), thighSDF(q), 0.07f); }
inline float pTasset(V3 q) { float y = clampf((1.045f - q.y) / 0.25f); return plate(hipBase(q), regTasset(q), 0.0185f + 0.005f * y, 0.0078f, 0.003f); }
inline float regThigh(V3 q) { V3 l = limb(F_TH, q, 0.082f); return smax(sdVesica2(l.x - 0.048f, l.y - 0.265f, 0.150f, 0.056f), -(l.y - 0.135f), 0.012f); }
inline float pThigh(V3 q) { return plate(thighSDF(q), regThigh(q), 0.0155f, 0.0075f, 0.003f); }
inline V3 kneeLocal(V3 q) { V3 f = norm(V3(0.10f, 0.02f, 1.0f)); V3 c = J_KN + V3(0, 0.004f, 0.045f); V3 d = q - c; V3 X = norm(cross(V3(0, 1, 0), f)), Y = cross(f, X); return {dot(d, X), dot(d, Y), dot(d, f)}; }
inline float regKnee(V3 q) { V3 l = kneeLocal(q); float r = std::sqrt(l.x * l.x + l.y * l.y); float pt = 0.020f * std::pow(std::max(0.0f, l.y / std::max(r, 1e-4f)), 6.0f); return std::max(r - 0.049f - pt, -(l.z + 0.05f)); }
inline float pKnee(V3 q) { float b = smin(smin(thighSDF(q), shinSDF(q), 0.03f), sdSphere(q, J_KN + V3(0, 0.002f, 0.004f), 0.052f), 0.02f); V3 l = kneeLocal(q); float r = std::sqrt(l.x * l.x + l.y * l.y); float ring = 0.0011f * std::cos(r / 0.0115f * 2 * PI) * sstep(0.004f, 0.010f, r) * (1 - sstep(0.036f, 0.042f, r)); return plate(b - ring, regKnee(q), 0.0125f, 0.0085f, 0.003f); }
inline float regShin(V3 q) { V3 l = limb(F_SH, q, 0.050f); float w = mix(0.052f, 0.023f, clampf((l.y - 0.06f) / 0.30f)); float top = 0.074f + 0.35f * std::fabs(l.x); return smax(smax((std::fabs(l.x) - w) * 0.95f, top - l.y, 0.008f), l.y - 0.375f + 0.8f * std::fabs(l.x), 0.010f); }
inline float pShin(V3 q) { V3 l = limb(F_SH, q, 0.050f); float ridge = 0.0065f * std::exp(-std::fabs(l.x) / 0.018f); return plate(shinSDF(q) - ridge, regShin(q), 0.0135f, 0.0070f, 0.003f); }
inline float regHandP(V3 l) { return sdRBox2(l.x + 0.002f, l.y - 0.053f, 0.0265f - 0.06f * (0.075f - l.y), 0.0285f, 0.009f); }
inline float pHandP(V3 q) { V3 l = F_HA.to(q); if (l.z < 0.0f) return 0.02f - l.z; return plate(handLocal(l), regHandP(l), 0.0022f, 0.0040f, 0.0016f); }
inline float regInstep(V3 l) { return std::max(sdVesica2(l.x + 0.002f, l.z - 0.045f, 0.062f, 0.029f), -0.052f - l.y); }
inline float pInstep(V3 q) { V3 l = F_FT.to(q); return plate(footLocal(l), regInstep(l), 0.0028f, 0.0048f, 0.002f); }

/* ------------------------------------------------ wraps and sash */
/** overlapping bandage: returns outward displacement; f = position across the strip 0..1 */
inline float wrapH(float ax, float phi, float w, float seed, float &f) { float u = ax / w + phi / (2 * PI); float k = std::floor(u); u += 0.10f * std::sin(phi * 1.0f + k * 2.3f + seed) + 0.05f * std::sin(phi * 2.0f + k * 4.1f + seed * 1.7f); k = std::floor(u); f = u - k; float lip = sstep(0.0f, 0.10f, f); return 0.0010f + 0.0030f * lip * (1.0f - 0.80f * f) + 0.0005f * std::sin(f * 18.0f + std::sin(phi * 3 + k) * 2.0f); }
inline float foreWrap(V3 q) { V3 l = F_FO.to(q); V3 h = F_HA.to(q); float d = smin(foreArmSDF(q), handLocal(h) , 0.012f); float f; float phi = std::atan2(l.x, l.z); float k = wrapH(l.y, phi, 0.0290f, 1.0f, f); float a = 0.066f - l.y + 0.006f * std::sin(phi * 2 + 1); float b = h.y - 0.026f - 0.004f * std::sin(phi * 2); return smax(smax(d - 0.0016f - k, a, 0.004f), b, 0.004f); }
inline float shinWrap(V3 q) { V3 l = F_SH.to(q); float d = smin(shinSDF(q), footSDF(q), 0.018f); float f; float phi = std::atan2(l.x, l.z); float k = wrapH(l.y, phi, 0.0330f, 4.0f, f); float a = 0.232f - l.y + 0.008f * std::sin(phi * 2 + 0.6f) + 0.010f * std::sin(phi); float b = l.y - 0.452f - 0.010f * std::cos(phi); V3 fl = F_FT.to(q); return smax(smax(smax(d - 0.0060f - k * 1.15f, a, 0.005f), b, 0.005f), fl.z - 0.050f - 0.35f * (fl.y + 0.05f) - 0.004f * std::sin(fl.x * 90), 0.004f); }
inline float sashY(V3 p) { return p.y - 0.10f * p.x * 0.55f - 0.012f * std::sin(std::atan2(p.x, p.z) * 1.0f + 0.7f); }
inline float sashSDF(V3 p) {
  V3 q(std::fabs(p.x), p.y, p.z); float base = smin(torsoSDF(q), thighSDF(q) + 0.01f, 0.05f); float y = sashY(p) - 1.058f; float phi = std::atan2(p.x, p.z); float h = 0;
  for (int i = 0; i < 4; i++) { float yc = 0.036f - i * 0.024f + 0.007f * std::sin(phi * (1 + i % 2) + i * 2.1f); float w = 0.0195f; float t = clampf(1 - std::fabs(y - yc) / w); h = std::max(h, (0.0085f + 0.0014f * ((i * 7) % 3)) * sstep(0.0f, 0.22f, t) - 0.0012f * t); }
  h += 0.0008f * std::sin((y + 0.006f * std::sin(phi * 1.0f + 1)) * 420.0f) * sstep(0.004f, 0.009f, h);
  float d = base - 0.0115f - h; d = smax(d, std::fabs(y) - 0.054f, 0.006f);
  // knot over the left back hip
  { V3 c(0.098f, 1.036f, -0.108f); V3 l = p - c; V3 n = norm(V3(0.62f, 0, -0.78f)), X = norm(cross(V3(0, 1, 0), n)); V3 k(dot(l, X), l.y, dot(l, n)); float tw = 0.0022f * std::sin(k.x * 260 + k.y * 120); float kn = sdEllipsoid(k, {0, 0, 0.004f}, {0.021f, 0.026f, 0.018f}) - tw; float lp = std::min(sdEllipsoid(rotAx(k - V3(0.036f, 0.012f, 0), {0, 0, 1}, -0.5f), V3(0), {0.034f, 0.0175f, 0.013f}), sdEllipsoid(rotAx(k - V3(-0.034f, 0.010f, 0), {0, 0, 1}, 0.55f), V3(0), {0.032f, 0.0165f, 0.013f})) - tw * 0.8f; d = smin(d, smin(kn, lp, 0.004f), 0.004f); }
  return d;
}

/* ------------------------------------------------ garments */
static const int NT = 200, NM = 60, HM = 88, HK = 90; static const float NECKC = 0.530f, HOODH = 0.400f;
struct Garment { Cloth c; std::vector<Attr> at; std::vector<int> layer; /** cloth that is gathered under the clasp: particle, where it ends */ std::vector<std::pair<int, V3>> gather; }; // attr uv/e/s0 per particle
inline float hoodForm(V3 p) { V3 q(std::fabs(p.x), p.y, p.z); float d = sdEllipsoid(q, {0, 1.800f, 0.026f}, {0.0955f, 0.1330f, 0.1130f}); d = smin(d, sdEllipsoid(q, {0, 1.868f, -0.070f}, {0.066f, 0.080f, 0.108f}), 0.06f); return smin(d, sdEllipsoid(q, {0, 1.760f, -0.075f}, {0.070f, 0.075f, 0.062f}), 0.05f); }
inline float neckBase(V3 p) { V3 q(std::fabs(p.x), p.y, p.z); return torsoSDF(q); }
inline float bodyUnder(V3 p) { V3 q(std::fabs(p.x), p.y, p.z); float d = std::min(bodySDF(p), headSDF(p)); if (q.y > 1.1f) { d = std::min(d, pCuirass(q)); d = std::min(d, pBack(q)); d = std::min(d, hoodForm(p)); } return d; }

/** smooth curve through (angle, value), closed; angle 0 = back, pi/2 = his left, pi = front */
inline float keyed(const float (*K)[2], int n, float th) { while (th < 0) th += 2 * PI; while (th >= 2 * PI) th -= 2 * PI; int i = 0; while (i < n - 1 && th >= K[i + 1][0]) i++; float a = K[i][0], b = i + 1 < n ? K[i + 1][0] : 2 * PI + K[0][0], t = clampf((th - a) / (b - a)); auto v = [&](int k) { return K[((k % n) + n) % n][1]; }; float p0 = v(i - 1), p1 = v(i), p2 = v(i + 1), p3 = v(i + 2); return 0.5f * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); }
/** THE MANTLE is one blanket: how far it reaches from the neckline. Over the right collarbone it is no more than a collar, held by the clasp; it crosses the chest and lies long over the left shoulder */
static const float MLEN[][2] = {{0.0f, 0.255f}, {0.6f, 0.335f}, {1.15f, 0.375f}, {1.7f, 0.380f}, {2.25f, 0.350f}, {2.75f, 0.285f}, {3.2f, 0.205f}, {3.6f, 0.130f}, {4.0f, 0.095f}, {4.55f, 0.078f}, {5.1f, 0.085f}, {5.6f, 0.125f}, {5.95f, 0.185f}};
/** how much of a full circle it is cut from: generous over the back, close across the chest, so that it pulls from the clasp to the shoulder instead of hanging like a bib */
static const float MFUL[][2] = {{0.0f, 0.72f}, {1.1f, 0.76f}, {1.8f, 0.70f}, {2.5f, 0.56f}, {3.2f, 0.52f}, {3.8f, 0.60f}, {4.6f, 0.72f}, {5.5f, 0.74f}};
inline float mantleLen(float th) { return keyed(MLEN, 13, th); }
inline float mantleFull(float th) { return keyed(MFUL, 8, th); }
static const float CLASP_TH = 3.80f;
/** the right collarbone, on whatever he wears there: place and normal */
inline V3 claspAt(V3 &n) { V3 p(-0.078f, 1.488f, 0.30f); for (int i = 0; i < 200; i++) { V3 q(std::fabs(p.x), p.y, p.z); float d = std::min(torsoSDF(q), pCuirass(q)); if (d < 0.006f) break; p.z -= std::max(0.0008f, d * 0.6f); } n = norm(V3(-0.30f, 0.42f, 1.0f)); return p; }
/** grid of 2D pattern coordinates per vertex for the hood panel */
inline void hoodPattern(float u, float v, float &a, float &b) { a = u * mix(NECKC * HM / NT, 0.300f, sstep(0.0f, 0.75f, v)); b = v * HOODH * (1.0f + 0.03f * u); float d = 0.076f * (1 - sstep(0.0f, 0.48f, u)) * sstep(0.40f, 1.0f, v); a += d; b -= d; a += 0.016f * sstep(0.6f, 1.0f, v) * u * u; }
inline Garment makeMantle(const SDFGrid &grid) {
  Garment G; Cloth &c = G.c; c.col = &grid; std::vector<std::vector<int>> R(NM + 1, std::vector<int>(NT)); auto put = [&](V3 p, Attr a, float m) { G.at.push_back(a); return c.add(p, m); };
  auto Lth = [](float th) { return mantleLen(th); }; auto circ = [](float s, float th) { return NECKC + 2 * PI * mantleFull(th) * s; };
  std::vector<float> hemU(NT + 1, 0); for (int i = 0; i < NT; i++) { float t0 = 2 * PI * i / NT, t1 = 2 * PI * (i + 1) / NT, L0 = Lth(t0), L1 = Lth(t1); hemU[i + 1] = hemU[i] + std::sqrt(sq(circ((L0 + L1) * 0.5f, (t0 + t1) * 0.5f) / NT) + sq(L1 - L0)); }
  for (int j = 0; j <= NM; j++) for (int i = 0; i < NT; i++) { float th = 2 * PI * i / NT, L = Lth(th); V3 dir(std::sin(th), 0, -std::cos(th)); V3 nb(dir.x * 0.087f, 0, dir.z * 0.080f - 0.022f); float y = 1.72f; while (y > 1.45f && neckBase({nb.x, y, nb.z}) > 0.014f && y > 1.556f + 0.034f * std::cos(th)) y -= 0.002f; nb.y = y; float s = L * j / NM; V3 p = nb + dir * (s * 0.985f) + V3(0, 0.030f * sstep(0, 0.1f, s) - 0.10f * s, 0); Attr a; float dl = (Lth(th + 0.04f) - Lth(th - 0.04f)) / (0.08f / (2 * PI) * circ(L, th)); a.u = hemU[i]; a.v = L - s; a.e = (L - s) / std::sqrt(1 + dl * dl); float arc = circ(s, th) / NT * (i > NT / 2 ? i - NT : i); a.s0 = clampf(arc, -0.3f, 0.3f); a.s1 = s; a.s2 = th / 20; R[j][i] = put(p, a, j == 0 ? 0.0f : 1.0f); }
  /* gathered under the clasp: the hem over the right collarbone is drawn together to a hand's breadth of folds */
  { V3 n, C = claspAt(n); V3 X = norm(cross(V3(0, 1, 0), n)), Y = cross(n, X); for (int j = 0; j <= NM; j++) for (int i = 0; i < NT; i++) { float t = (2 * PI * i / NT - CLASP_TH) / 0.42f, v = j / (float)NM; if (std::fabs(t) > 1 || v < 0.80f) continue; G.gather.push_back({R[j][i], C + X * (-t * 0.017f) + Y * (0.012f - (v - 0.80f) * 0.12f) + n * (0.0035f + 0.0045f * (0.5f + 0.5f * std::cos(t * 9.4f)))}); } }
  // hood
  std::vector<std::vector<int>> H(HK + 1, std::vector<int>(2 * HM + 1));
  for (int k = 0; k <= HK; k++) for (int i = -HM; i <= HM; i++) { int col = i + HM; if (k == 0) { H[0][col] = R[0][(i + NT) % NT]; continue; } if (k == HK && i < 0) continue; float u = std::abs(i) / (float)HM, v = k / (float)HK, sd = i < 0 ? -1.0f : 1.0f; V3 N = c.x[R[0][(i + NT) % NT]]; V3 T(0, 1.985f - 0.075f * sq(1 - u) - 0.012f * u * u, mix(-0.205f, 0.150f, u)); float bl = std::pow(std::sin(PI * std::min(v, 0.98f)), 0.8f); V3 p = mix(N, T, v) + V3(sd * 0.120f * bl * sstep(0.0f, 0.35f, u), 0, -0.060f * bl * (1 - u) + 0.045f * bl * u); if (k == HK) p.x = 0; float a, b; hoodPattern(u, v, a, b); float am, bm; hoodPattern(1, v, am, bm); Attr at; at.s1 = -0.3f; at.e = am - a + 0.0f; at.u = 3.2f + sd * (b + 0.02f); at.v = at.e; float at2, bt; hoodPattern(u, 1, at2, bt); float dt = std::max(0.0f, bt - b); at.s0 = sd * std::min(a, dt); if (std::fabs(at.s0) < 1e-6f) at.s0 = sd * 1e-5f; H[k][col] = put(p, at, 1.0f); }
  for (int i = -HM; i < 0; i++) H[HK][i + HM] = H[HK][-i + HM];
  // constraints: mantle
  float cb1 = 1.5e-5f, cb2 = 2.5e-5f; // bending compliance: heavy felted cotton
  for (int j = 0; j <= NM; j++) for (int i = 0; i < NT; i++) { float th = 2 * PI * i / NT, L = Lth(th); float s = L * j / NM, dr = L / NM, dc = circ(s, th) / NT, dc1 = circ(s + dr, th) / NT; int i1 = (i + 1) % NT; if (j > 0) c.link(R[j][i], R[j][i1], dc, 0); if (j < NM) { c.link(R[j][i], R[j + 1][i], dr, 0); float dg = std::sqrt(sq(0.5f * (dc + dc1)) + dr * dr); c.link(R[j][i], R[j + 1][i1], dg, 2e-7f); c.link(R[j][i1], R[j + 1][i], dg, 2e-7f); c.tri.push_back({R[j][i], R[j][i1], R[j + 1][i]}); c.tri.push_back({R[j][i1], R[j + 1][i1], R[j + 1][i]}); }
    float hem = j > NM - 6 ? 0.25f : 1.0f; if (j > 0) { c.link(R[j][i], R[j][(i + 2) % NT], dc * 2, cb1 * hem); c.link(R[j][i], R[j][(i + 4) % NT], dc * 4, cb2 * hem); } if (j + 2 <= NM) c.link(R[j][i], R[j + 2][i], dr * 2, cb1); if (j + 5 <= NM) c.link(R[j][i], R[j + 5][i], dr * 5, cb2); }
  // constraints: hood
  auto P2 = [&](int k, int i, float sd) { float a, b; hoodPattern(std::abs(i) / (float)HM, k / (float)HK, a, b); return V3(sd * a, b, 0); };
  // the centre back is a shaped seam: both halves own a copy of column 0, links that cross it run through the seam
  auto D2 = [&](int k0, int i0, int k1, int i1) { float s0 = i0 < 0 || (i0 == 0 && i1 < 0) ? -1.0f : 1.0f, s1 = i1 < 0 || (i1 == 0 && i0 < 0) ? -1.0f : 1.0f; if (i0 * i1 < 0) { int k = (k0 + k1) / 2; return len(P2(k0, i0, s0) - P2(k, 0, s0)) + len(P2(k, 0, s1) - P2(k1, i1, s1)); } return len(P2(k0, i0, s0) - P2(k1, i1, s1)); };
  for (int k = 0; k <= HK; k++) for (int i = -HM; i <= HM; i++) { int q = i + HM; bool rim = std::abs(i) > HM - 7; float rb = rim ? 0.12f : 1.0f; if (k == HK && i < 0) continue; if (i < HM && k > 0) c.link(H[k][q], H[k][q + 1], D2(k, i, k, i + 1), 0); if (k < HK) { c.link(H[k][q], H[k + 1][q], D2(k, i, k + 1, i), 0); if (i < HM) { c.link(H[k][q], H[k + 1][q + 1], D2(k, i, k + 1, i + 1), 2e-7f); c.link(H[k][q + 1], H[k + 1][q], D2(k, i + 1, k + 1, i), 2e-7f); } }
    if (k > 0 && i + 2 <= HM) c.link(H[k][q], H[k][q + 2], D2(k, i, k, i + 2), cb1 * rb); if (k > 0 && i + 5 <= HM) c.link(H[k][q], H[k][q + 5], D2(k, i, k, i + 5), cb2 * rb); if (k + 2 <= HK) c.link(H[k][q], H[k + 2][q], D2(k, i, k + 2, i), cb1 * rb); if (k + 5 <= HK) c.link(H[k][q], H[k + 5][q], D2(k, i, k + 5, i), cb2 * rb); }
  for (int k = 0; k < HK; k++) for (int i = -HM; i < HM; i++) { int q = i + HM; c.tri.push_back({H[k][q], H[k + 1][q], H[k][q + 1]}); c.tri.push_back({H[k][q + 1], H[k + 1][q], H[k + 1][q + 1]}); }
  for (auto &t : c.tri) if (t[0] == t[1] || t[1] == t[2] || t[0] == t[2]) t = {-1, -1, -1}; c.tri.erase(std::remove_if(c.tri.begin(), c.tri.end(), [](const std::array<int, 3> &t) { return t[0] < 0; }), c.tri.end());
  c.shuffle(); c.thick = 0.0050f; c.fric = 0.55f; c.selfR = 0.0062f; c.damp = 2.0f; return G;
}

static const int LT = 96, LR = 150;
inline V3 legAxis(float y) { if (y >= J_HIP.y) return {mix(0.092f, 0.075f, clampf((y - J_HIP.y) / 0.12f)), y, 0.002f}; if (y > J_KN.y) return J_HIP + D_TH * ((y - J_HIP.y) / D_TH.y); return J_KN + D_SH * ((y - J_KN.y) / D_SH.y); }
inline Garment makeLeg(const SDFGrid &grid, uint32_t seed) {
  Garment G; Cloth &c = G.c; c.col = &grid; float y0 = 1.082f, y1 = J_KN.y + D_SH.y * 0.262f; std::vector<std::vector<int>> R(LR + 1, std::vector<int>(LT)); std::vector<std::vector<float>> arc(LR + 1, std::vector<float>(LT, 0));
  auto S = [&](V3 p) { V3 q(std::fabs(p.x), p.y, p.z); float d = 1e9f; if (q.y > 0.80f) d = torsoSDF(q); float t = smin(thighSDF(q), shinSDF(q), 0.03f); return d > 1e8f ? t : smin(d, t, 0.045f); };
  float vlen = 0; for (int j = 0; j <= LR; j++) { float y = mix(y0, y1, j / (float)LR); V3 ctr = legAxis(y); float ease = mix(0.0075f, 0.024f, sstep(1.06f, 0.86f, y)); ease = mix(ease, 0.030f, sstep(0.80f, 0.56f, y)); ease = mix(ease, 0.0045f, sstep(y1 + 0.10f, y1, y)); if (j) vlen += (y0 - y1) / LR / std::fabs(y > J_KN.y ? D_TH.y : D_SH.y);
    for (int i = 0; i < LT; i++) { float a = 2 * PI * i / LT; V3 d(std::sin(a), 0, std::cos(a)); float t = 0.005f; for (int k = 0; k < 60; k++) { V3 p = ctr + d * t; float f = S(p) - ease; if (f > -0.0003f) break; t += std::max(0.0006f, -f * 0.8f); if (ctr.x + d.x * t < 0.0015f) { t = (ctr.x - 0.0015f) / -d.x; break; } } V3 p = ctr + d * t; float w = hash3i(i / 3, j / 4, seed) - 0.5f; p += d * (w * 0.004f); p.x = std::max(p.x, 0.0015f); Attr at; at.v = vlen; at.e = 0.3f; R[j][i] = c.add(p, (j == 0 || j >= LR - 2) ? 0.0f : 1.0f); G.at.push_back(at); } }
  for (int j = 0; j <= LR; j++) { float acc = 0; for (int i = 0; i < LT; i++) { int id = R[j][i]; G.at[id].u = acc; acc += len(c.x[R[j][(i + 1) % LT]] - c.x[id]); } float ref = G.at[R[j][LT / 4]].u; for (int i = 0; i < LT; i++) { float s = G.at[R[j][i]].u - ref; G.at[R[j][i]].s0 = s; } }
  for (int j = 0; j <= LR; j++) { float y = mix(y0, y1, j / (float)LR); float sv = mix(1.035f, 1.125f, sstep(0.86f, 0.62f, y)), su = 1.045f; auto L = [&](int a, int b, float k) { return len(c.x[a] - c.x[b]) * k; };
    for (int i = 0; i < LT; i++) { int i1 = (i + 1) % LT; c.link(R[j][i], R[j][i1], L(R[j][i], R[j][i1], su), 0); if (j < LR) { c.link(R[j][i], R[j + 1][i], L(R[j][i], R[j + 1][i], sv), 0); float k = 0.5f * (su + sv); c.link(R[j][i], R[j + 1][i1], L(R[j][i], R[j + 1][i1], k), 4e-7f); c.link(R[j][i1], R[j + 1][i], L(R[j][i1], R[j + 1][i], k), 4e-7f); c.tri.push_back({R[j][i], R[j + 1][i], R[j][i1]}); c.tri.push_back({R[j][i1], R[j + 1][i], R[j + 1][i1]}); }
      c.link(R[j][i], R[j][(i + 3) % LT], L(R[j][i], R[j][(i + 3) % LT], su), 2.5e-5f); if (j + 2 <= LR) c.link(R[j][i], R[j + 2][i], L(R[j][i], R[j + 2][i], sv), 1.2e-5f); if (j + 5 <= LR) c.link(R[j][i], R[j + 5][i], L(R[j][i], R[j + 5][i], sv), 3e-5f); } }
  c.shuffle(seed); c.thick = 0.0045f; c.fric = 0.7f; c.selfR = 0.0055f; c.damp = 3.0f;
  c.extra = [](Cloth &k, float, float) { for (size_t i = 0; i < k.p.size(); i++) if (k.im[i] > 0) { V3 &p = k.p[i]; if (p.x < 0.0015f) p.x = 0.0015f; auto tuck = [&](float r, float lim) { if (r > 0.05f) return; lim += 1.3f * std::max(0.0f, r + 0.006f); float d = k.col->at(p); if (d > lim) p -= k.col->grad(p) * std::min(0.0016f, (d - lim) * 0.18f); }; if (p.y < 0.95f) tuck(regThigh(p), 0.0125f); if (p.y < 0.68f && p.z > 0.09f) tuck(regKnee(p), 0.0095f); if (p.y < 0.52f) tuck(regShin(p), 0.0105f); if (p.y > 0.78f) tuck(regTasset(p), 0.0150f); } };
  return G;
}

/* ------------------------------------------------ skin weights */
struct WSet { float w[NBONES]; WSet() { memset(w, 0, sizeof w); } void add(int b, float x) { if (x > 0) w[b] += x; } };
inline WSet weightsAt(V3 p, bool soft = false) {
  WSet W; int S = p.x < 0 ? CLAV_R - CLAV_L : 0, SL = p.x < 0 ? THIGH_R - THIGH_L : 0; V3 q(std::fabs(p.x), p.y, p.z);
  float dT = torsoSDF(q), dA = q.y > 0.80f ? std::min(upperArmSDF(q), std::min(foreArmSDF(q), len(q - F_HA.at({0, 0.08f, 0})) - 0.09f)) : 1.0f; float arm = sstep(-0.045f, 0.055f, dT - dA); if (q.y < 1.2f && q.x < 0.24f) arm = 0; if (q.y > 1.60f) arm = 0;
  float dL = q.y < 1.15f ? std::min(thighSDF(q), shinSDF(q)) : 1.0f; float leg = q.y < 0.84f ? 1.0f : sstep(-0.050f, 0.060f, dT - dL) * sstep(1.09f, 0.97f, q.y); if (q.y < 0.90f && q.y >= 0.84f) leg = std::max(leg, sstep(0.90f, 0.84f, q.y)); if (arm > 0.5f) leg = 0; leg *= sstep(-0.004f, 0.045f, q.x) * 0.85f + 0.15f * sstep(0.95f, 0.86f, q.y);
  if (leg > 0) { V3 l = F_TH.to(q); float t = l.y / 0.455f; float sh = sstep(-0.046f, 0.046f, dot(q - J_KN, norm(D_TH + D_SH))); float ft = sstep(-0.040f, 0.018f, dot(q - J_AN, D_SH)); float tw = sstep(0.18f, 0.80f, t); V3 fl = F_FT.to(q); float toe = sstep(0.104f, 0.134f, fl.z); W.add(THIGH_L + SL, leg * (1 - sh) * (1 - tw)); W.add(THTW_L + SL, leg * (1 - sh) * tw); W.add(SHIN_L + SL, leg * sh * (1 - ft)); W.add(FOOT_L + SL, leg * sh * ft * (1 - toe)); W.add(TOE_L + SL, leg * sh * ft * toe); }
  if (arm > 0) { V3 l = F_UP.to(q); float t = l.y / 0.298f; float fo = sstep(-0.040f, 0.040f, dot(q - J_EL, norm(D_UP + D_FO))); float tw = sstep(0.15f, 0.80f, t); V3 k = F_FO.to(q); float ft = sstep(0.25f, 0.88f, k.y / 0.262f); float ha = sstep(-0.024f, 0.020f, dot(q - J_WR, norm(D_FO + D_HA))); W.add(ARM_L + S, arm * (1 - fo) * (1 - tw)); W.add(ARMTW_L + S, arm * (1 - fo) * tw); W.add(FORE_L + S, arm * fo * (1 - ha) * (1 - ft)); W.add(FORETW_L + S, arm * fo * (1 - ha) * ft); float hw = arm * fo * ha;
    if (hw > 0) { V3 h = F_HA.to(q); float palm = sdBox({h.x, h.y - 0.045f, h.z}, {0.032f, 0.045f, 0.010f}); int bf = -1; float bd = palm + 0.002f; for (int i = 0; i < 4; i++) { float d = std::min(sdCapsule(h, FJ[i][0], FJ[i][1], 0.0085f), std::min(sdCapsule(h, FJ[i][1], FJ[i][2], 0.0078f), sdCapsule(h, FJ[i][2], FJ[i][3], 0.007f))); if (d < bd) { bd = d; bf = i; } } float dt = std::min(sdCapsule(h, TJ[0], TJ[1], 0.012f), std::min(sdCapsule(h, TJ[1], TJ[2], 0.010f), sdCapsule(h, TJ[2], TJ[3], 0.009f))); if (dt < bd) bf = 4;
      if (bf < 0) W.add(HAND_L + S, hw); else if (bf < 4) { const auto &j = FJ[bf]; float a = sstep(-0.009f, 0.008f, dot(h - j[0], norm(V3(0, 1, 0) + norm(j[1] - j[0])))); float b = sstep(-0.006f, 0.006f, dot(h - j[1], norm(norm(j[1] - j[0]) + norm(j[2] - j[1])))); W.add(HAND_L + S, hw * (1 - a)); W.add(IX1_L + bf * 2 + S, hw * a * (1 - b)); W.add(IX2_L + bf * 2 + S, hw * a * b); }
      else { float a = sstep(-0.012f, 0.014f, dot(h - TJ[0], norm(TJ[1] - TJ[0]))); float b = sstep(-0.007f, 0.007f, dot(h - TJ[1], norm(norm(TJ[1] - TJ[0]) + norm(TJ[2] - TJ[1])))); W.add(HAND_L + S, hw * (1 - a)); W.add(TH1_L + S, hw * a * (1 - b)); W.add(TH2_L + S, hw * a * b); } } }
  float r = std::max(0.0f, 1 - leg - arm); if (r > 0) { float y = p.y, k = soft ? 1.6f : 1.0f; float a = sstep(1.085f - 0.060f, 1.085f + 0.060f, y), b = sstep(1.225f - 0.065f, 1.225f + 0.065f, y), c = sstep(1.375f - 0.070f, 1.375f + 0.070f, y), n = sstep(1.580f - 0.035f * k, 1.580f + 0.035f * k, y), h = sstep(1.672f - 0.034f * k, 1.672f + 0.034f * k, y); W.add(PELVIS, r * (1 - a)); W.add(SPINE1, r * a * (1 - b)); W.add(SPINE2, r * b * (1 - c)); float ch = r * c * (1 - n); float cl = sstep(0.050f, 0.165f, q.x) * sstep(1.36f, 1.49f, y) * 0.75f; W.add(CHEST, ch * (1 - cl)); W.add(CLAV_L + S, ch * cl); W.add(NECK, r * n * (1 - h)); W.add(HEAD, r * n * h); }
  return W;
}
inline void pack(const WSet &W, Attr &a) { int id[4] = {0, 0, 0, 0}; float w[4] = {0, 0, 0, 0}; for (int b = 0; b < NBONES; b++) { float x = W.w[b]; if (x <= w[3]) continue; int k = 3; while (k > 0 && x > w[k - 1]) { w[k] = w[k - 1]; id[k] = id[k - 1]; k--; } w[k] = x; id[k] = b; } float s = w[0] + w[1] + w[2] + w[3]; for (int k = 0; k < 4; k++) { a.bi[k] = (uint8_t)id[k]; a.bw[k] = s > 0 ? w[k] / s : (k == 0); } }
inline float flowAt(V3 p) { V3 q(std::fabs(p.x), p.y, p.z); if (q.y > 1.60f) return q.y - 1.42f; float dA = std::min(sdCapsule(q, J_SH, J_EL, 0.045f), sdCapsule(q, J_EL, F_HA.at({0, 0.18f, 0}), 0.035f)), dT = sdCapsule(q, {0, 1.0f, 0}, {0, 1.5f, 0}, 0.13f); if (q.y > 0.98f && dA < dT) { float a = clampf(dot(q - J_SH, D_UP), -0.05f, 0.298f), b = std::max(0.0f, dot(q - J_EL, D_FO)); return 0.19f + (a >= 0.297f || b > 0.02f ? 0.298f + b : a); } if (q.y < 0.98f) { float a = clampf(dot(q - J_HIP, D_TH), 0.0f, 0.455f), b = std::max(0.0f, dot(q - J_KN, D_SH)); return 0.46f + (b > 0 ? 0.455f + b : a); } return std::fabs(q.y - 1.42f); }
/** two families of kintsugi cracks: line 1 everywhere, line 2 only on one side of line 1 */
inline void cracks(V3 p, V3 c, float seed, float scale, float &s1, float &s2) { float a = hash3i((int)(seed * 13), 3, 5) * 2 * PI; V3 w(vnoise(p * (22 / scale) + V3(seed)), vnoise(p * (22 / scale) + V3(seed + 7.7f)), vnoise(p * (22 / scale) + V3(seed + 3.1f))); V3 z(vnoise(p * (75 / scale) + V3(seed)), vnoise(p * (75 / scale) + V3(seed + 5.7f)), vnoise(p * (75 / scale) + V3(seed + 1.1f))); V3 q = p - c + w * (0.022f * scale) + z * (0.0052f * scale); V3 n1 = norm(V3(std::cos(a), std::sin(a), 0.35f)), n2 = norm(V3(-std::sin(a) + 0.5f * std::cos(a), std::cos(a), -0.3f)); s1 = dot(q, n1); s2 = dot(q, n2) - 0.012f * scale; }

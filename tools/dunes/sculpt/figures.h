// The giants of THE DUST. Metres, y up, facing +Z, y = 0 at their own foundation.
#pragma once
#include "sdf.h"
#include "head.h"
#include "masonry.h"
// ---- shared parts ---------------------------------------------------------
// right hand: wrist at 0, fingers +Y, palm +Z, thumb +X, length 1
static float hand(V p, const float curl[5], float spread, int missing = -1) {
  float far = len(p - V(0, 0.5f, 0.05f)) - 0.75f; if (far > 0.35f) return far;
  float d = box(p - V(0, 0.27, 0), V(0.205, 0.255, 0.078), 0.07); d = smin(d, box(p - V(0, 0.06, 0), V(0.125, 0.12, 0.085), 0.07), 0.12f);
  d = smax(d, -ellipsoid(p - V(-0.01, 0.30, 0.150), V(0.15, 0.20, 0.095)), 0.06f);                                       // hollow of the palm
  const float bx[4] = {0.158f, 0.054f, -0.053f, -0.157f}, L[4] = {0.43f, 0.49f, 0.45f, 0.35f}, R[4] = {0.052f, 0.055f, 0.052f, 0.045f}; float knuck = 1e9f;
  for (int i = 0; i < 4; i++) { float s = (i - 1.35f) * -spread; V a(bx[i], 0.48f - 0.02f * i * (i - 1.2f), 0); float ang = curl[i] * 0.7f; float l = L[i]; float dd = 1e9f; float seg[3] = {0.46f, 0.31f, 0.25f}; V q = a; float r = R[i];
    for (int k = 0; k < 3; k++) { V dir = norm(V(std::sin(s), std::cos(s) * std::cos(ang), std::sin(ang))); V b = q + dir * (l * seg[k]); float r2 = r * (k == 2 ? 0.84f : 0.94f); if (missing == i && k > 0) { b = q + dir * (l * seg[k] * 0.35f); r2 = r * 0.9f; dd = std::min(dd, roundCone(p, q, b, r, r2) + 0.05f * vn(p * 14.f)); break; } dd = smin(dd, roundCone(p, q, b, r, r2), 0.012f); if (k == 2) { V bk = norm(V(0, std::sin(ang), -std::cos(ang))); dd = smin(dd, ellipsoid(p - (b + bk * r2 * 0.72f - dir * r2 * 0.1f), V(r2 * 0.62f, r2 * 0.85f, r2 * 0.40f)), 0.006f); } q = b; r = r2; ang += curl[i] * (k == 0 ? 1.0f : 0.7f); }
    knuck = std::min(knuck, dd); }
  d = smin(d, knuck, 0.035f);
  { float c = curl[4]; V a(0.150, 0.100, 0.02), b(0.255, 0.265, 0.05 + 0.08f * c), e(0.285, 0.395, 0.07 + 0.20f * c), f(0.275, 0.500, 0.08 + 0.34f * c); float t = smin(roundCone(p, a, b, 0.078f, 0.062f), smin(roundCone(p, b, e, 0.060f, 0.054f), roundCone(p, e, f, 0.054f, 0.044f), 0.02f), 0.03f); d = smin(d, t, 0.06f); }
  return d;
}
struct Frame { V o, x, y, z; V to(V p) const { V q = p - o; return V(dot(q, x), dot(q, y), dot(q, z)); } };
static Frame frame(V o, V fingers, V palm) { V y = norm(fingers), x = norm(cross(y, palm)), z = cross(x, y); return {o, x, y, z}; }
static float handAt(V p, const Frame& f, float s, bool mirror, const float* c, float sp, int miss = -1) { V q = f.to(p) / s; if (mirror) q.x = -q.x; return hand(q, c, sp, miss) * s; }
// eroded sandstone: hard and soft beds, pits, wind-worn relief
static float weather(V p, float d, float amp, V bed = V(0.04f, 1, 0.07f)) {
  if (d > 6 || d < -6 || amp <= 0) return d; float y = dot(p, bed) + 3.4f * vn(p * 0.017f) + 0.5f * vn(p * 0.09f); float b = vn(V(3.3f, y * 0.21f, 8.1f)) + 0.30f * vn(V(9.1f, y * 0.61f, 2.7f)); float soft = sstep(-0.05f, 0.62f, b); float where = 0.18f + 0.82f * sstep(-0.05f, 0.40f, vn(p * 0.026f + V(7, 1, 3)));
  float e = 0.72f * soft * where + 0.75f * std::max(0.f, fbm(p * 0.085f, 3) + 0.05f) + 0.40f * std::max(0.f, vn(p * 0.36f)) * (0.35f + soft * where); return d + amp * e;
}
static float bite(V p, float d, V c, float r, int seed) { V q = p - c; float f = len(q) - r; if (f > r * 0.7f) return d; float n = voroBorder(p * (1.6f / r) + V((float)seed, seed * 0.37f, 1.1f)); f += r * 0.34f * (0.5f - n) + r * 0.16f * vn(p * (2.4f / r)); return smax(d, -f, r * 0.02f); }
static float crack(V p, float d, V n, float o, float w, float j = 3.f) { if (d > 3 || d < -9) return d; float s = std::fabs(dot(p, n) - o + j * fbm(p * 0.07f, 3) + 0.5f * vn(p * 0.5f)); float ww = w * (0.35f + 0.9f * std::max(0.f, 0.4f + vn(p * 0.045f))); return smax(d, -(s - ww + std::max(0.f, -d - 1.5f) * 0.15f), 0.25f); }
// Aksumite facade cut into a wall: x along, y up, d wall distance (positive outside)
static float facade(float x, float y, float d, float w, float h) {
  if (d > 3 || d < -5 || std::fabs(x) > w || y < 0 || y > h) return d; float bay = 15.f; float bx = x - bay * std::floor(x / bay + 0.5f); int id = (int)std::floor(x / bay + 0.5f); float in = std::fabs(bx) - 5.4f; float rec = std::max(in, std::max(3.f - y, y - (h - 5.f))); d = smax(d, -std::max(rec, -1.5f - d), 0.25f);
  float fl = 13.f; float fy = y - fl * std::floor(y / fl) - fl * 0.5f; if (y > 3 && y < h - 6) { float win = box(V(bx, fy + 0.4f, 0), V(2.5, 3.6, 9), 0.1f); float bars = std::min(std::fabs(bx) - 0.42f, std::fabs(fy + 0.4f) - 0.42f); float dd = std::max(win, -(d + 3.4f)); if (id != 0 || y > fl) dd = std::max(dd, -bars); d = smax(d, -dd, 0.1f); }
  { float my = std::fabs(fy + fl * 0.5f - (fy > 0 ? fl : 0)); float mx = x - 3.75f * std::floor(x / 3.75f + 0.5f); if (y > 6 && y < h - 3) { float mk = box(V(mx, my, d + 0.3f), V(0.85, 0.85, 1.6), 0.25f); d = std::min(d, mk); } }                    // beam ends, the monkey heads of Aksum
  return d;
}
// ---- the queen who listens: 260 m to the top of the rose --------------------
static const V QNECK(0, 169, -14); static const float QHEAD = 26.f;
static float roseDisc(V p) { // tracery at origin, facing z
  float r = hyp(p.x, p.y), a = std::atan2(p.x, p.y); float d2 = std::fabs(r - 52.5f) - 5.2f; float k = TAU / 12; float b = a - k * std::floor(a / k + 0.5f); float px = std::sin(b) * r, py = std::cos(b) * r;
  float pet = std::fabs(hyp(px, py - 38.5f) - 9.2f) - 1.15f; pet = std::max(pet, 27.f - r); d2 = std::min(d2, pet); d2 = std::min(d2, std::fabs(r - 27.5f) - 2.0f);
  float b2 = a - k * (std::floor(a / k) + 0.5f); float qx = std::sin(b2) * r, qy = std::cos(b2) * r; d2 = std::min(d2, std::max(std::fabs(qx) - 1.0f, std::max(12.f - qy, qy - 27.f))); d2 = std::min(d2, std::fabs(r - 13.f) - 1.7f); d2 = std::min(d2, hyp(qx, qy - 47.4f) - 2.2f);
  float d = extrude(d2, p.z, 3.6f, 0.5f); float g = std::min(std::fabs(r - 52.5f) - 0.7f, std::fabs(r - 55.8f) - 0.3f); d = smax(d, -std::max(g, 2.8f - std::fabs(p.z)), 0.2f);
  float kk = TAU / 48, c = a - kk * std::floor(a / kk + 0.5f); d = std::min(d, len(V(std::sin(c) * r, std::cos(c) * r - 49.8f, std::fabs(p.z) - 3.4f)) - 1.0f); return d;
}
static float queenBody(V p) {
  V q(std::fabs(p.x), p.y, p.z); float d = 1e9f;
  // throne
  { float t = box(p - V(0, 37, -22), V(50, 38, 41), 1.2f); t = -facade(p.z + 22, p.y, -(-(t)), 36, 72); t = -t; float side = q.x - 50; if (std::fabs(side) < 6 && std::fabs(p.z + 22) < 38) t = std::max(t, facade(p.z + 22, p.y, side, 37, 72)); t = std::min(t, box(p - V(0, 75.5, -22), V(52.5, 2.6, 43), 0.8f)); d = std::min(d, t); d = std::min(d, box(p - V(0, 90, -56), V(43, 90, 9), 2.f)); d = std::min(d, box(p - V(0, 4, 16), V(63, 6.5, 84), 1.f)); }
  // legs under a pleated cloth
  float leg = roundCone(q, V(21, 76, 42), V(21, 16, 48), 16.5f, 13.f); leg = smin(leg, roundCone(q, V(22, 80, -16), V(21, 78, 44), 18.5f, 16.8f), 9.f); { float cl = box(p - V(0, 44, 36), V(33, 32, 13), 6.f); float pl = std::sin(p.x * 1.15f) * 0.9f * sstep(38, 30, q.x); leg = smin(leg, cl + pl, 7.f); } { float an = std::atan2(q.x - 21.f, p.z - 45.f); float k = sstep(80, 66, p.y) * sstep(12, 20, p.y); float f = an * 11.f + 0.35f * std::sin(p.y * 0.07f + q.x * 0.2f); f = f / TAU - std::floor(f / TAU); float pl = sstep(0, 0.62f, f) * sstep(1, 0.70f, f); leg -= k * (1.05f * pl - 0.45f); float hem = std::fabs(p.y - 17.4f) - 3.1f; if (hem < 0.6f) { float an2 = an * 27.f; leg -= 0.95f * sstep(0.35f, -0.1f, hem) + 0.35f * sstep(0.2f, -0.2f, std::fabs(p.y - 17.4f) - 1.5f) * std::max(0.f, std::cos(an2)); } }
  leg = smax(leg, 13.6f - p.y, 0.7f); d = smin(d, leg, 2.4f);
  { float f = box(q - V(21, 14.2, 60), V(10.4, 6.6, 17), 5.f); f = smin(f, ellipsoid(q - V(20.6, 13.0, 72), V(10.6, 4.6, 9)), 3.f); for (int i = 0; i < 5; i++) { float big = i == 0 ? 1.30f : 1.f - 0.05f * i; V a(12.6f + 4.05f * i, 13.4f - 0.2f * i, 74.f - 0.5f * i), b(12.4f + 4.10f * i, 12.6f, 90.f - 0.85f * i * i); float t = roundCone(q, a, b, 2.25f * big, 2.0f * big); t = smin(t, sphere(q - (a + (b - a) * 0.62f + V(0, 0.4f, 0)), 2.25f * big), 0.8f); t = smax(t, -ellipsoid(q - (b + V(0, 1.75f * big, 0.6f)), V(1.35f * big, 0.55f, 1.6f * big)), 0.15f); f = smin(f, t, 0.7f); } f = smin(f, roundCone(q, V(21, 12, 50), V(21, 34, 49), 9.f, 11.f), 6.f); d = smin(d, f, 1.0f); }
  // torso
  float t = ellipsoid(p - V(0, 90, -20), V(38, 24, 25)); t = smin(t, ellipsoid(p - V(0, 112, -20), V(27.5, 32, 19)), 12.f); t = smin(t, ellipsoid(p - V(0, 139, -18), V(38, 28, 23)), 14.f); t = smin(t, capsule(p, V(-37, 151, -19), V(37, 151, -19), 13.2f), 12.f); t = smin(t, ellipsoid(q - V(16.5, 133, 0.5), V(11.5, 11.5, 11.5)), 9.f);
  { V n(0, 160, -15); float r = len(V(p.x, (p.y - n.y) * 1.0f, (p.z - n.z) * 0.9f)); if (r < 45 && p.y < 164) { float s = r / 5.4f, f = s - std::floor(s); float k = sstep(43.5f, 42.0f, r) * sstep(13.f, 15.f, r); float az = std::atan2(p.x, n.y - p.y) * 9.f; float bead = (((int)std::floor(s)) & 1) ? 0.45f * std::cos(az * TAU * 0.8f) : 0.f; t -= k * (0.9f + 0.55f * sstep(0.f, 0.12f, f) * sstep(1.f, 0.88f, f) + bead * 0.5f); } }
  d = smin(d, t, 4.f);
  { float n = roundCone(p, V(0, 150, -16), V(0, 171, -13), 15.f, 12.5f); for (int i = 0; i < 5; i++) n = smin(n, torusY(p - V(0, 156.f + 3.5f * i, -15.f + 0.35f * i), 13.2f - 0.25f * i, 1.75f), 0.4f); d = smin(d, n, 2.f); }
  // arms: one hand rests on the knee, the other lies open
  { float a = roundCone(q, V(47, 149, -19), V(53, 108, -11), 12.6f, 10.6f); V l(p.x, p.y, p.z); float f1 = roundCone(l, V(53, 106, -11), V(29, 100, 34), 10.6f, 7.2f), f2 = roundCone(l, V(-53, 106, -11), V(-25, 101.5, 26), 10.6f, 7.2f); a = smin(a, std::min(f1, f2), 4.f); for (int i = 0; i < 2; i++) { V c(48.6f + 1.0f * i, 137.f - 6.f * i, -17.f + 1.2f * i); V ax = norm(V(6, -41, 8)); V w = q - c; float h = dot(w, ax); float r = len(w - ax * h); a = smin(a, std::max(r - 13.4f, std::fabs(h) - 1.6f), 0.5f); } d = smin(d, a, 2.2f);
    static const float c1[5] = {0.22f, 0.20f, 0.22f, 0.26f, 0.15f}, c2[5] = {0.34f, 0.30f, 0.34f, 0.40f, 0.35f}; static const Frame h1 = frame(V(29, 100, 32), V(-0.18, -0.16, 1), V(0, -1, -0.16)), h2 = frame(V(-26, 101, 25), V(0.42, 0.10, 0.9), V(-0.02, 1, -0.12));
    d = smin(d, handAt(p, h1, 37.f, false, c1, 0.05f), 1.2f); d = smin(d, handAt(p, h2, 40.f, true, c2, 0.10f), 0.8f); }
  // the rose behind her head
  { float r = roseDisc(p - V(0, 201, -50)); r = bite(p, r, V(-47, 232, -50), 21, 5); r = bite(p, r, V(56, 188, -50), 9, 11); d = std::min(d, r); d = smin(d, box(p - V(0, 160, -52), V(24, 22, 6.5), 2.f), 3.f); }
  { // the door of the sun: jambs lean, the ceiling climbs towards the back
    float top = mixf(66.f, 51.5f, clampf((p.z + 66) / 118.f, 0, 1)); float w = 7.4f - 0.030f * (p.y - 10.5f); float hole = std::max(q.x - w, std::max(10.2f - p.y, p.y - top)); d = smax(d, -hole, 0.35f);
    float fr = box(V(q.x, p.y - 53.6f, p.z - 53.5f), V(9.4f, 2.1f, 3.4f), 0.3f); for (int i = 0; i < 2; i++) fr = std::min(fr, box(V(q.x - 2.9f - 3.9f * i, p.y - 53.6f, p.z - 57.2f), V(1.05f, 1.05f, 1.2f), 0.3f)); d = std::min(d, fr);
    float bk = std::max(std::max(q.x - 10.6f, std::fabs(p.y - 41.f) - 28.f), std::fabs(p.z + 65.2f) - 1.6f); bk = std::max(bk, -hole); d = std::min(d, bk); }
  d = bite(p, d, V(49, 165, -8), 13, 2); d = bite(p, d, V(31, 84, 66), 12, 8); d = bite(p, d, V(-52, 76, 22), 15, 3); d = bite(p, d, V(-44, 180, -56), 14, 9); d = bite(p, d, V(66, 5, 98), 14, 21);
   
  return weather(p, d, 0.85f);
}
static float queenHead(V p) { V c = p - V(0, 27.5, 5); HeadOpt o; float d = headSDF(c / QHEAD, o) * QHEAD; d = smin(d, roundCone(p, V(0, -3, 0), V(0, 14, 0), 11.8f, 12.5f), 3.f); d = bite(p, d, V(-19, 51, 8), 8, 4); d = crack(p, d, norm(V(0.85, -0.5, 0.1)), -41, 0.35f, 2.f); float calm = sstep(8, 20, p.z); return weather(p + V(0, 169, 0), d, 0.55f - 0.40f * calm); }
// ---- a face half drowned -----------------------------------------------------
static float drowned(V p) { static const V yh(-0.985f, 0.05f, 0.165f), z0 = norm(V(0.10, 0.80, 0.60)); static const V xh = norm(cross(yh, z0)), zh = cross(xh, yh); const float S = 52.f; V c = p - V(4, 6, 0); V h(dot(c, xh), dot(c, yh), dot(c, zh)); float d = headSDF(h / S) * S; d = smin(d, roundCone(h, V(0, -40, -8), V(0, -95, -14), 25.f, 27.f), 6.f); for (int i = 0; i < 4; i++) d = smin(d, torusY(h - V(0, -58.f - 7.f * i, -10.5f), 26.5f, 3.4f), 0.6f);
  d = bite(p, d, V(-46, 34, 12), 15, 7); d = bite(p, d, V(38, 40, 26), 9, 17); d = crack(h, d, norm(V(1, 0.45, 0.15)), 9, 0.6f, 5.f); d = crack(h, d, norm(V(-0.4, 1, 0.1)), 26, 0.45f, 4.f); float calm = sstep(20, 42, h.z) * sstep(52, 30, std::fabs(h.y + 8)); return weather(h, d, 0.95f - 0.62f * calm); }
// ---- two hands holding nothing -------------------------------------------------
static float hands(V p) { static const float cl[5] = {0.36f, 0.33f, 0.36f, 0.42f, 0.55f}, cr[5] = {0.40f, 0.36f, 0.34f, 0.40f, 0.45f}; static const Frame L = frame(V(-33, 41, 0), V(-0.16, 1, 0.10), V(0.93, 0.18, 0.32)), R = frame(V(33, 36, 4), V(0.20, 1, 0.02), V(-0.95, 0.20, 0.22)); const float S = 70.f; float d = handAt(p, L, S, true, cl, 0.17f), e = handAt(p, R, S, false, cr, 0.17f, 2);
  d = smin(d, roundCone(p, V(-31, -12, -4), V(-33, 44, 0), 15.5f, 10.2f), 5.f); e = smin(e, roundCone(p, V(31, -12, 2), V(33, 39, 4), 15.5f, 10.2f), 5.f); for (int i = 0; i < 3; i++) { V a = norm(V(-2, 56, 4)); V w = p - V(-31.5f - 0.18f * i, 16.f + 5.f * i, -2.f + 0.4f * i); float h = dot(w, a); d = smin(d, std::max(len(w - a * h) - (15.0f - 0.55f * i), std::fabs(h) - 1.7f), 0.5f); }
  d = std::min(d, e); d = bite(p, d, V(-44, 30, 10), 8, 3); d = bite(p, d, V(42, 58, 14), 7, 6); d = crack(p, d, norm(V(0.5, 0.8, 0.2)), 38, 0.4f); return weather(p, d, 0.62f); }
static float tube2(V p, V a, V b, float r0, float r1) { return roundCone(p, a, b, r0, r1); }
static float torusSeg(V p, V c, V ax, float R, float r) { V q = p - c; float h = dot(q, ax); return hyp(len(q - ax * h) - R, h) - r; } // a ring around a limb
// ---- the one who walks ----------------------------------------------------------
static float strider(V p) {
  V q(std::fabs(p.x), p.y, p.z); float d = box(p - V(0, 72, -16), V(14, 80, 7), 0.7f);
  { float side = q.x - 14.f, back = -(p.z + 23.f); auto store = [&](float u, float w, float dw) { if (dw > 3 || dw < -4) return dw; float fl = 11.6f, y = p.y - 9.f, f = y - fl * std::floor(y / fl) - fl * 0.5f; int k = (int)std::floor(y / fl); float r = dw; if (y > 0 && y < 139) { float rec = std::max(std::fabs(u) - (w - 1.6f), std::fabs(f) - 4.6f); r = smax(r, -std::max(rec, -0.9f - r), 0.12f); float ww = w > 9 ? 2.1f : 1.9f; float ux = w > 9 ? std::fabs(u) - 5.4f : u; float win = std::max(std::fabs(ux) - ww, std::fabs(f + 0.3f) - 2.9f); win = std::max(win, -std::min(std::fabs(ux) - 0.28f, std::fabs(f + 0.3f) - 0.28f) * ((k % 3) ? 1.f : -1.f) - ((k % 3) ? 0.f : 9.f)); r = smax(r, -std::max(win, -(dw + 2.4f)), 0.08f); float bx = u - 2.55f * std::floor(u / 2.55f + 0.5f); float by = std::fabs(std::fabs(f) - fl * 0.5f); if (std::fabs(u) < w - 0.6f) r = std::min(r, std::max(std::max(std::fabs(bx) - 0.62f, by - 0.62f), std::fabs(dw) - 0.75f)); } return r; };
    float s1 = store(p.z + 16.f, 7.f, side), s2 = store(p.x, 14.f, back); if (side > back - 0.01f) { if (std::fabs(p.z + 16.f) < 7.6f) d = std::max(d, s1) - 0.f, d = std::min(d, std::max(s1, std::fabs(p.z + 16.f) - 7.2f)); } else if (q.x < 14.6f) d = std::max(d, s2), d = std::min(d, std::max(s2, q.x - 14.2f)); d = std::max(d, std::max(p.y - 152.f, -9.f - p.y)); }
  auto leg = [&](V a, V k, V h, float foot) { // hip, knee, heel: thigh, patella, shin blade, calf, ankle, anklets, foot
    float l = roundCone(p, a, k, 14.5f, 10.4f); V sh = h - k; float sl = len(sh); V sd = sh / sl; V fw = norm(cross(V(1, 0, 0), sd) * -1.f); if (fw.z < 0) fw = -fw; V ank = h - sd * 3.f; l = smin(l, roundCone(p, k, ank, 9.8f, 5.6f), 3.f);
    l = smin(l, ellipsoid(p - (k + sd * (sl * 0.34f) - fw * 4.4f), V(7.4, 14.5, 7.6)), 4.f); l = smin(l, tube2(p, k + sd * 6.f + fw * 7.6f, k + sd * (sl * 0.82f) + fw * 4.4f, 2.1f, 1.5f), 2.6f);
    V kp = k + fw * 8.6f + V(0, 0.5f, 0); l = smin(l, ellipsoid(p - kp, V(5.4, 6.4, 3.6)), 1.4f); l = smin(l, torusSeg(p, k - sd * 8.2f, sd, 11.4f, 1.0f), 0.7f); l = smin(l, torusSeg(p, k + sd * 9.6f, sd, 9.6f, 0.8f), 0.7f);
    for (int i = 0; i < 4; i++) l = smin(l, torusSeg(p, ank - sd * (1.2f + 2.1f * i), sd, 6.6f + 0.32f * i, 1.15f), 0.35f);
    V f0(h.x, foot, h.z); l = smin(l, ellipsoid(p - (f0 + V(0, 5.6f, -5.5f)), V(6.4, 6.0, 7.0)), 3.f); l = smin(l, ellipsoid(p - (f0 + V(0, 5.4f, 4.5f)), V(6.6, 6.2, 12.5)), 3.2f); l = smin(l, ellipsoid(p - (f0 + V(0, 3.3f, 10.5f)), V(8.2, 3.9, 7.6)), 2.6f);
    for (int i = 0; i < 5; i++) { float u = (i - 2) * 3.15f, big = i == 0 ? 1.28f : 1.f; float s = a.x > 0 ? 1.f : -1.f; float x = -u * s; float z = 19.6f - (i > 0 ? 0.42f * (i - 1) * (i - 1) : -0.2f); V t0 = f0 + V(x * 0.90f, 3.3f, 13.f), t1 = f0 + V(x, 1.9f, z + 3.6f); float t = roundCone(p, t0, t1, 1.75f * big, 1.45f * big); t = smax(t, -(ellipsoid(p - (t1 + V(0, 1.35f * big, 0.55f)), V(1.0f * big, 0.42f, 1.15f * big))), 0.12f); l = smin(l, t, 0.45f); }
    return smax(l, foot - p.y, 0.5f); };
  float l = leg(V(12, 96, -2), V(15, 52, 15), V(16, 9, 30), 0.f), r = leg(V(-12, 96, -3), V(-14, 52, -2), V(-15, 9, -13), 0.f); d = smin(d, std::min(l, r), 2.f);
  { float t = clampf((104.f - p.y) / 44.f, 0, 1.15f), rz = mixf(13.8f, 19.8f, t), rx = mixf(19.f, 25.f, std::sqrt(t)), zc = mixf(-1.f, 5.2f, t * t), an = std::atan2(p.x * rz / rx, p.z - zc); float k = (hyp(p.x * rz / rx, p.z - zc) - rz) * 0.86f + 0.3f; k += (0.95f * std::cos(an * 9.f + 0.05f * p.y + 0.6f * std::sin(an * 2.f)) + 0.40f * std::cos(an * 21.f - 0.04f * p.y)) * sstep(0.05f, 0.5f, t); k = smax(k, p.y - 104.f, 1.f); k = smax(k, 59.f + 0.10f * p.z + 1.4f * std::cos(an * 9.f) - p.y, 0.8f); d = smin(d, k, 1.5f); d = smin(d, std::max(std::fabs(p.y - 104.f) - 3.2f, hyp(p.x, (p.z + 1) * 1.35f) - 22.5f), 0.6f); }
  const V PV(0, 98, -2); const V u = rotX(p - PV, -0.075f) + PV, w(std::fabs(u.x), u.y, u.z);
  float t = ellipsoid(u - V(0, 112, -2), V(19.5, 18, 12.5)); t = smin(t, ellipsoid(u - V(0, 134, -2), V(26, 22, 15.5)), 9.f); t = smin(t, capsule(u, V(-25, 146, -3), V(25, 146, -3), 9.5f), 8.f); t = smin(t, ellipsoid(w - V(11, 137, 8), V(12, 8.5, 6)), 6.f); d = smin(d, t, 2.f);
  { float a = roundCone(u, V(32, 146, -3), V(37, 112, -1), 9.2f, 7.4f); float b = roundCone(u, V(-32, 146, -3), V(-37, 100, -2), 9.2f, 7.2f); d = smin(d, a, 2.f); d = smin(d, b, 2.f); d = bite(u, d, V(39, 104, -1), 15, 4); d = bite(u, d, V(-38, 92, -2), 13, 12); }
  d = smin(d, roundCone(u, V(0, 146, -3), V(0, 168, -1), 10.5f, 8.2f), 3.f); for (int i = 0; i < 4; i++) d = smin(d, torusY(u - V(0, 154.f + 2.7f * i, -2.2f), 9.1f, 1.3f), 0.3f);
  { V c = u - V(0, 181, 2.0); HeadOpt o; d = smin(d, headSDF(rotY(rotZ(rotX(c, 0.17f), -0.05f), 0.62f) / 16.2f, o) * 16.2f, 1.f); /* he looks back, down at those who cross his shadow */ }
  d = bite(p, d, V(13, 151, -20), 13, 23); d = bite(p, d, V(-30, 152, -10), 9, 31); d = bite(p, d, V(18, 74, 30), 9, 5); d = crack(p, d, norm(V(0.75, 0.6, 0.1)), 88, 0.4f); d = crack(p, d, norm(V(-0.5, 0.85, 0.1)), 72, 0.35f); return weather(p, d, 0.70f);
}
// ---- mother and child -------------------------------------------------------------
static float mother(V p) {
  float y = p.y; float a = std::atan2(p.x, p.z); float rx = 23.f - 6.5f * sstep(0, 92, y) + 3.f * std::exp(-sq((y - 86) / 14)) - 3.2f * std::exp(-sq((y - 106) / 9)); float pl = sstep(104, 60, y); float sw = a * 15.f + 0.035f * y * std::sin(a * 2 + 1); rx += pl * (1.15f * std::cos(sw) + 0.5f * std::cos(sw * 2 + 1)) + 5.f * sstep(14, 0, y);
  float d = std::max((hyp(p.x, p.z * 1.18f) - rx) * 0.80f, std::max(y - 118.f, -y - 6)); d = smin(d, ellipsoid(p - V(0, 118, -1), V(18.5, 17, 13)), 8.f); d = smin(d, capsule(p, V(-17, 130, -2), V(17, 130, -2), 7.4f), 7.f); V q(std::fabs(p.x), p.y, p.z); d = smin(d, ellipsoid(q - V(7.8, 120, 8.5), V(6, 6.4, 6)), 5.f);
  d = smin(d, std::max(std::fabs(dot(p, norm(V(0.42, 0.9, 0))) - 100.f) - 3.f, hyp(p.x, p.z * 1.18f) - 19.f), 1.5f);
  { float r = roundCone(p, V(21, 129, -1), V(29, 100, 6), 7.f, 5.6f); r = smin(r, roundCone(p, V(29, 100, 6), V(33, 74, 9), 5.6f, 4.2f), 2.f); float l = roundCone(p, V(-21, 129, -1), V(-26, 101, 4), 7.f, 5.8f); l = smin(l, roundCone(p, V(-26, 101, 4), V(-9, 107, 17), 5.7f, 4.2f), 2.f); d = smin(d, std::min(r, l), 1.8f); static const float c[5] = {0.24f, 0.22f, 0.24f, 0.28f, 0.2f}; static const Frame h1 = frame(V(33, 76, 9), V(0.10, -1, 0.30), V(0.1, -0.35, 1)), h2 = frame(V(-10, 107, 16.5), V(1, 0.16, 0.12), V(0, 0.05, -1)); d = smin(d, handAt(p, h1, 19.f, true, c, 0.07f), 0.8f); d = smin(d, handAt(p, h2, 19.f, true, c, 0.05f), 0.8f); }
  d = smin(d, roundCone(p, V(0, 130, -2), V(1.5, 144, 1), 8.f, 6.8f), 2.5f); for (int i = 0; i < 4; i++) d = smin(d, torusY(p - V(0.3f * i, 135.f + 2.2f * i, -0.8f + 0.3f * i), 7.6f, 1.05f), 0.25f);
  { V c = p - V(3.5, 155, 4.5); c = rotY(rotZ(rotX(c, 0.34f), -0.16f), 0.50f); d = smin(d, headSDF(c / 14.6f) * 14.6f, 0.8f); }
  // the child: wrapped in one long cloth, one hand in the folds of the skirt, face to the sky
  { V k = p - V(35, 0, 17); if (len(k - V(0, 38, 0)) < 62) { float an = std::atan2(k.x, k.z), hy = k.y; float R = mixf(12.2f, 7.6f, sstep(4, 47, hy)) + 0.8f * std::exp(-sq((hy - 35) / 6.f)); float gather = an + 0.55f * sstep(46, 6, hy) * std::sin(an - 0.5f); float f1 = 0.5f + 0.5f * std::cos(gather * 8.f + 0.4f * std::sin(hy * 0.11f)), f2 = 0.5f + 0.5f * std::cos(gather * 19.f + 1.f + 0.05f * hy); R += (1.75f * f1 * f1 + 0.45f * f2 - 0.75f) * sstep(48, 26, hy);
      float c = std::max((hyp(k.x, (k.z - 0.2f) * 1.20f) - R) * 0.78f, std::max(hy - 50.f, -hy)); c = smin(c, ellipsoid(k - V(0, 48, -0.4f), V(9.2, 9.4, 6.9)), 3.f); c = smin(c, capsule(k, V(-7.4f, 53.4f, -0.8f), V(7.4f, 53.4f, -0.8f), 3.7f), 2.4f);
      { V nn = norm(V(-0.62f, 0.78f, 0.05f)); float s = dot(k - V(0, 44, 0), nn); float bd = std::max(std::fabs(s) - 5.2f, std::min(ellipsoid(k - V(0, 47.5f, -0.3f), V(10.5f, 11.6f, 8.2f)), std::max(hyp(k.x, k.z * 1.2f) - R - 0.8f, hy - 46.f))); bd += 0.36f * std::sin(s * 2.3f + 0.5f * std::sin(an * 3.f)); c = smin(c, bd, 0.5f); }                       // the end of the cloth goes over one shoulder
      { float tail = roundCone(k, V(8.4f, 54, -4.6f), V(9.8f, 30, -7.2f), 2.4f, 3.4f) + 0.5f * std::sin(k.x * 2.1f + hy * 0.12f); c = smin(c, tail, 0.9f); }
      float l = roundCone(k, V(9.0f, 53.6f, -0.9f), V(12.6f, 41.5f, -0.4f), 3.5f, 2.9f); l += 0.30f * std::sin(hy * 1.5f + k.x) * sstep(43, 47, hy); l = smin(l, roundCone(k, V(12.6f, 41.5f, -0.4f), V(14.2f, 31, 2.6f), 2.5f, 1.8f), 1.f); static const float cc[5] = {0.30f, 0.24f, 0.22f, 0.26f, 0.2f}, cg[5] = {0.95f, 0.95f, 0.95f, 0.95f, 0.8f}; static const Frame hc = frame(V(14.2, 31.5, 2.6), V(0.16, -1, 0.32), V(-0.45, 0.25, 1)); l = smin(l, handAt(k, hc, 9.4f, false, cc, 0.08f), 0.5f);
      float r = roundCone(k, V(-9.0f, 53.4f, -0.9f), V(-14.3f, 43.4f, -1.4f), 3.5f, 2.9f); r += 0.30f * std::sin(hy * 1.5f - k.x) * sstep(44, 48, hy); r = smin(r, roundCone(k, V(-14.3f, 43.4f, -1.4f), V(-15.2f, 39.0f, -5.0f), 2.6f, 2.0f), 1.f); static const Frame hg = frame(V(-15.0, 39.4, -4.6), V(-0.35, -0.75, -0.6), V(0.85, -0.2, -0.45)); r = smin(r, handAt(k, hg, 8.6f, true, cg, 0.04f), 0.5f); r = smin(r, roundCone(k, V(-16.2f, 35.5f, -7.0f), V(-15.0f, 16, -6.0f), 1.4f, 3.0f), 1.6f); c = smin(c, std::min(l, r), 1.1f);
      c = smin(c, roundCone(k, V(0, 55, -1), V(0, 62, -2.2), 4.4f, 3.8f), 1.5f); for (int i = 0; i < 2; i++) c = smin(c, torusY(k - V(0, 57.4f + 1.7f * i, -1.4f - 0.3f * i), 4.6f, 0.75f), 0.2f); V h = rotX(k - V(0, 69.5, -4.0), -0.62f); c = smin(c, headSDF(h / 10.4f) * 10.4f, 0.6f); c = bite(p, c, V(46, 21, 24), 7, 41); c = bite(p, c, V(41, 56, 21), 4.5f, 43); c = crack(p, c, norm(V(0.7, 0.7, 0.2)), 62, 0.22f, 2.f); d = std::min(d, c); } }
  d = bite(p, d, V(-22, 126, -8), 9, 4); d = bite(p, d, V(-24, 12, 14), 11, 14); d = crack(p, d, norm(V(0.8, 0.55, 0.1)), 66, 0.35f); return weather(p, d, 0.55f);
}
// ---- arms that fell from the walker: a canyon along Z -------------------------------
static float fallen(V p) {
  static const float c[5] = {0.42f, 0.38f, 0.42f, 0.46f, 0.3f}; float d = 1e9f;
  { V a = p - V(-37, 0, 0); float l = roundCone(a, V(3, 6, -92), V(-2, 8, -12), 23.f, 19.5f); l = smin(l, roundCone(a, V(-2, 8, -12), V(4, 9, 58), 19.5f, 12.8f), 6.f); static const Frame h = frame(V(4, 9, 54), V(-0.05, 0.10, 1), V(0.35, 1, 0)); l = smin(l, handAt(a, h, 66.f, false, c, 0.12f), 3.f); for (int i = 0; i < 3; i++) l = smin(l, std::max(hyp(a.x - 1, a.y - 7) - 24.2f, std::fabs(a.z + 62.f - 9.f * i) - 2.6f), 0.8f); { float cz = -a.z - 90.f + 0.30f * (a.y - 6) - 0.22f * a.x + 5.5f * std::floor(2.2f * vn(a * 0.085f) + 0.5f) + 1.6f * vn(a * 0.33f); l = smax(l, cz, 0.35f); l = smax(l, -std::max(hyp(a.x - 2.f, a.y - 7.f) - 6.5f - 1.2f * vn(a * 0.4f), -a.z - 200.f + (a.z > -64.f ? 999.f : 0.f)), 0.5f); } d = std::min(d, l); }
  { V a = p - V(38, 0, 0); float l = roundCone(a, V(-2, 6, 88), V(3, 8, 6), 23.f, 19.5f); l = smin(l, roundCone(a, V(3, 8, 6), V(-4, 8, -58), 19.5f, 12.8f), 6.f); static const Frame h = frame(V(-4, 8, -54), V(0.08, 0.05, -1), V(-0.5, 1, 0)); l = smin(l, handAt(a, h, 66.f, true, c, 0.12f, 1), 3.f); { float cz = a.z - 86.f + 0.38f * (a.y - 6) + 0.25f * a.x + 5.5f * std::floor(2.2f * vn(a * 0.085f + V(3, 0, 0)) + 0.5f) + 1.6f * vn(a * 0.33f); l = smax(l, cz, 0.35f); l = smax(l, -std::max(hyp(a.x + 1.f, a.y - 7.f) - 6.5f - 1.2f * vn(a * 0.4f), a.z < 60.f ? 999.f : -50.f), 0.5f); } l = bite(a, l, V(8, 30, 30), 13, 29); d = std::min(d, l); }
  d = crack(p, d, V(0.1f, 0, 1), -34, 0.9f, 6.f); d = crack(p, d, V(-0.1f, 0.1f, 1), 26, 0.7f, 6.f); return weather(V(p.y, p.x, p.z), d, 0.95f);
}
// ---- the ribs: a hollow chest that became a temple, tunnel along Z --------------------
static float ribs(V p) {
  float d = 1e9f; for (int i = 0; i < 10; i++) { float z = -63.f + 14.f * i; if (std::fabs(p.z - z) > 26) continue; float u = i / 9.f; float R = 25.f + 8.f * std::sin(u * PI * 0.85f + 0.35f); V k(p.x, (p.y - 1.f) * 0.92f, p.z - z - 0.12f * std::fabs(p.x) + 0.10f * p.y); float r = hyp(k.x, k.y); float a = std::atan2(std::fabs(k.x), k.y); float th = 2.5f + 1.1f * sstep(0.2f, 1.2f, a); float rb = std::max(std::fabs(r - R) - th, std::fabs(k.z) - 3.0f); rb = smax(rb, -(std::max(std::fabs(k.z) - 0.8f, r - R + th - 1.1f)), 0.3f);
    if (i == 2 && p.x > 0) rb = std::max(rb, a - 0.0f + (0.0f) > 0 ? (0.75f - a) * -20.f * 0 + std::max(rb, (0.62f - a) * 22.f) : rb); if (i == 6 && p.x < 0) rb = std::max(rb, (0.80f - a) * 22.f); d = std::min(d, rb);
    if (i < 9 && ((i * 7 + (p.x > 0 ? 3 : 0)) % 5) > 1) { float pz = p.z - z - 7.f - 0.12f * std::fabs(p.x) + 0.10f * p.y; float wl = std::max(std::fabs(r - R) - 1.1f, std::max(std::fabs(pz) - 4.6f, (1.02f - 0.10f * std::sin(i * 2.1f) - a) * 24.f)); float win = std::max(std::fabs(pz) - 1.5f, std::fabs(p.y - 8.f) - 3.2f); wl = std::max(wl, -win); d = std::min(d, wl); } }
  { float R = 25.f + 8.f * std::sin(clampf((p.z + 63) / 126, 0, 1) * PI * 0.85f + 0.35f); float s = box(V(p.x, p.y - 1 - R * 1.087f, p.z), V(5.2, 2.6, 66), 1.f); float hz = p.z - 14.f * std::floor(p.z / 14.f) - 7.f; s = smax(s, -(hyp(p.x, hz) - 2.7f), 0.3f); d = smin(d, s, 1.5f); }
  { V r = p - V(0, 14, -72); float rr = hyp(r.x, r.y); float w = std::max(std::fabs(r.z) - 3.f, std::fabs(rr - 25.f) - 4.2f); float a = std::atan2(r.x, r.y), k = TAU / 12, b = a - k * std::floor(a / k + 0.5f); w = std::min(w, std::max(std::fabs(hyp(std::sin(b) * rr, std::cos(b) * rr - 20.f) - 4.0f) - 0.8f, std::fabs(r.z) - 2.f)); d = std::min(d, w); }
  d = bite(p, d, V(21, 26, 22), 10, 3); d = bite(p, d, V(-14, 34, 48), 8, 13); return weather(p, d, 0.55f, V(0.2f, 1, 0.3f));
}
// ---- the keepers of the avenue -----------------------------------------------------------
static float keeper(V p) {
  V q(std::fabs(p.x), p.y, p.z); float d = box(p - V(0, 2.6, 2), V(13.5, 3.4, 18), 0.6f); d = smin(d, roundCone(q, V(6.6, 9, 12), V(6.6, 9.2, -10), 5.0f, 5.6f), 1.f); d = smin(d, roundCone(q, V(6.6, 13, -6), V(6.8, 12, 11.5), 6.0f, 5.0f), 1.5f); float t = ellipsoid(p - V(0, 18, -5), V(9.6, 9, 7.2)); t = smin(t, ellipsoid(p - V(0, 28, -5), V(11.2, 9, 7)), 4.f); t = smin(t, capsule(p, V(-10, 32, -5), V(10, 32, -5), 4.0f), 3.f); d = smin(d, t, 1.5f);
  d = smin(d, roundCone(q, V(13, 32, -5), V(14.0, 21, 1), 3.8f, 3.1f), 1.f); d = smin(d, roundCone(q, V(14.0, 21, 1), V(9.4, 20, 11), 3.1f, 2.4f), 0.8f); { V r = p - V(0, 21, 13); float R = hyp(r.x, r.y); float w = std::max(std::fabs(R - 8.4f) - 1.5f, std::fabs(r.z) - 1.5f); float a = std::atan2(r.x, r.y), k = TAU / 8, b = a - k * std::floor(a / k + 0.5f); w = std::min(w, std::max(std::fabs(hyp(std::sin(b) * R, std::cos(b) * R - 5.2f) - 2.1f) - 0.45f, std::fabs(r.z) - 1.0f)); d = std::min(d, w); }
  d = smin(d, roundCone(p, V(0, 33, -5), V(0, 38, -4), 4.0f, 3.4f), 1.f); d = smin(d, headSDF(rotX(p - V(0, 44, -2.5), 0.f) / 7.4f) * 7.4f, 0.5f); d = bite(p, d, V(-12, 34, -4), 5, 3); d = bite(p, d, V(11, 3, 19), 6, 5); return weather(p, d, 0.34f);
}
static Figure rawFigure(const std::string& n) {
  if (n == "head") return {n, [](V p) { return headSDF(p / 25.f) * 25.f; }, V(-26, -28, -28), V(26, 28, 30), 0.5f, 40000, -26, 0};
  if (n == "queen") return {n, queenBody, V(-68, -3, -70), V(68, 262, 104), 0.88f, 54000, 0, 26};
  if (n == "queenhead") return {n, queenHead, V(-28, -5, -26), V(28, 58, 40), 0.50f, 21000, -99, 13};
  if (n == "queenall") return {n, [](V p) { return std::min(queenBody(p), queenHead(rotX(p - QNECK, 0.36f))); }, V(-68, -3, -70), V(68, 262, 104), 0.86f, 74000, 0, 0};
  if (n == "drowned") return {n, drowned, V(-78, -10, -66), V(108, 66, 66), 0.74f, 36000, 0, 19};
  if (n == "hands") return {n, hands, V(-64, -8, -36), V(66, 124, 52), 0.68f, 31000, 0, 15};
  if (n == "strider") return {n, strider, V(-48, -4, -34), V(50, 212, 64), 0.72f, 46000, 3, 18};
  if (n == "mother") return {n, mother, V(-36, -4, -32), V(58, 176, 36), 0.62f, 36000, 0, 14};
  if (n == "fallen") return {n, fallen, V(-68, -6, -126), V(70, 46, 132), 0.88f, 24000, 0, 24};
  if (n == "ribs") return {n, ribs, V(-46, -4, -80), V(46, 46, 78), 0.68f, 25000, 0, 16};
  if (n == "keeper") return {n, keeper, V(-20, -2, -20), V(20, 56, 24), 0.42f, 13000, 0, 9};
  fprintf(stderr, "no figure %s\n", n.c_str()); exit(1);
}
/** how far a point (of the figure's own frame) lies in a face: no crack may run there */
static float faceZone(const std::string& n, V p) { struct Fc { V c; float r; V d; }; std::vector<Fc> F; if (n == "queenhead") F = {{V(0, 27.5, 5), 26, V(0, 0.05, 1)}}; else if (n == "strider") F = {{V(0, 181, 8), 16.2f, V(0.55, -0.1, 0.83)}}; else if (n == "mother") F = {{V(3.5, 155, 4.5), 14.6f, V(0.46, -0.3, 0.82)}, {V(35, 69.5, 13), 10.4f, V(0, 0.58, 0.81)}}; else if (n == "drowned") F = {{V(4, 6, 0), 52, V(0.1, 0.8, 0.6)}}; else if (n == "keeper") F = {{V(0, 45.5, -2.5), 7, V(0, -0.1, 1)}}; float m = 0; for (auto& f : F) { V d = p - f.c; float l = len(d) + 1e-3f; m = std::max(m, sstep(0.02f, 0.42f, dot(d, norm(f.d)) / l) * sstep(1.75f, 1.35f, l / f.r)); } return m; }
/** the stones themselves: some stand a hand proud, some have lost a corner */
static Figure makeFigure(const std::string& n) { Figure f = rawFigure(n); if (n == "head") return f; if (n == "queenall") { static const Figure a = makeFigure("queen"), b = makeFigure("queenhead"); f.d = [](V p) { return std::min(a.d(p), b.d(rotX(p - QNECK, 0.36f))); }; return f; } auto B = bonesOf(n); float m = measure(n), amt = n == "drowned" ? 0.7f : 1.f; auto d0 = f.d; f.d = [=](V p) { return mason(p, d0(p), B, m, amt); }; return f; }

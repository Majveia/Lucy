// The common face of the colossi: Olmec mass, Nubian braids, Khmer calm. Head units: chin -1, crown +1, face +Z.
#pragma once
#include "sdf.h"
struct HeadOpt { int dress = 0; bool ears = true; float lift = 0; float broken = 0; };
static float faceMass(V p) {
  V q(std::fabs(p.x), p.y, p.z);
  float d = ellipsoid(p - V(0, 0.22, -0.16), V(0.80, 0.80, 0.90));                                   // cranium
  d = smin(d, ellipsoid(p - V(0, -0.16, 0.10), V(0.74, 0.80, 0.70)), 0.22);                          // mask of the face
  d = smin(d, box(p - V(0, -0.62, 0.12), V(0.58, 0.30, 0.52), 0.28), 0.20);                          // heavy jaw
  d = smin(d, ellipsoid(q - V(0.46, -0.20, 0.52), V(0.25, 0.23, 0.26)), 0.20);                       // cheekbones
  d = smin(d, ellipsoid(p - V(0, -0.62, 0.58), V(0.44, 0.30, 0.32)), 0.18);                          // muzzle
  d = smin(d, ellipsoid(p - V(0, -0.88, 0.50), V(0.32, 0.17, 0.27)), 0.22);                          // chin
  return d;
}
// a raised step along a curve: thickness t above the line, crisp edge width w, fading back over f
static inline float ledge(float y, float line, float w, float f) { return sstep(line - w, line + w, y) * sstep(line + f, line + f * 0.15f, y); }
static float faceDetail(V p, float d) {
  V q(std::fabs(p.x), p.y, p.z); float front = sstep(0.05f, 0.30f, p.z);
  // sockets below a clean brow arc that flows into the nose
  d = smax(d, -ellipsoid(q - V(0.36, -0.005, 1.00), V(0.31, 0.185, 0.27)), 0.12);
  { float x = q.x - 0.34f, yb = 0.205f - 0.95f * x * x - 0.55f * std::max(0.f, x) * x; float k = sstep(0.02f, 0.10f, q.x) * sstep(0.86f, 0.62f, q.x) * front; d -= 0.040f * k * ledge(p.y, yb, 0.012f, 0.42f); d += 0.030f * k * sstep(yb, yb - 0.02f, p.y) * sstep(yb - 0.16f, yb - 0.03f, p.y); }
  // eyeball under a closed, heavy lid
  { V e = q - V(0.345, -0.015, 0.600); float eye = ellipsoid(e, V(0.250, 0.170, 0.225)); float cx = q.x - 0.345f;
    float yl = -0.092f + 0.80f * cx * cx, yu = 0.085f - 0.75f * cx * cx; float in = sstep(0.27f, 0.20f, std::fabs(cx));
    eye -= 0.026f * in * sstep(yl - 0.009f, yl + 0.006f, p.y) * sstep(yu + 0.03f, yu - 0.05f, p.y);          // the upper lid lies over the lower
    eye -= 0.016f * in * std::exp(-sq((p.y - yl - 0.012f) / 0.016f));                                       // lash rim
    eye += 0.016f * in * std::exp(-sq((p.y - yu) / 0.012f));                                                // crease
    d = smin(d, eye, 0.030f); }
  // painted line of the eye, running to the temple
  { TP b[3] = {{V(0.585, -0.020, 0.640), 0.014f}, {V(0.68, -0.020, 0.500), 0.026f}, {V(0.775, 0.000, 0.28), 0.010f}}; d = smin(d, tube(q, b, 3), 0.018f); }
  // nose: one broad wedge
  { float n = roundCone(p, V(0, 0.115, 0.800), V(0, -0.30, 0.965), 0.088f, 0.130f); n = smin(n, ellipsoid(q - V(0.180, -0.365, 0.850), V(0.125, 0.105, 0.130)), 0.08f); n = smin(n, ellipsoid(p - V(0, -0.345, 0.955), V(0.150, 0.120, 0.135)), 0.07f); n = smax(n, -(p.y + 0.462f + 0.15f * (p.z - 0.95f)), 0.06f); d = smin(d, n, 0.07f);
    d = smax(d, -ellipsoid(q - V(0.095, -0.470, 0.925), V(0.055, 0.050, 0.075)), 0.025f); }
  d = smax(d, -capsule(p, V(0, -0.475, 0.955), V(0, -0.525, 0.955), 0.034f), 0.04f);                 // philtrum
  // lips: full, with a crisp vermilion edge
  { TP u[4] = {{V(0.0, -0.572, 0.895), 0.066f}, {V(0.095, -0.552, 0.895), 0.074f}, {V(0.24, -0.575, 0.815), 0.056f}, {V(0.380, -0.608, 0.690), 0.018f}};
    TP l[4] = {{V(0.0, -0.700, 0.880), 0.088f}, {V(0.13, -0.695, 0.865), 0.084f}, {V(0.265, -0.662, 0.785), 0.056f}, {V(0.380, -0.616, 0.690), 0.018f}};
    float U_ = tube(q, u, 4, 0.03f), L_ = tube(q, l, 4, 0.03f); d = smin(d, U_, 0.014f); d = smin(d, L_, 0.014f);
    float ym = -0.632f + 0.030f * std::cos(std::min(q.x, 0.40f) * 11.f) * 0.35f + 0.22f * q.x * q.x; float zz = p.z - 0.55f; if (zz > 0) { float m = hyp(p.y - ym, std::max(0.f, -d - 0.018f)) - 0.012f * sstep(0.46f, 0.34f, q.x); d = smax(d, -std::max(m, q.x - 0.44f), 0.022f); } }
  d = smax(d, -ellipsoid(p - V(0, -0.805, 0.835), V(0.20, 0.035, 0.09)), 0.08f);                     // under the lip
  return d;
}
static float earShape(V q) { // q.x >= 0
  V e = q - V(0.79, -0.02, -0.10); e = rotZ(e, 0.10f); float o = ellipsoid(e, V(0.085, 0.25, 0.155)); o = smax(o, -ellipsoid(e - V(0.085, 0.02, 0.02), V(0.06, 0.17, 0.085)), 0.03f); o = smin(o, ellipsoid(e - V(0.03, -0.02, 0.035), V(0.05, 0.08, 0.04)), 0.03f);
  // ear spool: the ring motif at the scale of a building
  V s = q - V(0.80, -0.37, -0.02); float d = cylX(s, 0.075f, 0.165f, 0.015f); float r = hyp(s.y, s.z); d = smax(d, -std::max(std::fabs(r - 0.118f) - 0.014f, 0.045f - s.x), 0.008f); d = smax(d, -std::max(r - 0.055f, 0.030f - s.x), 0.008f); d = smin(d, std::max(r - 0.026f, std::fabs(s.x) - 0.085f), 0.01f);
  return smin(o, d, 0.03f);
}
// braids laid as concentric rings around the crown, held by a band of discs
static float headdress(V p, float d, int kind) {
  V q(std::fabs(p.x), p.y, p.z); float line = 0.36f + 0.10f * sstep(-0.2f, 0.8f, p.z) - 0.55f * sstep(0.45f, -0.7f, p.z); // hair line, lower at the back
  if (kind == 0 || kind == 2) {
    float cap = ellipsoid(p - V(0, 0.24, -0.17), V(0.86, 0.85, 0.97)); V a = norm(V(0, 0.93, -0.36)); V c(0, 0.24, -0.17); V r = p - c; float ang = std::acos(clampf(dot(norm(r), a), -1, 1)); float n = ang * 8.6f; float f = n - std::floor(n) - 0.5f; float ridge = 0.030f * (1 - 4 * f * f); float lon = std::atan2(r.x, r.z + 0.4f) * 26.f + std::floor(n) * 1.7f; ridge += 0.008f * std::cos(lon * 2.0f + f * 3.0f) * sstep(0.6f, 1.2f, ang * 2); cap -= ridge;
    cap = smax(cap, line - p.y, 0.03f); d = smin(d, cap, 0.012f);
    float band = std::max(std::fabs(p.y - line) - 0.062f, ellipsoid(p - V(0, 0.24, -0.17), V(0.895, 0.885, 1.005))); band = std::max(band, -ellipsoid(p - V(0, 0.24, -0.17), V(0.74, 0.74, 0.84))); d = smin(d, band, 0.012f);
    { float az = std::atan2(p.x, p.z + 0.05f); float k = std::floor(az / 0.30f + 0.5f) * 0.30f; float rr = 0.86f; V s(p.x - std::sin(k) * rr * 0.97f, p.y - line, p.z + 0.12f - std::cos(k) * rr * 1.10f); if (std::fabs(k) < 1.6f) { float R = len(s) - 0.052f; d = smin(d, R, 0.006f); } }
  }
  if (kind == 1) { // tall smooth crown of the kings: a drum that flares, with a sun disc cut into its front
    float h = p.y - 0.42f; float rr = 0.80f + 0.10f * h + 0.05f * h * h; V r(p.x, h - 0.62f, p.z + 0.18f); float dr = hyp(r.x, r.z * 0.92f) - rr; float cr = std::max(dr, std::fabs(r.y) - 0.62f); cr = smax(cr, plane(p, norm(V(0, 1, 0.22)), 1.46f), 0.03f); float g = std::fabs(std::fmod(h * 6.f, 1.f) - 0.5f); cr += 0.010f * sstep(0.10f, 0.0f, g); d = smin(d, cr, 0.02f);
    float band = std::max(std::fabs(p.y - 0.44f) - 0.07f, hyp(p.x, (p.z + 0.18f) * 0.92f) - 0.86f); d = smin(d, band, 0.01f); V s = p - V(0, 1.06, 0.80); float rs = hyp(s.x, s.y); float disc = std::max(rs - 0.24f, std::fabs(s.z) - 0.07f); disc = smax(disc, -std::max(std::fabs(rs - 0.17f) - 0.02f, 0.03f - s.z), 0.006f); d = smin(d, disc, 0.01f); }
  return d;
}
static float headSDF(V p, HeadOpt o = {}) {
  float far = len(p - V(0, 0.15, 0)) - 1.75f; if (far > 0.6f) return far;
  float d = faceMass(p); d = faceDetail(p, d); if (o.ears) d = smin(d, earShape(V(std::fabs(p.x), p.y, p.z)), 0.03f); d = headdress(p, d, o.dress); return d;
}

// Fast clay preview:  preview <figure> out.png [w h] [yaw pitch dist] [tx ty tz] [fov] [lightYaw lightPitch]
#include <cstring>
#include "sdf.h"
#include "png.h"
#include "figures.h"
#include <omp.h>
int main(int c, char** v) {
  auto A = [&](int i, float d) { return i < c ? (float)atof(v[i]) : d; }; Figure F = makeFigure(v[1]); int W = (int)A(3, 420), H = (int)A(4, 560); V ctr = (F.lo + F.hi) * 0.5f, ext = F.hi - F.lo; float R = std::max(ext.y, std::max(ext.x, ext.z));
  float yaw = A(5, 25) * DEG, pitch = A(6, 8) * DEG, dist = A(7, 0); V T(A(8, ctr.x), A(9, ctr.y), A(10, ctr.z)); float fov = A(11, 28) * DEG; if (dist <= 0) dist = R * 0.62f / std::tan(fov / 2); float ly = A(12, 55) * DEG, lp = A(13, 38) * DEG;
  V dir(std::sin(yaw) * std::cos(pitch), std::sin(pitch), std::cos(yaw) * std::cos(pitch)); V ro = T + dir * dist; V f = -dir, r = norm(cross(f, V(0, 1, 0))), u = cross(r, f); V L(std::sin(ly) * std::cos(lp), std::sin(lp), std::cos(ly) * std::cos(lp)); float tf = std::tan(fov / 2);
  std::vector<uint8_t> px(W * H * 3); float eps0 = 2 * tf * dist / H * 0.4f;
  auto D = [&](V p) { return F.d(p); };
#pragma omp parallel for schedule(dynamic, 4)
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    float sx = (2 * (x + 0.5f) / W - 1) * tf * W / H, sy = (1 - 2 * (y + 0.5f) / H) * tf; V rd = norm(f + r * sx + u * sy); float t = std::max(0.f, dist - R * 1.3f); bool hit = false; bool gnd = false; float tg = rd.y < -1e-4f ? (F.sand - ro.y) / rd.y : 1e9f;
    for (int i = 0; i < 160 && t < dist + R * 1.6f; i++) { V p = ro + rd * t; if (t > tg) { gnd = true; break; } float d = D(p); if (d < eps0) { hit = true; break; } t += std::max(d * 0.8f, eps0 * 0.5f); }
    float col[3] = {0.60f - 0.25f * sy / tf, 0.62f - 0.18f * sy / tf, 0.66f - 0.08f * sy / tf}; if (hit || gnd) { V p, n; if (gnd) { p = ro + rd * tg; n = V(0, 1, 0); } else { p = ro + rd * t; float e = std::max(eps0, 0.05f); n = norm(V(D(p + V(e, 0, 0)) - D(p - V(e, 0, 0)), D(p + V(0, e, 0)) - D(p - V(0, e, 0)), D(p + V(0, 0, e)) - D(p - V(0, 0, e)))); }
      float ao = 0, w = 0.55f; float st = R * 0.012f; for (int i = 1; i <= 5; i++) { float h = st * i * i * 0.5f; ao += w * std::max(0.f, h - D(p + n * h)) / h; w *= 0.75f; } ao = clampf(1 - ao * 0.62f, 0, 1);
      float sh = 1, s = eps0 * 6; for (int i = 0; i < 60 && s < R; i++) { float d = D(p + n * eps0 * 3 + L * s); if (d < eps0 * 0.3f) { sh = 0; break; } sh = std::min(sh, 14 * d / s); s += std::max(d * 0.9f, eps0); } sh = sstep(0, 1, sh);
      float nl = std::max(dot(n, L), 0.f) * sh, sky = 0.5f + 0.5f * n.y, bn = std::max(0.f, 0.5f - 0.5f * n.y) * 0.4f; float a = gnd ? 0.55f : 0.62f; col[0] = a * (1.55f * nl + ao * (0.23f * sky + 0.16f * bn + 0.05f)); col[1] = a * (1.36f * nl + ao * (0.25f * sky + 0.12f * bn + 0.05f)); col[2] = a * (1.12f * nl + ao * (0.32f * sky + 0.08f * bn + 0.06f)); }
    for (int k = 0; k < 3; k++) { float q = std::max(0.f, col[k]); q = q * (1 + q * 0.25f) / (1 + q); px[(y * W + x) * 3 + k] = (uint8_t)clampf(std::pow(q * 1.25f, 1 / 2.2f) * 255, 0, 255); }
  }
  writePNG(v[2], px.data(), W, H);
}

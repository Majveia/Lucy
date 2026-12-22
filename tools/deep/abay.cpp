// Weather of Abay: barotropic vorticity on a beta plane, periodic channel (longitude x latitude).
//   d(zeta - psi/Ld^2 + beta y)/dt = 0 along the wind, plus relaxation of the zonal mean towards alternating jets, drag on the
//   eddies and a rain of small storms. The planet's rotation (beta) is what combs the turbulence into bands.
// Streamfunction by FFT in longitude and a tridiagonal solve in latitude. A dye with a banded source is carried along at
// twice the resolution. Build: g++ -O3 -march=native -fopenmp abay.cpp -o abay ; run: ./abay out_prefix steps
#include <algorithm>
#include <cmath>
#include <complex>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <string>
#include <vector>
using std::vector; typedef std::complex<float> C; typedef vector<float> F;
#ifndef BETA
#define BETA 40.f
#endif
#ifndef DRAG
#define DRAG 0.6f
#endif
#ifndef CFL
#define CFL 2.1f
#endif
#ifndef RES
#define RES 2048
#endif
const int NX = RES, NY = RES / 2, S = 2, DX_ = NX * S, DY_ = NY * S; const float PI = 3.14159265f, dx = 2 * PI / NX;
static void fft(C* a, int n, int sgn) { for (int i = 1, j = 0; i < n; i++) { int b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) std::swap(a[i], a[j]); } static thread_local vector<C> tw; static thread_local int tn = 0; if (tn != n * sgn) { tw.resize(n / 2); for (int k = 0; k < n / 2; k++) tw[k] = std::polar(1.f, sgn * 2 * PI * k / n); tn = n * sgn; } for (int len = 2; len <= n; len <<= 1) { int h = len / 2, st = n / len; for (int i = 0; i < n; i += len) for (int k = 0; k < h; k++) { C u = a[i + k], v = a[i + k + h] * tw[k * st]; a[i + k] = u + v; a[i + k + h] = u - v; } } }
static inline float cub(float a, float b, float c, float d, float t) { return b + 0.5f * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
static float samp(const F& f, int nx, int ny, float x, float y, bool lim) { y = std::min(std::max(y, 0.f), (float)ny - 1.001f); int iy = (int)y; float ty = y - iy; float fx = std::floor(x); int ix = (int)fx; float tx = x - fx; int X[4]; for (int k = 0; k < 4; k++) X[k] = ((ix - 1 + k) % nx + nx) % nx; float r[4], mn = 1e9, mx = -1e9; for (int j = 0; j < 4; j++) { int yy = std::min(std::max(iy - 1 + j, 0), ny - 1); const float* q = &f[(size_t)yy * nx]; r[j] = cub(q[X[0]], q[X[1]], q[X[2]], q[X[3]], tx); if (lim && (j == 1 || j == 2)) { mn = std::min(mn, std::min(q[X[1]], q[X[2]])); mx = std::max(mx, std::max(q[X[1]], q[X[2]])); } } float v = cub(r[0], r[1], r[2], r[3], ty); return lim ? std::min(std::max(v, mn), mx) : v; }
static float bil(const F& f, float x, float y) { y = std::min(std::max(y, 0.f), NY - 1.001f); int iy = (int)y; float ty = y - iy; float fx = std::floor(x); int ix = ((int)fx % NX + NX) % NX, i1 = (ix + 1) % NX; float tx = x - fx; const float *a = &f[(size_t)iy * NX], *b = a + NX; return (a[ix] * (1 - tx) + a[i1] * tx) * (1 - ty) + (b[ix] * (1 - tx) + b[i1] * tx) * ty; }
int main(int ac, char** av) {
  std::string out = ac > 1 ? av[1] : "abay"; int steps = ac > 2 ? atoi(av[2]) : 1200; std::mt19937 R(7); std::normal_distribution<float> G(0, 1); std::uniform_real_distribution<float> Un(0, 1);
  F z(NX * NY), u(NX * NY), v(NX * NY), z2(NX * NY), psi(NX * NY); F U0(NY), Z0(NY); const float beta = BETA, Ld = 0.22f, kd = dx * dx / (Ld * Ld);
  auto jet = [](float la) { float c = std::max(0.f, std::cos(la)); return 0.95f * std::exp(-la * la / 0.016f) + 0.55f * std::sin(la * 15.5f + 0.7f * std::sin(la * 3.f)) * std::pow(c, 0.8f) * (la < 0 ? -1.f : 1.f) * (1 - std::exp(-la * la / 0.02f)); };
  for (int j = 0; j < NY; j++) { float la = ((j + .5f) / NY - .5f) * PI; U0[j] = jet(la); } { F ps(NY); float a = 0; for (int j = 0; j < NY; j++) { a -= U0[j] * dx; ps[j] = a; } float m = 0; for (float q : ps) m += q / NY; for (float& q : ps) q -= m; for (int j = 0; j < NY; j++) Z0[j] = -(U0[std::min(j + 1, NY - 1)] - U0[std::max(j - 1, 0)]) / (2 * dx) - ps[j] / (Ld * Ld); }
  // multi-scale noise to wake the instabilities, and a few great ovals
  F nz(NX * NY, 0.f); for (int o = 0; o < 5; o++) { int cx = 16 << o, cy = 8 << o; vector<float> g(cx * (cy + 1)); for (auto& q : g) q = G(R); float am = 0.5f * std::pow(1.6f, o); for (int j = 0; j < NY; j++) for (int i = 0; i < NX; i++) { float x = (float)i / NX * cx, y = (float)j / NY * cy; int a = (int)x, b = (int)y; float tx = x - a, ty = y - b; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); auto H = [&](int p, int q) { return g[q * cx + (p % cx)]; }; nz[j * NX + i] += am * ((H(a, b) * (1 - tx) + H(a + 1, b) * tx) * (1 - ty) + (H(a, b + 1) * (1 - tx) + H(a + 1, b + 1) * tx) * ty); } }
  struct O { float x, y, r, s; }; vector<O> ov = {{0.60f, 0.27f, 0.150f, 1.0f}, {2.1f, -0.36f, 0.115f, -1.0f}, {4.4f, 0.52f, 0.070f, 1.0f}, {3.5f, -0.58f, 0.060f, -1.0f}, {5.4f, 0.16f, 0.055f, 1.f}, {1.5f, 0.66f, 0.05f, 1.f}};
  auto addO = [&](float k) { for (auto& o : ov) for (int j = 0; j < NY; j++) { float y = ((j + .5f) / NY - .5f) * PI - o.y; if (std::fabs(y) > 3 * o.r) continue; for (int i = 0; i < NX; i++) { float x = i * dx - o.x; x = std::remainder(x, 2 * PI); float d = (x * x * 0.55f + y * y) / (o.r * o.r); if (d < 9) z[j * NX + i] -= k * o.s * 34.f * std::exp(-d * 1.4f); } } };
  for (int j = 0; j < NY; j++) for (int i = 0; i < NX; i++) z[j * NX + i] = Z0[j] + nz[j * NX + i]; addO(1.f);
  F d(DX_ * DY_), d2(DX_ * DY_), e(DX_ * DY_), e2(DX_ * DY_); F B(DY_), Bw(DY_);
  for (int j = 0; j < DY_; j++) { float la = ((j + .5f) / DY_ - .5f) * PI; float b = 0.5f + 0.30f * std::sin(la * 15.5f + 1.1f) + 0.17f * std::sin(la * 37.f + 0.4f) + 0.10f * std::sin(la * 71.f) + 0.05f * std::sin(la * 143.f + 2); B[j] = std::min(1.f, std::max(0.f, b)); }
  for (int j = 0; j < DY_; j++) for (int i = 0; i < DX_; i++) { d[(size_t)j * DX_ + i] = B[j]; e[(size_t)j * DX_ + i] = 0; }
    const float dt = CFL * dx, rz = 12.f * dt, rd = 1.2f * dt, drag = DRAG * dt; const int dyeFrom = steps / 3; vector<C> hat((size_t)(NX / 2 + 1) * NY);
  for (int st = 0; st < steps; st++) {
#pragma omp parallel for schedule(static)
    for (int j = 0; j < NY; j++) { vector<C> a(NX); for (int i = 0; i < NX; i++) a[i] = z[(size_t)j * NX + i]; fft(a.data(), NX, -1); for (int k = 0; k <= NX / 2; k++) hat[(size_t)k * NY + j] = a[k]; }
#pragma omp parallel for schedule(static)
    for (int k = 0; k <= NX / 2; k++) { C* q = &hat[(size_t)k * NY]; vector<float> cp(NY); vector<C> dp(NY); float kk = 2 - 2 * std::cos(2 * PI * k / NX); float b = -2 - kk - kd; cp[0] = 1.f / b; dp[0] = q[0] * dx * dx / b; for (int j = 1; j < NY; j++) { float m = 1.f / (b - cp[j - 1]); cp[j] = m; dp[j] = (q[j] * dx * dx - dp[j - 1]) * m; } q[NY - 1] = dp[NY - 1]; for (int j = NY - 2; j >= 0; j--) q[j] = dp[j] - cp[j] * q[j + 1]; }
#pragma omp parallel for schedule(static)
    for (int j = 0; j < NY; j++) { vector<C> a(NX); for (int k = 0; k <= NX / 2; k++) a[k] = hat[(size_t)k * NY + j]; for (int k = NX / 2 + 1; k < NX; k++) a[k] = std::conj(a[NX - k]); fft(a.data(), NX, 1); for (int i = 0; i < NX; i++) psi[(size_t)j * NX + i] = a[i].real() / NX; }
#pragma omp parallel for schedule(static)
    for (int j = 0; j < NY; j++) for (int i = 0; i < NX; i++) { int a = std::max(j - 1, 0), b = std::min(j + 1, NY - 1); u[(size_t)j * NX + i] = -(psi[(size_t)b * NX + i] - psi[(size_t)a * NX + i]) / ((b - a) * dx); v[(size_t)j * NX + i] = (psi[(size_t)j * NX + (i + 1) % NX] - psi[(size_t)j * NX + (i + NX - 1) % NX]) / (2 * dx); }
    const float c = dt / dx;
#pragma omp parallel for schedule(static)
    for (int j = 0; j < NY; j++) { float mean = 0; for (int i = 0; i < NX; i++) mean += z[(size_t)j * NX + i]; mean /= NX; for (int i = 0; i < NX; i++) { size_t q = (size_t)j * NX + i; float mx_ = i - 0.5f * c * u[q], my = j - 0.5f * c * v[q]; float uu = bil(u, mx_, my), vv = bil(v, mx_, my); float x = i - c * uu, y = j - c * vv; float zz = samp(z, NX, NY, x, y, false); zz -= beta * dt * vv; zz += rz * (Z0[j] - mean); zz -= drag * (z[q] - mean); float wall = std::min(j, NY - 1 - j) / 60.f; if (wall < 1) zz *= 0.9f + 0.1f * wall; z2[q] = std::min(160.f, std::max(-160.f, zz)); } }
    z.swap(z2); if (st % 60 == 59) addO(0.10f);
    if (st % 6 == 0) for (int s = 0; s < 4; s++) { float x0 = Un(R) * 2 * PI, y0 = (Un(R) - 0.5f) * 2.7f, r = 0.010f + 0.018f * Un(R), am = (Un(R) < 0.5 ? -1 : 1) * 24.f; int jc = (int)((y0 / PI + .5f) * NY), ic = (int)(x0 / dx), w = (int)(3 * r / dx); for (int j = std::max(0, jc - w); j < std::min(NY, jc + w); j++) for (int i = ic - w; i < ic + w; i++) { float X = (i - ic) * dx, Y = (j - jc) * dx, dd = (X * X + Y * Y) / (r * r); size_t q = (size_t)j * NX + ((i % NX) + NX) % NX; z[q] += am * std::exp(-dd * 2) ; } }
    if (st >= dyeFrom) {
#pragma omp parallel for schedule(static)
      for (int j = 0; j < DY_; j++) for (int i = 0; i < DX_; i++) { size_t q = (size_t)j * DX_ + i; float X = (i + .5f) / S - .5f, Y = (j + .5f) / S - .5f; float uu = bil(u, X, Y), vv = bil(v, X, Y); float hx = X - .5f * c * uu, hy = Y - .5f * c * vv; uu = bil(u, hx, hy); vv = bil(v, hx, hy); float x = (X - c * uu + .5f) * S - .5f, y = (Y - c * vv + .5f) * S - .5f; float dd = samp(d, DX_, DY_, x, y, true), ee = samp(e, DX_, DY_, x, y, true); dd += rd * (B[j] - dd); float zz = std::fabs(bil(z, X, Y) - Z0[std::min(NY - 1, j / S)]); ee += (12.f * std::min(1.f, std::max(0.f, (zz - 12.f) / 26.f)) * (1 - ee) - 4.9f * ee) * dt; d2[q] = dd; e2[q] = ee; }
      d.swap(d2); e.swap(e2); }
    if (st % 50 == 0) { float mu = 0; for (float q : u) mu = std::max(mu, std::fabs(q)); printf("step %d umax %.2f\n", st, mu); fflush(stdout); }
  }
  auto by = [](float x) { return (unsigned char)std::min(255.f, std::max(0.f, x * 255.f + .5f)); };
  { FILE* f = fopen((out + "_dye.ppm").c_str(), "wb"); fprintf(f, "P6\n%d %d\n255\n", DX_, DY_); vector<unsigned char> row(DX_ * 3); for (int j = 0; j < DY_; j++) { for (int i = 0; i < DX_; i++) { size_t q = (size_t)j * DX_ + i; float X = (i + .5f) / S - .5f, Y = (j + .5f) / S - .5f; row[i * 3] = by(d[q]); row[i * 3 + 1] = by(0.5f + 0.012f * (bil(z, X, Y) - Z0[std::min(NY - 1, j / S)])); row[i * 3 + 2] = by(e[q]); } fwrite(row.data(), 1, row.size(), f); } fclose(f); }
  { FILE* f = fopen((out + "_vel.ppm").c_str(), "wb"); int s = 4; fprintf(f, "P6\n%d %d\n255\n", NX / s, NY / s); for (int j = 0; j < NY / s; j++) for (int i = 0; i < NX / s; i++) { float a = 0, b = 0; for (int y = 0; y < s; y++) for (int x = 0; x < s; x++) { a += u[(size_t)(j * s + y) * NX + i * s + x]; b += v[(size_t)(j * s + y) * NX + i * s + x]; } a /= s * s; b /= s * s; unsigned char p[3] = {by(.5f + a * .25f), by(.5f + b * .25f), 0}; fwrite(p, 1, 3, f); } fclose(f); }
}

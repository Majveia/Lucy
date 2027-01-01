/* LUCY audio: the four inner loops of dsp.py. Compiled once per machine by dsp.py (gcc or clang), no packages needed. */
#include <math.h>
#include <stdlib.h>
#define B 64
#define SR 48000.0
#define DF 5.0
#define TAU 6.283185307179586476925
void k_add(int K1, const double *f0, const double *amp, const double *fc, int E, const double *mix, int NF, const double *envs, int N, const double *src, const double *tau, const double *lfr, double lfd, const double *ph0, double p, double *out) {
  int K = K1 - 1, live = 0; double *prev = calloc(N, 8), *cs = malloc(N * 8), *sn = malloc(N * 8), c[B], s[B], zr[B], zi[B], ph = 0;
  for (int n = 0; n < N; n++) { cs[n] = cos(ph0[n]); sn[n] = sin(ph0[n]); }
  for (int k = 0; k < K; k++) {
    double a0 = f0[k], a1 = f0[k + 1];
    for (int i = 0; i < B; i++) { ph += TAU * (a0 + (a1 - a0) * i / B) / SR; zr[i] = c[i] = cos(ph); zi[i] = s[i] = sin(ph); }
    if (ph > 1e4) ph -= TAU * floor(ph / TAU);
    double t = (k + 1) * B / SR, A = amp[k + 1]; int nm = (int)(20500.0 / a1) + 1; if (nm > N) nm = N; int top = nm > live ? nm : live; if (A <= 1e-7 && live == 0) continue; live = 0; if (top > N) top = N;
    for (int n = 0; n < top; n++) {
      double g = 0, f = (n + 1) * a1;
      if (n < nm && f < 20500.0 && A > 1e-7) {
        double x = f / DF; int j = (int)x; double fr = x - j, e = 0; for (int q = 0; q < E; q++) { double w = mix[(k + 1) * E + q]; if (w > 1e-5) e += w * (envs[q * NF + j] * (1 - fr) + envs[q * NF + j + 1] * fr); }
        double r = f / fc[k + 1]; g = src[n] * e * A * pow(1.0 + r * r, -0.5 * p); if (tau[n] > 0) g *= 1.0 - exp(-t / tau[n]); g *= 1.0 + lfd * sin(TAU * lfr[n] * t + ph0[n] * 3.0); if (f > 16500.0) g *= (20500.0 - f) / 4000.0; }
      double q0 = prev[n];
      if (q0 != 0.0 || g != 0.0) { double d = (g - q0) / B, cn = cs[n], sm = sn[n], *o = out + (long)k * B; for (int i = 0; i < B; i++) o[i] += (q0 + d * i) * (zi[i] * cn + zr[i] * sm); live = n + 1; }
      prev[n] = g; for (int i = 0; i < B; i++) { double u = zr[i] * c[i] - zi[i] * s[i]; zi[i] = zr[i] * s[i] + zi[i] * c[i]; zr[i] = u; } } }
  free(prev); free(cs); free(sn); }
void k_modal(int Q, const double *fr, const double *am, const double *dec, const double *ph, int GL, const double *gl, int n, double *out) {
  for (int q = 0; q < Q; q++) { if (fr[q] > 21000 || am[q] == 0) continue; double xr = am[q] * sin(ph[q]), xi = am[q] * cos(ph[q]), r = exp(-dec[q] / SR);
    for (int k = 0; k < (n + B - 1) / B; k++) { double w = TAU * fr[q] * gl[k < GL ? k : GL - 1] / SR, cr = r * cos(w), ci = r * sin(w); int e = k * B + B; if (e > n) e = n; for (int i = k * B; i < e; i++) { out[i] += xr; double u = xr * cr + xi * ci; xi = xi * cr - xr * ci; xr = u; } if (xr * xr + xi * xi < 1e-16) break; } } }
void k_svf(int n, const double *x, const double *fc, double res, int mode, double *out) { double a = 0, b = 0, k = 1.0 / res; for (int i = 0; i < n; i++) { double f = fc[i] < 22000 ? fc[i] : 22000, g = tan(M_PI * f / SR), h = 1.0 / (1.0 + g * (g + k)), v1 = h * (a + g * (x[i] - b)), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; out[i] = mode == 0 ? v2 : mode == 1 ? v1 * k : x[i] - k * v1 - v2; } }
void k_env(int n, const double *x, double at, double rl, double *y) { double s = 0, ca = exp(-1 / (at * SR)), cr = exp(-1 / (rl * SR)); for (int i = 0; i < n; i++) { double v = fabs(x[i]), c = v > s ? ca : cr; s = c * s + (1 - c) * v; y[i] = s; } }

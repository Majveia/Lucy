// The sky inside the mantle, made once: a cloud of gas and dust around the viewer, blown into bubbles and pillars by the stars that light it from within.
// Every direction is marched through the volume; what comes out is an octahedral map: rgb = light (square root), a = how much of the stars behind still comes through.
//   g++ -O3 -march=native -ffast-math -fopenmp tools/rider/cosmos.cpp -o /tmp/cosmos && OMP_NUM_THREADS=2 nice -n 15 /tmp/cosmos out.raw 1024 [seed]
// tools/rider/cosmos.py turns the raw file into public/rider/cosmos.bin (webp) and a contact sheet of views.
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <vector>
#include <algorithm>
struct V { float x, y, z; V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; } V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; } V operator*(float s) const { return {x * s, y * s, z * s}; } V operator*(V b) const { return {x * b.x, y * b.y, z * b.z}; } };
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; } static float len(V a) { return sqrtf(dot(a, a)); } static V norm(V a) { return a * (1 / (len(a) + 1e-9f)); }
static float sat(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; } static float ss(float a, float b, float x) { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); } static float mix(float a, float b, float t) { return a + (b - a) * t; }
static uint32_t SEED = 7; static uint32_t H(int x, int y, int z) { uint32_t h = uint32_t(x) * 0x8da6b343u ^ uint32_t(y) * 0xd8163841u ^ uint32_t(z) * 0xcb1ab31fu ^ SEED * 0x9e3779b9u; h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; h ^= h >> 15; return h; }
static float grad(uint32_t h, float x, float y, float z) { h &= 15; float u = h < 8 ? x : y, v = h < 4 ? y : (h == 12 || h == 14 ? x : z); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
static float noise(V p) { int x = (int)floorf(p.x), y = (int)floorf(p.y), z = (int)floorf(p.z); float a = p.x - x, b = p.y - y, c = p.z - z; auto f = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); }; float u = f(a), v = f(b), w = f(c);
  float r[2]; for (int k = 0; k < 2; k++) { float q0 = mix(grad(H(x, y, z + k), a, b, c - k), grad(H(x + 1, y, z + k), a - 1, b, c - k), u), q1 = mix(grad(H(x, y + 1, z + k), a, b - 1, c - k), grad(H(x + 1, y + 1, z + k), a - 1, b - 1, c - k), u); r[k] = mix(q0, q1, v); } return mix(r[0], r[1], w); }
static float fbm(V p, int o, float g = 0.5f) { float s = 0, a = 0.5f; for (int i = 0; i < o; i++) { s += a * noise(p); p = {p.y * 2.03f + 3.1f, p.z * 2.03f + 1.7f, p.x * 2.03f - 5.3f}; a *= g; } return s; }
static float ridge(V p, int o) { float s = 0, a = 0.5f, w = 1; for (int i = 0; i < o; i++) { float n = 1 - fabsf(noise(p)) * 1.9f; n = n < 0 ? 0 : n * n; s += a * n * w; w = sat(n * 1.7f); p = {p.z * 2.07f + 1.3f, p.x * 2.07f - 4.1f, p.y * 2.07f + 2.9f}; a *= 0.52f; } return s; }
struct Light { V p, c; float r; };
struct Grid { int n; std::vector<float> d; int ch; Grid(int n, int ch) : n(n), d(size_t(n) * n * n * ch), ch(ch) {} float *at(int x, int y, int z) { return &d[(size_t(z) * n * n + size_t(y) * n + x) * ch]; }
  void get(V p, float *o) const { float X = (p.x * 0.5f + 0.5f) * (n - 1), Y = (p.y * 0.5f + 0.5f) * (n - 1), Z = (p.z * 0.5f + 0.5f) * (n - 1); int x = std::clamp((int)X, 0, n - 2), y = std::clamp((int)Y, 0, n - 2), z = std::clamp((int)Z, 0, n - 2); float a = sat(X - x), b = sat(Y - y), c = sat(Z - z); const float *q = &d[(size_t(z) * n * n + size_t(y) * n + x) * ch]; int dx = ch, dy = n * ch, dz = n * n * ch; for (int k = 0; k < ch; k++, q++) { float u = mix(mix(q[0], q[dx], a), mix(q[dy], q[dx + dy], a), b), v = mix(mix(q[dz], q[dz + dx], a), mix(q[dz + dy], q[dz + dx + dy], a), b); o[k] = mix(u, v, c); } } };
int main(int ac, char **av) {
  const char *out = ac > 1 ? av[1] : "cosmos.raw"; int R = ac > 2 ? atoi(av[2]) : 512; SEED = ac > 3 ? atoi(av[3]) : 7; uint32_t s = SEED * 7919 + 13; auto rnd = [&] { s = s * 1664525u + 1013904223u; return (s >> 8) / 16777216.0f; };
  /* the stars that do the work: spread over the whole sphere, most of them blue and violet, a few of them gold */
  std::vector<Light> L; const int NL = 34; for (int i = 0; i < NL; i++) { float z = 1 - (2 * i + 1.0f) / NL, a = i * 2.399963f + rnd() * 0.9f, q = sqrtf(1 - z * z); V d = norm(V{q * cosf(a), z, q * sinf(a)} + V{rnd() - 0.5f, rnd() - 0.5f, rnd() - 0.5f} * 0.35f); float r = 0.46f + 0.34f * rnd(), k = rnd(); V c = k < 0.44f ? V{0.36f, 0.44f, 1.0f} : k < 0.78f ? V{0.62f, 0.30f, 1.0f} : k < 0.90f ? V{1.0f, 0.34f, 0.56f} : V{1.0f, 0.62f, 0.26f}; float pw = 0.35f + 1.5f * rnd() * rnd(); L.push_back({d * r, c * pw, (0.060f + 0.085f * rnd()) * sqrtf(pw)}); }
  const int N = 300; Grid D(N, 2);
#pragma omp parallel for schedule(dynamic, 4)
  for (int z = 0; z < N; z++) for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) { V p{x / (N - 1.0f) * 2 - 1, y / (N - 1.0f) * 2 - 1, z / (N - 1.0f) * 2 - 1}; float r = len(p); float *o = D.at(x, y, z); o[0] = o[1] = 0; if (r < 0.20f || r > 1.02f) continue;
    V w{fbm(p * 2.2f + V{3, 1, 7}, 4), fbm(p * 2.2f + V{-5, 9, 2}, 4), fbm(p * 2.2f + V{8, -3, 4}, 4)}; V q = p * 3.1f + w * 1.9f; V w2{fbm(q * 1.4f + V{1, 5, 3}, 3), fbm(q * 1.4f + V{7, -2, 6}, 3), fbm(q * 1.4f + V{-4, 3, 9}, 3)}; q = q + w2 * 0.75f;
    float rg = ridge(q, 6), fb = fbm(q * 0.8f + V{11, 4, -6}, 5), band = expf(-powf((dot(p, norm(V{0.35f, 0.80f, -0.49f})) / (r + 1e-3f) + 0.55f * w.x) * 1.45f, 2.0f)); /* a river of it across the sky */
    float dust = powf(ss(0.42f, 0.92f, rg * 1.00f + fb * 0.95f + 0.30f * band - 0.12f), 1.25f), gas = sat(0.30f + 0.9f * fb + 0.55f * band) * (0.35f + 0.65f * rg);
    /* every star has blown a bubble: empty inside, piled up at its wall */ for (auto &l : L) { V e = p - l.p; float k = len(e); if (k > l.r * 2.4f) continue; float R0 = l.r * (1.0f + 1.5f * w2.y + 1.1f * w.z + 0.5f * w2.x); R0 = std::max(R0, 0.25f * l.r); /* never a whole ring: most of the wall is open */ float open = ss(-0.02f, 0.30f, noise(e * (1.6f / l.r) + l.p * 31.0f)); float wall = expf(-powf((k - R0) / (0.17f * R0), 2.0f)) * open; float in = ss(0.62f * R0, 1.02f * R0, k); dust = dust * in + 0.55f * wall * ss(0.25f, 0.8f, rg); gas = gas * mix(0.45f, 1, in) + 0.40f * wall; }
    float e = ss(0.20f, 0.36f, r) * (1 - ss(0.88f, 1.0f, r)); o[0] = dust * e; o[1] = gas * e; }
  fprintf(stderr, "density\n");
  const int M = 120; Grid I(M, 3);
#pragma omp parallel for schedule(dynamic, 2)
  for (int z = 0; z < M; z++) for (int y = 0; y < M; y++) for (int x = 0; x < M; x++) { V p{x / (M - 1.0f) * 2 - 1, y / (M - 1.0f) * 2 - 1, z / (M - 1.0f) * 2 - 1}; float r = len(p); float *o = I.at(x, y, z); o[0] = o[1] = o[2] = 0; if (r > 1.05f || r < 0.15f) continue; for (auto &l : L) { V e = l.p - p; float k = len(e); if (k > 0.62f) continue; float tau = 0; const int S = 26; for (int i = 0; i < S; i++) { float g[2]; D.get(p + e * ((i + 0.5f) / S), g); tau += g[0]; } tau *= k / S * 17.0f; float f = expf(-tau) / (k * k + 0.0022f) * (1 - ss(0.40f, 0.62f, k)) * 0.0125f; o[0] += l.c.x * f; o[1] += l.c.y * f; o[2] += l.c.z * f; } }
  fprintf(stderr, "light\n");
  const int B = 12; std::vector<float> im(size_t(R) * R * 4);
#pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < R; j++) for (int i = 0; i < R; i++) { float u = ((i + 0.5f) - B) / (R - 2 * B) * 2 - 1, v = ((j + 0.5f) - B) / (R - 2 * B) * 2 - 1; /* past the border the octahedron folds over */ if (fabsf(u) > 1) { u = (u > 0 ? 2 : -2) - u; v = -v; } if (fabsf(v) > 1) { v = (v > 0 ? 2 : -2) - v; u = -u; }
    float nz = 1 - fabsf(u) - fabsf(v), nx = u, ny = v; if (nz < 0) { nx = (1 - fabsf(v)) * (u >= 0 ? 1.f : -1.f); ny = (1 - fabsf(u)) * (v >= 0 ? 1.f : -1.f); } V d = norm({nx, ny, nz}); V T{1, 1, 1}, C{0, 0, 0}; const int S = 230; float t0 = 0.20f, dt = 0.82f / S, t = t0 + dt * ((H(i, j, 5) >> 8) / 16777216.0f);
    for (int k = 0; k < S; k++, t += dt) { V p = d * t; /* detail finer than the grid */ V f = p * 46.0f; V e{noise(f), noise(f + V{17, 3, 9}), noise(f + V{-8, 21, 5})}; float g[2], l[3]; V pp = p + e * 0.0052f; D.get(pp, g); if (g[0] + g[1] < 0.004f) continue; I.get(p, l); float hf = 1 + 0.55f * noise(p * 95.0f) + 0.35f * noise(p * 190.0f); float rho = g[0] * hf, gas = g[1] * (0.65f + 0.35f * hf);
      float lum = l[0] * 0.3f + l[1] * 0.4f + l[2] * 0.3f; V sc = V{l[0] * 0.62f, l[1] * 0.60f, l[2] * 0.95f} * (rho * 21.0f); /* gas shines by itself where it is lit: violet, rose where it is strong */ float q = lum / (lum + 0.55f); V em = V{mix(0.16f, 0.85f, q), mix(0.10f, 0.22f, q), mix(0.75f, 0.62f, q)} * (gas * lum / (0.25f + powf(lum, 0.35f)) * 4.2f) + V{0.006f, 0.010f, 0.060f} * (gas * 0.8f) + V{0.006f, 0.006f, 0.022f} * rho;
      V S3 = (sc + em); C = C + T * S3 * dt; float k0 = rho * 21.0f + gas * 0.30f; T = T * V{expf(-k0 * dt * 0.80f), expf(-k0 * dt), expf(-k0 * dt * 1.22f)}; }
    float *o = &im[(size_t(j) * R + i) * 4]; o[0] = C.x; o[1] = C.y; o[2] = C.z; o[3] = (T.x + T.y + T.z) / 3; }
  FILE *f = fopen(out, "wb"); fwrite(im.data(), 4, im.size(), f); fclose(f); fprintf(stderr, "done\n"); return 0; }

// Shows the distance fields of src/realms/eye/face.ts without a GPU: a small GLSL dialect in C++, a sphere tracer, three lights.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <thread>
#include <vector>
namespace gl {
struct vec2 { float x, y; vec2() : x(0), y(0) {} explicit vec2(float a) : x(a), y(a) {} vec2(float a, float b) : x(a), y(b) {} };
struct vec3 { float x, y, z; vec3() : x(0), y(0), z(0) {} explicit vec3(float a) : x(a), y(a), z(a) {} vec3(float a, float b, float c) : x(a), y(b), z(c) {} };
struct vec4 { float x, y, z, w; vec4() : x(0), y(0), z(0), w(0) {} vec4(float a, float b, float c, float d) : x(a), y(b), z(c), w(d) {} };
#define OP(o) inline vec2 operator o(vec2 a, vec2 b) { return vec2(a.x o b.x, a.y o b.y); } inline vec2 operator o(vec2 a, float b) { return vec2(a.x o b, a.y o b); } inline vec2 operator o(float a, vec2 b) { return vec2(a o b.x, a o b.y); } inline vec3 operator o(vec3 a, vec3 b) { return vec3(a.x o b.x, a.y o b.y, a.z o b.z); } inline vec3 operator o(vec3 a, float b) { return vec3(a.x o b, a.y o b, a.z o b); } inline vec3 operator o(float a, vec3 b) { return vec3(a o b.x, a o b.y, a o b.z); }
OP(+) OP(-) OP(*) OP(/)
inline vec3 operator-(vec3 a) { return vec3(-a.x, -a.y, -a.z); } inline vec2 operator-(vec2 a) { return vec2(-a.x, -a.y); }
inline float min(float a, float b) { return a < b ? a : b; } inline float max(float a, float b) { return a > b ? a : b; } inline float abs(float a) { return a < 0 ? -a : a; }
inline float clamp(float a, float b, float c) { return min(max(a, b), c); } inline float mix(float a, float b, float t) { return a + (b - a) * t; } inline vec3 mix(vec3 a, vec3 b, float t) { return a + (b - a) * t; }
inline float dot(vec2 a, vec2 b) { return a.x * b.x + a.y * b.y; } inline float dot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; } inline float length(vec2 a) { return sqrtf(dot(a, a)); } inline float length(vec3 a) { return sqrtf(dot(a, a)); } inline vec3 normalize(vec3 a) { return a / max(length(a), 1e-9f); } inline vec3 cross(vec3 a, vec3 b) { return vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
inline float smoothstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); } inline float step(float e, float x) { return x < e ? 0.f : 1.f; } inline float fract(float x) { return x - floorf(x); } inline float sign(float x) { return x > 0 ? 1.f : x < 0 ? -1.f : 0.f; } inline float floor(float x) { return floorf(x); }
inline float sin(float x) { return sinf(x); } inline float cos(float x) { return cosf(x); } inline float exp(float x) { return expf(x); } inline float pow(float a, float b) { return powf(a, b); } inline float sqrt(float a) { return sqrtf(a); } inline float atan(float a, float b) { return atan2f(a, b); } inline float asin(float a) { return asinf(a); } inline float acos(float a) { return acosf(a); }
#define float float
static thread_local
#include "face.inc"
#include "hand.inc"
static uint32_t h3(int x, int y, int z) { uint32_t a = x * 73856093u ^ y * 19349663u ^ z * 83492791u; a = (a ^ (a >> 13)) * 1274126177u; return a ^ (a >> 16); }
static float vn(vec3 p) { int X = (int)floorf(p.x), Y = (int)floorf(p.y), Z = (int)floorf(p.z); float a = p.x - X, b = p.y - Y, c = p.z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); auto g = [&](int i, int j, int k) { return (h3(X + i, Y + j, Z + k) & 0xffff) / 65535.f; }; return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), a), mix(g(0, 1, 0), g(1, 1, 0), a), b), mix(mix(g(0, 0, 1), g(1, 0, 1), a), mix(g(0, 1, 1), g(1, 1, 1), a), b), c); }
static thread_local bool HAND = false;
static float map(vec3 p) { if (HAND) return fHand(p); vec4 n(0, 0, 0, 0); if (gWho > 0.5) { n.x = vn(p * 34.f); n.y = vn(p * vec3(60, 22, 60)); n.z = vn(p * 15.f) * 0.7f + vn(p * 33.f) * 0.3f; } return min(fHead(p, false), fWear(p, n)); }
}
using namespace gl;
int main(int argc, char** argv) {
  const char* out = argv[1]; int W = atoi(argv[2]), H = atoi(argv[3]); int nv = (argc - 4) / 5; std::vector<uint8_t> img(W * nv * H * 3);
  auto job = [&](int t0) { for (int y = t0; y < H; y += 2) for (int v = 0; v < nv; v++) { char** a = argv + 4 + v * 5; gWho = atof(a[0]); HAND = gWho > 8.5f; if (HAND) gWho = 0; gOpen = atof(a[1]); float yaw = atof(a[2]), pitch = atof(a[3]); int style = atoi(a[4]);
      vec3 ta = HAND ? vec3(0, 0.1f, 0.42f) : vec3(0, 0.36f, 0.05f); vec3 dir(sinf(yaw) * cosf(pitch), sinf(pitch), cosf(yaw) * cosf(pitch)); vec3 ro = ta + dir * (HAND ? 4.2f : 4.6f); vec3 f = normalize(ta - ro), r = normalize(cross(f, fabsf(f.y) > 0.97f ? vec3(0, 0, -1) : vec3(0, 1, 0))), u = cross(r, f);
      for (int x = 0; x < W; x++) { float sx = (x + 0.5f - W * 0.5f) / H * 2, sy = -(y + 0.5f - H * 0.5f) / H * 2; vec3 rd = normalize(f * 6.2f + r * sx + u * sy); float t = 2.6f; float d = 1; int i = 0; for (; i < 220; i++) { d = map(ro + rd * t); if (d < 0.0004f) break; t += d * 0.62f; if (t > 7.5f) break; } vec3 c(0.015f, 0.015f, 0.02f);
        if (t < 7.5f && i < 220) { vec3 p = ro + rd * t; float e = 0.0016f; vec3 n = normalize(vec3(map(p + vec3(e, 0, 0)) - map(p - vec3(e, 0, 0)), map(p + vec3(0, e, 0)) - map(p - vec3(0, e, 0)), map(p + vec3(0, 0, e)) - map(p - vec3(0, 0, e)))); float ao = 1; for (int k = 1; k <= 5; k++) { float h = 0.012f * k * k; ao -= max(h - map(p + n * h), 0) * 0.9f / (0.02f + h) * 0.32f; } ao = clamp(ao, 0, 1); vec3 L = normalize(r * -0.75f + u * 0.62f + f * -0.75f), L2 = normalize(r * 1.0f + u * 0.15f + f * 0.35f); float df = max(dot(n, L), 0), rim = max(dot(n, L2), 0); float sh = 1; for (float s = 0.02f; s < 0.9f;) { float h = map(p + L * s); sh = min(sh, 9 * h / s); if (sh < 0.01f) break; s += clamp(h, 0.012f, 0.1f); } sh = clamp(sh, 0, 1); vec3 hv = normalize(L - rd); float sp = powf(max(dot(n, hv), 0), 38); vec3 base(0.42f, 0.27f, 0.17f); 
          if (style == 1) { float th = atan(p.x, p.z + 0.0f); float g = th * 220.f / 6.2831853f; float w = 0.06f + 0.42f * df * sh * ao + 0.25f * rim * ao; float l = smoothstep(w, w - 0.12f, abs(fract(g) - 0.5f)); c = vec3(1.0f, 0.62f, 0.26f) * (l * (0.10f + 1.3f * df * sh * ao + 0.6f * rim * ao)) + vec3(0.02f, 0.014f, 0.012f) * ao + vec3(1, 0.9f, 0.8f) * sp * sh * 0.12f; }
          else c = base * (df * sh * 1.25f + rim * 0.30f + 0.17f * ao) * (0.35f + 0.65f * ao) + vec3(1, 0.95f, 0.9f) * sp * sh * 0.20f; }
        auto q = [](float v) { v = v / (1 + v * 0.35f); return (uint8_t)clamp(powf(max(v, 0), 1 / 2.2f) * 255.f, 0, 255); }; uint8_t* o = &img[(y * W * nv + v * W + x) * 3]; o[0] = q(c.x); o[1] = q(c.y); o[2] = q(c.z); } } };
  std::thread a(job, 0), b(job, 1); a.join(); b.join(); FILE* fo = fopen(out, "wb"); fprintf(fo, "P6 %d %d 255\n", W * nv, H); fwrite(img.data(), 1, img.size(), fo); fclose(fo); return 0;
}

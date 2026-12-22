// Her. A signed distance sculpture of an adult female Australopithecus afarensis (after AL 288-1: 1.05 m, long arms,
// funnel chest, broad flared pelvis, knees under the body, small braincase, no tail, bare face, palms and soles).
// Surface nets at a resolution that suits each part, skin weights, hair length and direction, occlusion.
//   g++ -O3 -march=native -o her her.cpp -lpthread && ./her ../../public/night/her.bin
// Metres, +Y up, she faces -Z, her right hand is +X. Rest pose: arms a little away from the body.
#include <cstdio>
#include <cmath>
#include <vector>
#include <cstdint>
#include <algorithm>
#include <functional>
#include <string>
using namespace std; typedef float F;
struct V { F x, y, z; V(F a = 0, F b = 0, F c = 0) : x(a), y(b), z(c) {} V operator+(V o) const { return {x + o.x, y + o.y, z + o.z}; } V operator-(V o) const { return {x - o.x, y - o.y, z - o.z}; } V operator*(F s) const { return {x * s, y * s, z * s}; } };
static F dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; } static F len(V a) { return sqrtf(dot(a, a)); } static V norm(V a) { F l = len(a); return a * (1.f / max(l, 1e-9f)); } static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static F clampf(F x, F a = 0, F b = 1) { return x < a ? a : x > b ? b : x; } static F sst(F a, F b, F x) { x = clampf((x - a) / (b - a)); return x * x * (3 - 2 * x); } static F mixf(F a, F b, F t) { return a + (b - a) * t; }
static F smin(F a, F b, F k) { F h = max(k - fabsf(a - b), 0.f) / k; return min(a, b) - h * h * h * k * (1.f / 6.f); } static F smax(F a, F b, F k) { return -smin(-a, -b, k); }
static F ell(V p, V c, V r) { V q = p - c; F k0 = len(V(q.x / r.x, q.y / r.y, q.z / r.z)), k1 = len(V(q.x / (r.x * r.x), q.y / (r.y * r.y), q.z / (r.z * r.z))); return k1 < 1e-6f ? -min(r.x, min(r.y, r.z)) : k0 * (k0 - 1) / k1; }
static F cap(V p, V a, V b, F ra, F rb) { V ab = b - a, ap = p - a; F t = clampf(dot(ap, ab) / dot(ab, ab)); return len(ap - ab * t) - mixf(ra, rb, t); }
/** capsule with an elliptical section: `w` is the axis that is squeezed by `s` */
static F capf(V p, V a, V b, F ra, F rb, V w, F s) { V ab = b - a, ap = p - a; F t = clampf(dot(ap, ab) / dot(ab, ab)); V e = ap - ab * t; F m = dot(e, w); e = e + w * (m * (1 / s - 1)); F l = len(e), r = mixf(ra, rb, t); return (l - r) * (l > 1e-6f ? min(1.f, len(ap - ab * t) / l) : s); }
static uint32_t hs(int x, int y, int z) { uint32_t h = x * 374761393u + y * 668265263u + z * 2147483647u; h = (h ^ (h >> 13)) * 1274126177u; return h ^ (h >> 16); } static F vn(V p) { int i = floorf(p.x), j = floorf(p.y), k = floorf(p.z); F u = p.x - i, v = p.y - j, w = p.z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); F s = 0; for (int a = 0; a < 8; a++) s += (hs(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2)) / 4294967296.f) * ((a & 1) ? u : 1 - u) * ((a & 2) ? v : 1 - v) * ((a & 4) ? w : 1 - w); return s * 2 - 1; }

// ------------------------------------------------------------------ skeleton (right side; the left is its mirror)
static const V S(.107f, .846f, .010f), E(.157f, .614f, .004f), W(.184f, .413f, -.036f); static const V HD = norm(V(.03f, -.965f, -.26f)); /* hand axis */
static const V PN = norm(V(-.985f, -.05f, .14f)); /* palm normal, towards the thigh */ static const V FZ = norm(cross(PN, HD) * -1.f); /* towards the thumb: forward */
static const V HIP(.068f, .555f, .006f), KN(.043f, .286f, -.014f), AN(.050f, .054f, .016f);
struct Fin { V b; F l[3]; F r; V d; F curl; }; /* metacarpal head, phalanges, radius, direction */
static Fin fin[5]; static V fj[5][4];
static void setupHand() {
  const F spread[5] = {0, .10f, .015f, -.075f, -.19f}, off[5] = {0, .0195f, .0065f, -.0065f, -.0185f}, mc[5] = {0, .064f, .066f, .062f, .055f}; const F L[5][3] = {{.030f, .025f, .0f}, {.031f, .019f, .0145f}, {.034f, .022f, .0155f}, {.032f, .021f, .015f}, {.025f, .015f, .013f}};
  for (int i = 1; i < 5; i++) { fin[i].b = W + HD * mc[i] + FZ * off[i] + PN * -.002f; fin[i].d = norm(HD + FZ * spread[i] + PN * .10f); fin[i].r = i == 4 ? .0060f : i == 1 ? .0068f : .0071f; fin[i].curl = .20f + .035f * i; for (int k = 0; k < 3; k++) fin[i].l[k] = L[i][k]; }
  fin[0].b = W + HD * .024f + FZ * .021f + PN * .006f; fin[0].d = norm(HD * .80f + FZ * .52f + PN * .30f); fin[0].r = .0078f; fin[0].curl = .16f; fin[0].l[0] = L[0][0]; fin[0].l[1] = L[0][1]; fin[0].l[2] = 0;
  for (int i = 0; i < 5; i++) { V p = fin[i].b, d = fin[i].d; fj[i][0] = p; int n = i ? 3 : 2; for (int k = 0; k < n; k++) { p = p + d * fin[i].l[k]; fj[i][k + 1] = p; V ax = norm(cross(d, PN)); d = norm(d * cosf(fin[i].curl) + cross(ax, d) * sinf(fin[i].curl)); } if (!i) fj[i][3] = fj[i][2]; }
}
static F sdHand(V p) {
  // palm: carpus, metacarpals as a gently cupped plate, thenar and hypothenar pads
  F d = capf(p, W - HD * .004f, W + HD * .022f, .0175f, .0190f, PN, .70f); for (int i = 1; i < 5; i++) { V a = W + HD * .014f + FZ * ((2.5f - i) * .0085f); d = smin(d, capf(p, a, fin[i].b, .0088f, .0080f, PN, .92f), .010f); }
  d = smin(d, ell(p, W + HD * .030f + FZ * .0125f + PN * .0085f, V(.0125f, .021f, .0125f)), .010f); d = smin(d, ell(p, W + HD * .034f - FZ * .0165f + PN * .006f, V(.0105f, .022f, .0095f)), .010f); d = smin(d, cap(p, W + HD * .012f + FZ * .012f + PN * .003f, fin[0].b, .0110f, .0098f), .010f);
  // web between the fingers
  for (int i = 1; i < 4; i++) d = smin(d, cap(p, fin[i].b, fin[i + 1].b, .0072f, .0072f), .006f);
  F f = 9; for (int i = 0; i < 5; i++) { int n = i ? 3 : 2; F g = 9; F r = fin[i].r; for (int k = 0; k < n; k++) { F r0 = r * (1 - .07f * k), r1 = r * (1 - .07f * (k + 1)); if (k == n - 1) r1 *= .93f; F c = cap(p, fj[i][k], fj[i][k + 1], r0, r1); /* the phalanx is waisted, the joint is not */ V ab = fj[i][k + 1] - fj[i][k]; F t = clampf(dot(p - fj[i][k], ab) / dot(ab, ab)); c += .0007f * sinf(t * 3.1416f) - .0005f; g = smin(g, c, .0035f); }
    // creases over the joints on the back, pads on the front, a nail
    for (int k = 1; k < n; k++) { V q = p - fj[i][k]; V ax = norm(fj[i][k + 1 > n ? n : k + 1] - fj[i][k - 1]); F u = dot(q, ax), back = -dot(q, PN); if (back > 0) for (int c = -1; c <= 1; c++) g += .00034f * expf(-powf((u - c * .0026f) / .00100f, 2)) * sst(.002f, .005f, back) * sst(.014f, .009f, len(q)); else g += .00045f * expf(-powf(u / .0012f, 2)) * sst(.014f, .009f, len(q)); }
    V tip = fj[i][n], pre = fj[i][n - 1]; V ax = norm(tip - pre); V bn = norm(PN - ax * dot(PN, ax)) * -1.f, sd = cross(ax, bn); V q = p - (tip + ax * .0002f); F u = dot(q, ax), v = dot(q, sd), h = dot(q, bn); F nr = r * .93f * .86f; V nq(u + .0030f, v, h - nr * .80f); g = smin(g, ell(nq, V(0, 0, 0), V(.0062f, nr * .80f, .0019f)), .0012f);
    f = i == 0 ? g : min(f, g); if (i == 0) d = smin(d, g, .008f); }
  F ff = 9; (void)ff; d = smin(d, f, .0045f); d += .00012f * vn(p * 300.f); return d;
}
static F sdArm(V p) {
  V ax = norm(E - S), fx = norm(W - E); F d = cap(p, S, E, .0300f, .0230f); /* deltoid, biceps, brachialis, triceps */
  d = smin(d, ell(p, S + V(.012f, -.012f, .002f), V(.0300f, .0460f, .0350f)), .030f); d = smin(d, cap(p, S + ax * .060f + V(.002f, 0, -.014f), S + ax * .170f + V(0, 0, -.013f), .0205f, .0165f), .022f); d = smin(d, cap(p, S + ax * .050f + V(.004f, 0, .017f), S + ax * .185f + V(.002f, 0, .015f), .0220f, .0150f), .022f);
  d = smin(d, ell(p, E + V(0, .002f, .012f), V(.0200f, .0220f, .0190f)), .016f); /* olecranon */ d = smin(d, cap(p, E, W, .0240f, .0150f), .018f); d = smin(d, cap(p, E - ax * .020f + V(.010f, 0, -.008f), E + fx * .110f + V(.007f, 0, -.004f), .0180f, .0115f), .018f); d = smin(d, cap(p, E + fx * .012f + V(-.010f, 0, .004f), E + fx * .110f + V(-.005f, 0, .004f), .0195f, .0110f), .018f); d = smin(d, ell(p, W + V(.004f, .006f, .010f), V(.0095f, .0110f, .0095f)), .010f); return d;
}
static F sdLeg(V p) {
  V tx = norm(KN - HIP), sx = norm(AN - KN); F d = cap(p, HIP + V(.004f, -.010f, 0), KN, .0520f, .0320f); d = smin(d, cap(p, HIP + tx * .045f + V(.010f, 0, -.022f), HIP + tx * .215f + V(.004f, 0, -.014f), .0390f, .0250f), .030f); /* quadriceps */ d = smin(d, cap(p, HIP + tx * .050f + V(-.004f, 0, .022f), HIP + tx * .225f + V(.002f, 0, .016f), .0390f, .0220f), .030f); /* hamstrings */ d = smin(d, cap(p, HIP + tx * .020f + V(-.030f, 0, .004f), HIP + tx * .150f + V(-.012f, 0, 0), .0300f, .0200f), .030f); /* adductors */
  d = smin(d, ell(p, KN + V(0, .003f, -.016f), V(.0230f, .0260f, .0190f)), .018f); d = smin(d, cap(p, KN, AN, .0300f, .0170f), .022f); d = smin(d, ell(p, KN + sx * .062f + V(-.007f, 0, .018f), V(.0205f, .0560f, .0215f)), .018f); d = smin(d, ell(p, KN + sx * .056f + V(.012f, 0, .017f), V(.0190f, .0500f, .0200f)), .016f); /* the two heads of the calf */ d = smin(d, cap(p, KN + sx * .10f + V(0, 0, .015f), AN + V(0, -.012f, .020f), .0145f, .0085f), .014f); /* Achilles */
  d += .0025f * expf(-powf((p.y - KN.y + .002f) / .007f, 2)) * sst(.004f, .02f, p.z - KN.z); /* fold behind the knee */ d = smin(d, ell(p, AN + V(-.015f, -.002f, -.002f), V(.0105f, .0125f, .0125f)), .010f); d = smin(d, ell(p, AN + V(.015f, -.008f, .002f), V(.0100f, .0125f, .0120f)), .010f); return d;
}
static F sdFoot(V p) {
  F g = p.y; V heel(.050f, .023f, .038f), mid(.056f, .026f, -.026f), ball(.058f, .0165f, -.074f); F d = ell(p, heel, V(.0215f, .0230f, .0250f)); d = smin(d, capf(p, AN + V(0, -.010f, -.004f), mid, .0220f, .0205f, V(0, 1, 0), 1.f), .020f); d = smin(d, capf(p, mid, ball, .0230f, .0250f, V(0, 1, 0), .62f), .018f); d = smin(d, capf(p, V(.066f, .015f, .020f), V(.074f, .013f, -.060f), .0135f, .0130f, V(0, 1, 0), .8f), .014f);
  // a big toe that still remembers branches
  const F tx[5] = {.0375f, .0530f, .0635f, .0730f, .0815f}, tz[5] = {-.106f, -.116f, -.113f, -.106f, -.096f}, tr[5] = {.0092f, .0068f, .0064f, .0060f, .0056f}; for (int i = 0; i < 5; i++) { V a(mixf(.0430f, .0720f, i / 4.f), .0145f, -.074f + .004f * i), m(mixf(a.x, tx[i], .55f), .0150f, mixf(a.z, tz[i], .55f)), b(tx[i], .0085f, tz[i]); F t = smin(cap(p, a, m, tr[i] * 1.12f, tr[i]), cap(p, m, b, tr[i], tr[i] * .92f), .004f); d = smin(d, t, .006f); }
  d = smax(d, -g + .0008f, .006f); d = smax(d, -ell(p, V(.036f, .000f, -.018f), V(.0150f, .0120f, .0340f)), .012f); return d;
}
static F sdHead(V p) {
  F ax = fabsf(p.x); V m(ax, p.y, p.z); F d = ell(p, V(0, .980f, .004f), V(.0490f, .0455f, .0610f)); /* braincase */ d = smin(d, ell(p, V(0, .956f, .040f), V(.0420f, .0330f, .0260f)), .022f); /* occiput */ d = smin(d, ell(m, V(.030f, .960f, .018f), V(.0240f, .0300f, .0350f)), .018f); /* temporal, mastoid */
  d = smin(d, ell(p, V(0, .944f, -.050f), V(.0390f, .0400f, .0330f)), .020f); /* face */ d = smin(d, ell(p, V(0, .929f, -.078f), V(.0275f, .0255f, .0250f)), .018f); /* muzzle */ d = smin(d, ell(p, V(0, .909f, -.052f), V(.0310f, .0150f, .0380f)), .014f); /* jaw */ d = smin(d, ell(m, V(.0350f, .951f, -.038f), V(.0140f, .0140f, .0230f)), .020f); /* zygomatic */
  d = smin(d, cap(m, V(.004f, .9825f, -.0615f), V(.0330f, .9790f, -.0480f), .0080f, .0068f), .016f); /* brow */ d = smax(d, -ell(m, V(.0172f, .9675f, -.0760f), V(.0125f, .0090f, .0110f)), .007f); d = smin(d, ell(m, V(.0165f, .9675f, -.0605f), V(.0096f, .0078f, .0086f)), .0020f); /* eyes */ d = smin(d, ell(p, V(0, .9500f, -.0840f), V(.0105f, .0070f, .0070f)), .006f); d = smax(d, -ell(m, V(.0050f, .9465f, -.0905f), V(.0030f, .0022f, .0030f)), .002f); d += .0016f * expf(-powf((p.y - .9225f + 3.f * p.x * p.x) / .0011f, 2)) * sst(-.080f, -.092f, p.z) * sst(.026f, .020f, ax); /* mouth */
  // ears: small, close to the skull
  V c(.0530f, .9640f, .0060f); V q = m - c; F yy = q.y, zz = q.z - .10f * q.y; F r = sqrtf(yy * yy / (.0205f * .0205f) + zz * zz / (.0140f * .0140f)); F shell = max(fabsf(q.x - .0035f - .35f * zz) - .0016f, (r - 1) * .014f); F rim = sqrtf(powf((r - .92f) * .0150f, 2) + powf(q.x - .0050f - .35f * zz, 2)) - .0026f; if (zz < -.008f) rim += .004f; d = smin(d, min(shell, rim), .0035f); return d;
}
static F sdTorso(V p) {
  F ax = fabsf(p.x); V m(ax, p.y, p.z); F d = ell(p, V(0, .705f, .006f), V(.1080f, .0700f, .0780f)); d = smin(d, ell(p, V(0, .762f, .012f), V(.1120f, .0720f, .0820f)), .040f); d = smin(d, ell(p, V(0, .822f, .014f), V(.0880f, .0560f, .0680f)), .040f); d = smin(d, ell(p, V(0, .866f, .014f), V(.0640f, .0330f, .0470f)), .034f); /* funnel chest */
  d = smin(d, ell(p, V(0, .655f, -.016f), V(.0980f, .0800f, .0800f)), .040f); /* belly */ d = smin(d, ell(p, V(0, .588f, .006f), V(.1080f, .0560f, .0700f)), .040f); d = smin(d, ell(m, V(.0780f, .608f, .002f), V(.0440f, .0340f, .0560f)), .044f); /* flared ilium */ d = smin(d, ell(m, V(.0540f, .553f, .038f), V(.0530f, .0520f, .0480f)), .024f); /* gluteus */
  d = smin(d, cap(m, V(.0260f, .610f, .054f), V(.0280f, .790f, .070f), .0200f, .0210f), .022f); /* erector spinae */ d = smin(d, ell(m, V(.0680f, .798f, .062f), V(.0400f, .0500f, .0210f)), .020f); /* scapula */ d = smin(d, cap(m, V(.0440f, .842f, .064f), V(.0930f, .853f, .036f), .0125f, .0130f), .020f); /* its spine */ d = smin(d, cap(m, V(.0920f, .790f, .030f), V(.0560f, .680f, .050f), .0270f, .0180f), .028f); /* latissimus */
  d = smin(d, cap(m, V(.0100f, .930f, .036f), V(.0960f, .860f, .020f), .0280f, .0200f), .028f); d = smin(d, cap(p, V(0, .930f, .040f), V(0, .760f, .070f), .0280f, .0140f), .026f); /* trapezius: she carries her shoulders high */ d = smin(d, ell(m, V(.0440f, .800f, -.044f), V(.0500f, .0400f, .0280f)), .026f); d = smin(d, cap(m, V(.0140f, .866f, -.030f), V(.0980f, .864f, .004f), .0080f, .0090f), .016f); /* clavicle */ d = smin(d, ell(m, V(.0420f, .772f, -.062f), V(.0300f, .0340f, .0200f)), .020f);
  d += .0050f * expf(-powf(p.x / .0085f, 2)) * sst(.02f, .05f, p.z) * sst(.60f, .66f, p.y) * (1 - sst(.84f, .90f, p.y)); /* the furrow of the spine */ d += .0012f * sinf((p.y + .22f * ax) * 260.f) * sst(.045f, .09f, ax) * sst(.69f, .73f, p.y) * (1 - sst(.79f, .82f, p.y)); /* ribs, barely */ F neck = smin(cap(p, V(0, .855f, .020f), V(0, .945f, .004f), .0440f, .0410f), ell(p, V(0, .915f, .030f), V(.0400f, .0420f, .0300f)), .020f); return smin(d, neck, .030f);
}
static F sdBody(V p) {
  V m(fabsf(p.x), p.y, p.z); F t = sdTorso(p); t = smin(t, sdHead(p), .016f); F l = smin(sdLeg(m), sdFoot(m), .012f); t = smin(t, l, mixf(.006f, .034f, sst(.47f, .54f, p.y))); F a = smin(sdArm(m), sdHand(m), .012f); return smin(t, a, mixf(.004f, .036f, sst(.755f, .82f, p.y)));
}
static V grad(V p, F e) { return norm(V(sdBody(p + V(e, 0, 0)) - sdBody(p - V(e, 0, 0)), sdBody(p + V(0, e, 0)) - sdBody(p - V(0, e, 0)), sdBody(p + V(0, 0, e)) - sdBody(p - V(0, 0, e)))); }

// ------------------------------------------------------------------ bones
struct Bone { const char *n; int p; V o, e; F r; int g; }; static vector<Bone> B; static V mir(V v) { return V(-v.x, v.y, v.z); }
static void setupBones() {
  auto add = [&](const char *n, int p, V o, V e, F r, int g) { B.push_back({n, p, o, e, r, g}); return (int)B.size() - 1; }; int root = add("pelvis", -1, V(0, .585f, .006f), V(0, .620f, .010f), .090f, 0), s1 = add("lumbar", root, V(0, .640f, .014f), V(0, .700f, .016f), .085f, 0), s2 = add("thorax", s1, V(0, .725f, .020f), V(0, .840f, .018f), .080f, 0), nk = add("neck", s2, V(0, .885f, .016f), V(0, .925f, .008f), .040f, 0); add("head", nk, V(0, .938f, .006f), V(0, .990f, -.010f), .045f, 0);
  for (int s = 0; s < 2; s++) { auto q = [&](V v) { return s ? mir(v) : v; }; int c = add(s ? "clavL" : "clavR", s2, q(V(.022f, .862f, .004f)), q(V(.100f, .850f, .014f)), .030f, 1 + s), u = add(s ? "uarmL" : "uarmR", c, q(S), q(E), .026f, 1 + s), f = add(s ? "farmL" : "farmR", u, q(E), q(W), .020f, 1 + s), h = add(s ? "handL" : "handR", f, q(W), q(W + HD * .058f), .016f, 1 + s); for (int i = 0; i < 5; i++) { int p = h, n = i ? 3 : 2; for (int k = 0; k < n; k++) p = add("f", p, q(fj[i][k]), q(fj[i][k + 1]), .0062f, 3 + s); } }
  for (int s = 0; s < 2; s++) { auto q = [&](V v) { return s ? mir(v) : v; }; int t = add(s ? "thighL" : "thighR", root, q(HIP), q(KN), .045f, 5 + s), k = add(s ? "shinL" : "shinR", t, q(KN), q(AN), .025f, 5 + s); add(s ? "footL" : "footR", k, q(AN), q(V(.058f, .016f, -.080f)), .022f, 5 + s); }
}
static F segd(V p, V a, V b) { V ab = b - a, ap = p - a; return len(ap - ab * clampf(dot(ap, ab) / dot(ab, ab))); }

struct Vert { V p, n; int b[4]; F w[4]; F hair, ao, bare; V dir; }; static vector<Vert> VX; static vector<uint32_t> IX;
/** which part owns a point: 0 body, 1 head, 2 right hand, 3 left hand, 4 feet */
static int region(V p) { if (p.y > .898f && fabsf(p.x) < .09f) return 1; V m(fabsf(p.x), p.y, p.z); if (dot(m - W, HD) > -.004f && len(m - W) < .19f && m.x > .13f) return p.x > 0 ? 2 : 3; if (p.y < .062f) return 4; return 0; }
static void nets(int reg, V lo, V hi, F h) {
  int nx = (hi.x - lo.x) / h + 1, ny = (hi.y - lo.y) / h + 1, nz = (hi.z - lo.z) / h + 1; vector<F> d((size_t)nx * ny * nz); auto id = [&](int i, int j, int k) { return ((size_t)k * ny + j) * nx + i; };
#pragma omp parallel for schedule(dynamic) num_threads(2)
  for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) d[id(i, j, k)] = sdBody(lo + V(i * h, j * h, k * h));
  vector<int> vi((size_t)nx * ny * nz, -1); for (int k = 0; k < nz - 1; k++) for (int j = 0; j < ny - 1; j++) for (int i = 0; i < nx - 1; i++) { F c[8]; int s = 0; for (int a = 0; a < 8; a++) { c[a] = d[id(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))]; s |= (c[a] < 0) << a; } if (!s || s == 255) continue; V q; int n = 0; static const int ed[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}}; for (auto &e : ed) if ((c[e[0]] < 0) != (c[e[1]] < 0)) { F t = c[e[0]] / (c[e[0]] - c[e[1]]); V a(e[0] & 1, e[0] >> 1 & 1, e[0] >> 2), b(e[1] & 1, e[1] >> 1 & 1, e[1] >> 2); q = q + a + (b - a) * t; n++; } q = lo + (V(i, j, k) + q * (1.f / n)) * h; int rg = region(q); bool near = rg == reg; if (!near) { for (int a = 0; a < 6 && !near; a++) { V o(a == 0 ? h : a == 1 ? -h : 0, a == 2 ? h : a == 3 ? -h : 0, a == 4 ? h : a == 5 ? -h : 0); near = region(q + o * 1.6f) == reg; } } if (!near) continue; Vert v; for (int it = 0; it < 3; it++) { V g = grad(q, h * .4f); q = q - g * (sdBody(q) * .8f); } v.p = q; vi[id(i, j, k)] = VX.size(); VX.push_back(v); }
  auto quad = [&](int a, int b, int c, int e, bool f) { if (a < 0 || b < 0 || c < 0 || e < 0) return; if (f) { IX.insert(IX.end(), {(uint32_t)a, (uint32_t)b, (uint32_t)c, (uint32_t)a, (uint32_t)c, (uint32_t)e}); } else { IX.insert(IX.end(), {(uint32_t)a, (uint32_t)c, (uint32_t)b, (uint32_t)a, (uint32_t)e, (uint32_t)c}); } };
  for (int k = 1; k < nz - 1; k++) for (int j = 1; j < ny - 1; j++) for (int i = 1; i < nx - 1; i++) { F a = d[id(i, j, k)]; if (i < nx - 2 && (a < 0) != (d[id(i + 1, j, k)] < 0)) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], a < 0); if (j < ny - 2 && (a < 0) != (d[id(i, j + 1, k)] < 0)) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], a < 0); if (k < nz - 2 && (a < 0) != (d[id(i, j, k + 1)] < 0)) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], a < 0); }
}
static void finish(Vert &v, F e) {
  v.n = grad(v.p, e); V p = v.p; V m(fabsf(p.x), p.y, p.z); F ao = 0, w = 0; for (int i = 1; i <= 6; i++) { F s = .006f * i * i * .55f; ao += clampf(sdBody(p + v.n * s) / s) / i; w += 1.f / i; } v.ao = ao / w;
  // skin: nearest bones, never across from arm to flank or thigh to hand
  int side = p.x >= 0 ? 0 : 1; F at = sdTorso(p), aa = smin(sdArm(m), sdHand(m), .01f), al = smin(sdLeg(m), sdFoot(m), .01f); F arm = sst(.030f, -.012f, aa - min(at, al)); if (p.y < .74f) arm = aa < min(at, al) ? 1 : 0; F leg = sst(.030f, -.030f, al - at) * sst(.600f, .520f, p.y); bool hand = dot(m - W, HD) > .010f && arm > .5f; vector<pair<F, int>> c; for (size_t i = 0; i < B.size(); i++) { int g = B[i].g; F k = 1; if (g == 0) k = (1 - arm) * (1 - leg * .96f); if (g == 1 || g == 2) k = g - 1 == side ? max(arm, (i % 1 == 0 && B[i].n[0] == 'c') ? .55f * sst(.76f, .84f, p.y) * sst(.03f, .09f, m.x) : 0.f) : 0; if (g == 3 || g == 4) k = (g - 3 == side && hand) ? 1 : 0; if (g >= 5) k = g - 5 == side ? leg : (fabsf(p.x) < .02f ? .4f * leg : 0); if (k <= .001f) continue; F r = segd(p, B[i].o, B[i].e) / B[i].r; F x = (g == 3 || g == 4) ? powf(max(r, .25f), -9.f) : powf(max(r, .35f), -5.f); c.push_back({x * k, (int)i}); }
  if (c.empty()) c.push_back({1, 0}); sort(c.rbegin(), c.rend()); F s = 0; for (int i = 0; i < 4; i++) { v.b[i] = i < (int)c.size() ? c[i].second : 0; v.w[i] = i < (int)c.size() ? c[i].first : 0; s += v.w[i]; } for (int i = 0; i < 4; i++) v.w[i] /= s;
  // hair: metres of length, and which way it lies
  F L = .020f; V d(0, -1, 0); bool ishand = dot(m - W, HD) > -.002f && arm > .5f; if (arm > .5f && !ishand) { F t = clampf((S.y - p.y) / (S.y - E.y)); L = mixf(.034f, .027f, t); if (p.y < E.y + .01f) { L = mixf(.030f, .018f, clampf((E.y - p.y) / .2f)); d = V(0, 1, .55f); /* towards the elbow, as in every ape */ } } else if (ishand) { F back = -dot(v.n, PN.x < 0 && side ? mir(PN) : PN); F u = dot(m - W, HD); L = back > .15f ? mixf(.013f, .0f, sst(.035f, .090f, u)) * sst(.15f, .6f, back) : 0; d = side ? mir(HD) : HD; } else if (p.y > .898f) { /* crown to nape */ d = V(p.x * 6, -.35f, 1); if (p.z > .02f) d = V(p.x * 2.5f, -1, .35f); F face = sst(-.028f, -.050f, p.z - (p.y - .985f) * .30f); L = mixf(p.y < .955f ? .030f : .021f, 0, face); if (fabsf(p.x) > .0525f && p.y < .988f && p.y > .940f && p.z > -.012f && p.z < .024f) L = 0; }
  else if (p.y > .60f) { F front = sst(.01f, -.045f, p.z); L = mixf(.030f, .012f, front) * mixf(.80f, 1.12f, sst(.66f, .84f, p.y)); d = V(p.x * 2.2f, -1, .20f); } else if (p.y > .06f) { F cleft = expf(-powf(p.x / .016f, 2)) * sst(.50f, .53f, p.y) * sst(.02f, .05f, p.z); L = mixf(.017f, .024f, sst(.30f, .56f, p.y)) * (1 - cleft); d = V(p.x * 1.2f, -1, .25f); } else L = p.y > .040f ? .008f : 0; v.hair = L; V t = d - v.n * dot(d, v.n); v.dir = norm(t); v.bare = clampf(1 - L / .010f);
}
int main(int argc, char **argv) {
  setupHand(); setupBones(); const char *out = argc > 1 ? argv[1] : "her.bin"; F q = argc > 2 ? atof(argv[2]) : 1; size_t a = 0; vector<F> eps; auto run = [&](int r, V lo, V hi, F h) { nets(r, lo, hi, h * q); eps.resize(VX.size(), h * q * .5f); fprintf(stderr, "region %d: %zu verts\n", r, VX.size() - a); a = VX.size(); };
  run(0, V(-.26f, .03f, -.13f), V(.26f, .93f, .13f), .0052f); run(1, V(-.085f, .885f, -.115f), V(.085f, 1.05f, .085f), .0026f); run(2, V(.132f, .235f, -.130f), V(.244f, .435f, .010f), .00110f); run(3, V(-.244f, .235f, -.130f), V(-.132f, .435f, .010f), .0021f); run(4, V(-.11f, -.004f, -.135f), V(.11f, .075f, .07f), .0030f);
#pragma omp parallel for schedule(dynamic, 256) num_threads(2)
  for (size_t i = 0; i < VX.size(); i++) finish(VX[i], eps[i]);
  F lo = 1e9, hi = -1e9; for (auto &v : VX) lo = min(lo, v.p.y), hi = max(hi, v.p.y); fprintf(stderr, "%zu verts, %zu tris, y %.3f..%.3f, %zu bones\n", VX.size(), IX.size() / 3, lo, hi, B.size());
  FILE *f = fopen(out, "wb"); uint32_t hd[4] = {0x5245484c, (uint32_t)VX.size(), (uint32_t)(IX.size()), (uint32_t)B.size()}; fwrite(hd, 4, 4, f); for (auto &b : B) { F o[4] = {(F)b.p, b.o.x, b.o.y, b.o.z}; fwrite(o, 4, 4, f); }
  auto s16 = [](F x) { return (int16_t)lroundf(clampf(x, -1, 1) * 32767); }; auto s8 = [](F x) { return (int8_t)lroundf(clampf(x, -1, 1) * 127); }; auto u8 = [](F x) { return (uint8_t)lroundf(clampf(x) * 255); };
  for (auto &v : VX) { int16_t o[4] = {s16(v.p.x / 1.2f), s16(v.p.y / 1.2f), s16(v.p.z / 1.2f), 0}; fwrite(o, 2, 4, f); } for (auto &v : VX) { int8_t o[4] = {s8(v.n.x), s8(v.n.y), s8(v.n.z), 0}; fwrite(o, 1, 4, f); } for (auto &v : VX) { uint8_t o[4]; for (int i = 0; i < 4; i++) o[i] = v.b[i]; fwrite(o, 1, 4, f); } for (auto &v : VX) { uint8_t o[4]; int s = 0; for (int i = 1; i < 4; i++) { o[i] = u8(v.w[i]); s += o[i]; } o[0] = 255 - min(255, s); fwrite(o, 1, 4, f); } for (auto &v : VX) { uint8_t o[4] = {u8(v.hair / .04f), u8(v.ao), u8(v.dir.x * .5f + .5f), u8(v.dir.y * .5f + .5f)}; fwrite(o, 1, 4, f); } for (auto &v : VX) { uint8_t o[4] = {u8(v.dir.z * .5f + .5f), u8(v.bare), 0, 0}; fwrite(o, 1, 4, f); }
  fwrite(IX.data(), 4, IX.size(), f); fclose(f); return 0;
}

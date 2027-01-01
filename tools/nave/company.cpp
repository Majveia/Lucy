/**
 * The company: the hooded dancers of the woken Nave.
 * Every dance is written as key poses with weight (hip, shoulder, heel), played by a skeleton with two bone reach. Over it falls real cloth: skirt,
 * two hanging sleeves, a hood that runs down into a long mantle. The cloth is simulated (small step XPBD with air drag, body, floor and cloth collisions)
 * until it has found the rhythm of the loop, then the loop is closed, decomposed into principal movements and packed.
 *
 *   g++ -O3 -march=native -ffast-math -std=c++20 -pthread tools/nave/company.cpp -o $NAVE_TMP/company
 *   nice -n 15 $NAVE_TMP/company public/nave/company.bin [preview.ppm]      (about a minute; gzip -9 the result: the loader reads both)
 *
 * File: 'NVC2', clips, vertices, frames, pieces; per piece material, offset, nu, nv, closed; per vertex freedom (0 lies on the body .. 255 flies free);
 * per clip: mean, components, coefficients, basis (zigzag varints of differences along the vertices).
 */
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <functional>
#include <string>
#include <thread>
#include <vector>
using namespace std;
typedef float F;
const F PI = 3.14159265f, DEG = PI / 180;
struct V3 { F x = 0, y = 0, z = 0; };
static V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V3 operator*(V3 a, F s) { return {a.x * s, a.y * s, a.z * s}; }
static V3 &operator+=(V3 &a, V3 b) { a = a + b; return a; }
static F dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static F len(V3 a) { return sqrtf(dot(a, a)); }
static V3 nrm(V3 a) { F l = len(a); return l > 1e-9f ? a * (1 / l) : V3{0, 1, 0}; }
static V3 mix(V3 a, V3 b, F t) { return a + (b - a) * t; }
static F mixf(F a, F b, F t) { return a + (b - a) * t; }
static F sat(F x) { return min(1.f, max(0.f, x)); }
static F ss(F a, F b, F x) { F t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
struct M3 { V3 x{1, 0, 0}, y{0, 1, 0}, z{0, 0, 1}; V3 operator*(V3 v) const { return x * v.x + y * v.y + z * v.z; } M3 operator*(const M3 &b) const { return {*this * b.x, *this * b.y, *this * b.z}; } };
static M3 Rx(F a) { F c = cosf(a), s = sinf(a); return {{1, 0, 0}, {0, c, s}, {0, -s, c}}; }  // + leans up towards +z (forwards)
static M3 Ry(F a) { F c = cosf(a), s = sinf(a); return {{c, 0, -s}, {0, 1, 0}, {s, 0, c}}; }  // + turns front towards +x
static M3 Rz(F a) { F c = cosf(a), s = sinf(a); return {{c, -s, 0}, {s, c, 0}, {0, 0, 1}}; }  // + leans up towards +x
static V3 rotAbout(V3 v, V3 k, F a) { F c = cosf(a), s = sinf(a); return v * c + cross(k, v) * s + k * (dot(k, v) * (1 - c)); }

// ------------------------------------------------------------------ poses. x right, y up, z where the figure looks. Angles in degrees
struct Arm { F raise, az, reach, pole, wrist, curl; };   // raise 0 hangs, 90 level, 180 up. az 0 out to the side, 90 forwards. pole 0 elbow low, 1 elbow high
struct Foot { F x, z, y, yaw, heel; };                   // where the ball of the foot stands, how high it is lifted, heel off the ground
struct Pose { F px, py, pz, yaw, pit, rol, cy, cp, cr, hy, hp, hr; Arm a[2]; Foot f[2]; };  // 0 left (-x), 1 right (+x)
const int NP = sizeof(Pose) / sizeof(F);
static Pose flip(const Pose &p) { Pose q = p; q.px = -p.px; q.yaw = -p.yaw; q.rol = -p.rol; q.cy = -p.cy; q.cr = -p.cr; q.hy = -p.hy; q.hr = -p.hr; q.a[0] = p.a[1]; q.a[1] = p.a[0]; q.f[0] = p.f[1]; q.f[1] = p.f[0]; for (auto &f : q.f) f.x = -f.x, f.yaw = -f.yaw; return q; }
struct Clip { const char *name; vector<Pose> k; F turns; F skirt, hem, mantle, wide; F bounce; int per; };  // per = keys per beat

static vector<Clip> clips() {
  vector<Clip> C;
  { // the offering: eight places, eight silhouettes. The long diagonal, folded over the drum, the diagonal again, closed over the heart, wings, the squat, the spire, the cross
    Pose a{.13f, .88f, .00f, -16, -5, 11, -18, -12, -14, 14, -24, 9, {{62, -16, .97f, .2f, 28, .30f}, {164, 22, 1.0f, .7f, 26, .06f}}, {{-.21f, .17f, 0, -28, 48}, {.15f, -.03f, 0, 22, 0}}};
    Pose b{-.02f, .69f, -.08f, -8, 24, -3, -8, 28, 4, 4, 20, 0, {{58, 64, .74f, .3f, 14, .34f}, {52, 74, .80f, .3f, 10, .30f}}, {{-.21f, .06f, 0, -30, 0}, {.20f, .00f, 0, 26, 14}}};
    Pose d{.05f, .87f, .00f, 12, 2, 6, -10, 8, -5, -10, 20, -4, {{56, 78, .50f, .3f, 34, .26f}, {60, 80, .52f, .3f, 34, .26f}}, {{-.12f, .08f, 0, -16, 34}, {.13f, -.01f, 0, 18, 0}}};
    Pose e{.02f, .90f, .06f, 4, -10, 2, 4, -26, 3, 6, -30, 4, {{50, -40, 1.0f, .2f, 34, .05f}, {58, -46, 1.0f, .2f, 34, .05f}}, {{-.13f, -.06f, 0, -16, 0}, {.14f, .16f, 0, 18, 30}}};
    Pose f{.05f, .53f, -.07f, -14, 20, 4, -14, 14, -6, 18, -10, 4, {{96, 26, .92f, .8f, 18, .16f}, {64, 58, .88f, .6f, 12, .24f}}, {{-.28f, .06f, 0, -42, 30}, {.27f, .04f, 0, 42, 12}}};
    Pose g{-.07f, .95f, .02f, 10, -5, -7, 8, -10, 9, -6, -24, -4, {{46, 66, .56f, .4f, 26, .30f}, {174, 40, 1.0f, .6f, 14, .05f}}, {{-.11f, -.01f, 0, -14, 30}, {.13f, .15f, .10f, 22, 52}}};
    Pose h{.10f, .82f, .01f, 18, 0, 8, 14, -6, -8, 26, -8, 4, {{96, -10, 1.0f, .5f, 26, .10f}, {88, -4, 1.0f, .5f, -18, .12f}}, {{-.26f, .06f, 0, -34, 22}, {.20f, -.02f, 0, 26, 0}}};
    C.push_back({"offering", {a, b, flip(a), d, e, f, g, h}, 0, .99f, 3.2f, 2.50f, .42f, .03f, 1}); }
  { // the turn: one palm takes, one palm gives. The skirt stands out like a bell and the mantle flies behind
    Pose a{.02f, .93f, .00f, 0, -2, 3, 0, -6, 5, 12, -8, 13, {{98, 4, .97f, .5f, -14, .20f}, {118, 12, .97f, .6f, 30, .12f}}, {{-.06f, .00f, 0, -10, 4}, {.13f, .06f, 0, 24, 30}}};
    Pose b{-.01f, .90f, .01f, 0, 0, -2, 0, -3, -2, 10, -4, 9, {{90, 14, .95f, .5f, -14, .22f}, {126, 18, .95f, .6f, 30, .14f}}, {{-.06f, .02f, .05f, -10, 24}, {.12f, .02f, 0, 24, 6}}};
    Pose c = a, d = b; c.a[1].raise = 150; c.a[1].az = 24; d.a[1].raise = 158; d.a[1].reach = .9f; c.cp = -12; d.cp = -10; c.hp = -18;
    C.push_back({"turn", {a, b, a, b, c, d, a, b}, 2, 1.00f, 4.6f, 2.20f, .45f, .02f, 1}); }
  { // the stamp: low, wide, on the drum. The knee comes up between the beats, the foot comes down on them, the elbows lead
    Pose a{.09f, .70f, .02f, -16, 17, 5, -20, 16, -8, 12, 2, 4, {{124, -22, .86f, 1.f, 8, .55f}, {52, 58, .82f, .9f, -8, .60f}}, {{-.30f, .08f, 0, -34, 26}, {.27f, .05f, 0, 34, 0}}};
    Pose b{.10f, .80f, -.02f, 6, 12, 9, 12, 8, -10, -4, -4, 6, {{92, 40, .70f, 1.f, 10, .55f}, {96, -30, .74f, 1.f, 10, .55f}}, {{-.17f, .30f, .40f, -20, 34}, {.20f, -.03f, 0, 34, 0}}};
    Pose c{.00f, .66f, -.06f, 0, 24, 0, 0, 26, 0, 0, 6, 0, {{78, -34, .92f, 1.f, 6, .4f}, {78, -34, .92f, 1.f, 6, .4f}}, {{-.33f, .06f, 0, -38, 0}, {.33f, .06f, 0, 38, 0}}};
    Pose d{.00f, .90f, .03f, 0, -2, 0, 0, -12, 0, 0, -18, 0, {{148, 16, .94f, .9f, 26, .2f}, {148, 16, .94f, .9f, 26, .2f}}, {{-.24f, .06f, 0, -30, 34}, {.24f, .06f, 0, 30, 34}}};
    vector<Pose> k; for (int i = 0; i < 6; i++) { k.push_back(i & 1 ? flip(a) : a); k.push_back(i & 1 ? flip(b) : b); } k.push_back(c); k.push_back(d); k.push_back(c); k.push_back(flip(b));
    C.push_back({"stamp", k, 0, .60f, 2.7f, 1.45f, .15f, .0f, 2}); }
  { // the lunge: the whole body one diagonal, then the bow is drawn, then over the top, low and twisted to the other side
    Pose a{.30f, .63f, .06f, 24, 6, 15, 10, -2, 17, 26, -16, 8, {{74, -30, 1.0f, .5f, 16, .16f}, {138, 16, 1.0f, .6f, 24, .05f}}, {{-.62f, -.12f, 0, -22, 30}, {.46f, .10f, 0, 48, 0}}};
    Pose b{.26f, .61f, .02f, 30, 4, 8, 22, -2, 4, 30, -6, 2, {{94, 34, .42f, 1.f, 8, .58f}, {92, 4, 1.0f, .5f, 20, .10f}}, {{-.62f, -.12f, 0, -22, 34}, {.46f, .10f, 0, 48, 0}}};
    Pose c{.00f, .92f, .00f, 6, -6, 2, 4, -16, 6, 8, -22, 4, {{104, -34, .96f, .5f, 26, .10f}, {170, 30, .98f, .8f, 18, .07f}}, {{-.17f, .10f, .16f, -18, 46}, {.14f, .00f, 0, 18, 16}}};
    Pose d{-.12f, .72f, -.03f, -28, 20, -6, -26, 18, -8, -16, 8, -4, {{60, -14, 1.0f, .5f, 20, .16f}, {54, 104, .92f, .6f, 12, .22f}}, {{-.36f, .08f, 0, -40, 0}, {.30f, -.05f, 0, 16, 40}}};
    C.push_back({"lunge", {a, b, c, d, flip(a), flip(b), flip(c), flip(d)}, 0, .97f, 3.5f, 2.55f, .42f, .0f, 1}); }
  { // the way round: how the rings move. A step on every beat, the hip goes with it, the shoulders against it, the arms low like oars; a clap, an opening, a hand to the hood
    Pose a{.10f, .83f, .02f, -24, 6, 9, 30, 6, -11, -6, 0, 5, {{40, -64, .94f, .5f, 14, .34f}, {62, 70, .86f, .5f, 12, .26f}}, {{-.13f, .24f, .15f, -12, 40}, {.12f, -.03f, 0, 14, 0}}};
    Pose b{.11f, .75f, .01f, -28, 12, 10, 34, 12, -13, 14, 2, 4, {{54, -58, 1.0f, .6f, 20, .22f}, {96, 52, .92f, .7f, 22, .14f}}, {{-.18f, .26f, .05f, -18, 34}, {.15f, -.04f, 0, 18, 0}}};
    Pose c{.00f, .76f, -.04f, 0, 18, 0, 0, 16, 0, 0, 4, 0, {{76, 82, .70f, .9f, 26, .14f}, {76, 82, .70f, .9f, 26, .14f}}, {{-.19f, .04f, 0, -26, 0}, {.19f, .04f, 0, 26, 0}}};
    Pose d{.04f, .93f, .03f, -8, -6, 5, -6, -14, -6, 12, -18, 6, {{66, 8, .98f, .3f, 40, .08f}, {112, 0, .98f, .4f, 36, .08f}}, {{-.15f, .13f, 0, -20, 44}, {.12f, -.02f, 0, 16, 0}}};
    Pose e{.14f, .84f, .00f, -14, 2, 13, -6, 0, -17, 22, 4, 12, {{34, -10, .62f, 1.f, -20, .50f}, {126, 58, .56f, 1.f, 30, .24f}}, {{-.24f, .10f, 0, -34, 40}, {.14f, -.03f, 0, 20, 0}}};
    C.push_back({"round", {a, flip(a), b, flip(b), c, d, e, flip(e)}, 0, .97f, 3.0f, 2.0f, .22f, .025f, 1}); }
  { // the prayer: hands closed over the heart, before the face, a spire, wide open; then down on the heels, the palms on the lit floor, curled up, one hand leading out of it
    Pose a{.03f, .89f, .00f, -4, 4, 3, -2, 8, -3, 4, 22, 2, {{54, 80, .48f, .3f, 36, .22f}, {54, 80, .48f, .3f, 36, .22f}}, {{-.12f, .06f, 0, -14, 22}, {.12f, .00f, 0, 14, 0}}};
    Pose b{-.03f, .91f, .01f, 4, 0, -3, 2, -8, 3, -6, -10, -2, {{104, 78, .56f, .4f, 26, .14f}, {108, 78, .58f, .4f, 26, .14f}}, {{-.12f, .03f, 0, -14, 0}, {.12f, .06f, 0, 14, 26}}};
    Pose c{.00f, .97f, .03f, 0, -7, 0, 0, -18, 0, 0, -28, 0, {{170, 46, 1.0f, .7f, 14, .06f}, {166, 46, 1.0f, .7f, 14, .06f}}, {{-.10f, .05f, 0, -12, 46}, {.10f, -.03f, 0, 12, 46}}};
    Pose d{.04f, .90f, .02f, -10, -4, 5, -10, -16, -5, -12, -22, 4, {{118, -12, 1.0f, .4f, 36, .06f}, {126, -8, 1.0f, .4f, 36, .06f}}, {{-.18f, .10f, 0, -24, 34}, {.15f, -.03f, 0, 20, 0}}};
    Pose e{.00f, .62f, -.06f, 0, 12, 0, 0, 2, 0, 0, -12, 0, {{76, 8, 1.0f, .5f, 26, .10f}, {76, 8, 1.0f, .5f, 26, .10f}}, {{-.25f, .06f, 0, -38, 20}, {.25f, .02f, 0, 38, 20}}};
    Pose f{.02f, .40f, -.10f, -6, 30, 2, -6, 24, 0, 6, 0, 0, {{66, 62, 1.0f, .5f, 34, .05f}, {58, 66, 1.0f, .5f, 34, .05f}}, {{-.24f, .10f, 0, -36, 46}, {.23f, .02f, 0, 36, 50}}};
    Pose g{-.02f, .44f, -.07f, 8, 26, -2, 6, 30, 2, -6, 34, 0, {{54, 82, .50f, .3f, 30, .34f}, {54, 82, .50f, .3f, 30, .34f}}, {{-.20f, .05f, 0, -30, 42}, {.21f, .03f, 0, 30, 48}}};
    Pose h{.08f, .72f, .00f, -18, 8, 7, -16, -4, -8, 12, -18, 6, {{52, 76, .54f, .3f, 24, .26f}, {130, 40, .98f, .6f, 26, .07f}}, {{-.24f, .12f, 0, -32, 40}, {.18f, -.02f, 0, 26, 0}}};
    C.push_back({"prayer", {a, b, c, d, e, f, g, h}, 0, .99f, 3.3f, 2.40f, .42f, .0f, 1}); }
  { // the shoulders: the feet stand, the hands rest on the hips, the chest is thrown out and drawn in twice a beat; down to one side, up again, then one arm lets go and sweeps the floor of the light
    const Arm L{15, 34, .67f, 1.f, -24, .42f}; const Foot l{-.19f, .05f, 0, -24, 0}, r{.19f, .01f, 0, 24, 0};
    Pose a{.03f, .86f, .01f, -5, -3, 3, -9, -24, -5, 10, -14, -7, {L, L}, {l, {.20f, .04f, 0, 26, 24}}};
    Pose b{.01f, .83f, -.02f, 3, 9, -1, 8, 24, 4, -6, 6, 5, {L, L}, {l, r}};
    Pose c{.13f, .69f, -.02f, 16, 8, 10, 12, -20, 7, 14, -16, 8, {L, L}, {{-.29f, .07f, 0, -34, 28}, {.25f, .01f, 0, 32, 0}}};
    Pose d{.14f, .66f, -.05f, 20, 20, 9, 20, 24, 6, 6, 10, 2, {L, L}, {{-.29f, .07f, 0, -34, 30}, {.25f, .01f, 0, 32, 0}}};
    Pose e{-.07f, .84f, .00f, -14, 2, -7, -20, -18, -8, 20, -16, -6, {L, {98, -6, 1.0f, .5f, 24, .08f}}, {{-.17f, .01f, 0, -22, 0}, {.25f, .12f, 0, 30, 36}}};
    Pose g{-.05f, .80f, .00f, 10, 12, -4, 16, 18, 4, 4, 0, 2, {L, {62, 62, .98f, .5f, 20, .10f}}, {{-.17f, .01f, 0, -22, 0}, {.22f, .14f, 0, 26, 30}}};
    C.push_back({"shoulders", {a, b, flip(a), b, c, d, c, d, a, b, flip(a), b, e, g, flip(e), flip(g)}, 0, .84f, 2.9f, 1.55f, .34f, .02f, 2}); }
  { // the ring of arms: both hands meet over the head and the body sways under them like a bell; the ring opens, comes down, closes in a clap, goes to one side, to the other, and up on the toes
    const Arm O{158, 134, .88f, 1.f, 6, .22f};
    Pose a{.15f, .86f, .00f, -8, -2, 15, -6, -6, -19, 10, -8, -10, {O, O}, {{-.25f, .05f, 0, -28, 40}, {.15f, -.01f, 0, 18, 0}}};
    Pose c{.00f, .95f, .03f, 0, -8, 0, 0, -22, 0, 0, -28, 0, {{122, 6, 1.0f, .5f, 30, .06f}, {122, 6, 1.0f, .5f, 30, .06f}}, {{-.13f, .10f, 0, -18, 36}, {.13f, -.03f, 0, 18, 20}}};
    Pose d{.02f, .73f, -.06f, -10, 18, 2, -14, 20, -3, 10, 6, 2, {{70, 102, .70f, .8f, 8, .10f}, {70, 102, .70f, .8f, 8, .10f}}, {{-.23f, .06f, 0, -34, 0}, {.22f, .02f, 0, 32, 16}}};
    Pose e{.11f, .84f, .01f, 20, 2, 9, 32, -6, 9, 14, -14, 6, {{126, 118, .84f, .8f, 6, .10f}, {122, 48, .92f, .7f, 6, .10f}}, {{-.28f, .06f, 0, -30, 44}, {.17f, .01f, 0, 30, 0}}};
    Pose g{.00f, .66f, -.05f, 0, 8, 0, 0, -6, 0, 0, -12, 0, {O, O}, {{-.30f, .05f, 0, -42, 22}, {.30f, .05f, 0, 42, 22}}};
    Pose h{.02f, .99f, .02f, 6, -4, 2, 6, -12, 2, 4, -24, 0, {{172, 120, 1.0f, .8f, 4, .08f}, {172, 120, 1.0f, .8f, 4, .08f}}, {{-.09f, .05f, 0, -12, 54}, {.09f, .00f, 0, 12, 54}}};
    C.push_back({"ring", {a, flip(a), c, d, e, flip(e), g, h}, 0, .97f, 3.4f, 2.10f, .36f, .02f, 1}); }
  { // the leap: down on one beat, in the air on the next. Like a spear, arms close; then with open wings; then one knee drawn up and the hand at the light
    Pose a{.00f, .72f, -.06f, 0, 16, 0, 0, 14, 0, 0, -6, 0, {{38, -46, .96f, .5f, 20, .26f}, {38, -46, .96f, .5f, 20, .26f}}, {{-.13f, .05f, 0, -14, 30}, {.13f, .02f, 0, 14, 30}}};
    Pose b{.00f, 1.30f, .03f, 4, -4, 0, 4, -10, 0, 0, -14, 0, {{26, 22, 1.0f, .3f, 10, .10f}, {26, 22, 1.0f, .3f, 10, .10f}}, {{-.07f, -.02f, .36f, -8, 62}, {.07f, .00f, .34f, 8, 62}}};
    Pose d{.02f, 1.27f, .03f, -12, -8, 4, -14, -20, 4, 8, -26, 2, {{128, -4, 1.0f, .6f, 30, .05f}, {122, -10, 1.0f, .6f, 30, .05f}}, {{-.15f, -.14f, .42f, -12, 70}, {.14f, .10f, .33f, 16, 56}}};
    Pose e{-.03f, 1.28f, .02f, 14, -4, -4, 18, -12, -6, -8, -26, 0, {{62, -24, .96f, .5f, 20, .14f}, {172, 30, 1.0f, .7f, 12, .05f}}, {{-.10f, -.08f, .32f, -12, 64}, {.13f, .24f, .66f, 14, 40}}};
    Pose c = a; c.px = .05f; c.yaw = -14; c.cy = -14; c.f[0] = {-.19f, .09f, 0, -24, 34}; c.f[1] = {.15f, -.02f, 0, 18, 12}; c.a[0] = {58, 40, .9f, .5f, 14, .24f};
    C.push_back({"leap", {a, b, a, d, c, e, flip(c), flip(e)}, 0, .90f, 3.1f, 1.90f, .38f, .0f, 1}); }
  return C;
}
/** the pose at a beat: hits on the beat, rests on it for a moment, then swings on. Hands and head follow a little later than the hips */
static Pose at(const Clip &c, F beat) {
  auto part = [&](F b) { int n = c.k.size(); F u = b * c.per; u -= floorf(u / n) * n; int i = (int)floorf(u) % n; F t = u - floorf(u); t = c.per > 1 ? ss(0, 1, t) * .5f + t * .5f : mixf(ss(.10f, 1.f, t), t, .35f); Pose r; const F *P0 = (F *)&c.k[(i + n - 1) % n], *P1 = (F *)&c.k[i], *P2 = (F *)&c.k[(i + 1) % n], *P3 = (F *)&c.k[(i + 2) % n]; F *R = (F *)&r; for (int j = 0; j < NP; j++) { F m1 = (P2[j] - P0[j]) * .30f, m2 = (P3[j] - P1[j]) * .30f, t2 = t * t, t3 = t2 * t; R[j] = (2 * t3 - 3 * t2 + 1) * P1[j] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * P2[j] + (t3 - t2) * m2; } return r; };
  Pose p = part(beat), q = part(beat - .13f), h = part(beat - .09f), w = part(beat - .22f); p.a[0] = q.a[0]; p.a[1] = q.a[1]; for (int i = 0; i < 2; i++) p.a[i].wrist = w.a[i].wrist + 26 * (q.a[i].raise - w.a[i].raise) / 40.f; p.hy = h.hy; p.hp = h.hp; p.hr = h.hr; p.cp = part(beat - .05f).cp; p.py -= c.bounce * (.5f + .5f * cosf(2 * PI * beat));
  for (auto &f : p.f) { f.y = max(0.f, f.y); f.heel = max(0.f, f.heel); } return p;
}
struct Cap { V3 a, b; F ra, rb; };
struct Skel { V3 pel, waist, chest, neck, head, sh[2], el[2], wr[2], hip[2], kn[2], an[2], ball[2], toe[2], heel[2]; M3 P, C, H, hand[2], foot[2]; F curl[2]; vector<Cap> cap; };
static V3 reach(V3 a, V3 &e, F l1, F l2, V3 pole) { V3 d = e - a; F L = len(d), m = (l1 + l2) * .998f; if (L > m) { d = d * (m / L); e = a + d; L = m; } V3 u = d * (1 / max(L, 1e-4f)); F x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = sqrtf(max(0.f, l1 * l1 - x * x)); pole = nrm(pole - u * dot(pole, u)); return a + u * x + pole * h; }
static Skel solve(Pose p, F spin) {
  Skel s; const F TH = .435f, SH = .425f; const M3 T = Ry(spin * DEG), B = T;
  for (int it = 0; it < 4; it++) {
    s.pel = T * V3{p.px, p.py, p.pz}; s.P = T * Ry(p.yaw * DEG) * Rz(p.rol * DEG) * Rx(p.pit * DEG); F worst = 0;
    for (int i = 0; i < 2; i++) { int m = i ? 1 : -1; const Foot &f = p.f[i]; V3 b = B * V3{f.x, 0, f.z}; b.y = f.y + .022f; M3 fy = B * Ry(f.yaw * DEG); F h = f.heel * DEG; V3 fw = fy.z, up{0, 1, 0}; V3 k = fw * (-cosf(h)) + up * sinf(h), n = up * cosf(h) + fw * sinf(h); s.ball[i] = b; s.heel[i] = b + k * .165f + n * .012f; s.an[i] = b + k * .125f + n * .068f; V3 tw = fw * cosf(h * .25f) + up * (f.y > .02f ? -sinf(h * .5f) : 0.f); s.toe[i] = b + tw * .068f - up * .004f; s.foot[i] = {nrm(cross(n, k * -1.f)), n, k * -1.f}; s.hip[i] = s.pel + s.P * V3{m * .092f, -.05f, 0}; F over = len(s.hip[i] - s.an[i]) - (TH + SH) * .992f; if (over > worst && f.y < .03f) worst = over; }
    if (worst <= 0) break; p.py -= worst * 1.06f;
  }
  for (int i = 0; i < 2; i++) { int m = i ? 1 : -1; V3 e = s.an[i]; s.kn[i] = reach(s.hip[i], e, TH, SH, s.foot[i].z + s.P.z * .5f + s.P.x * (m * .38f)); s.an[i] = e; }
  s.C = s.P * Ry(p.cy * DEG) * Rz(p.cr * DEG) * Rx(p.cp * DEG); s.waist = s.pel + s.P.y * .15f; s.chest = s.waist + nrm(s.P.y + s.C.y) * .06f + s.C.y * .15f; s.neck = s.chest + s.C.y * .165f - s.C.z * .012f; s.H = s.C * Ry(p.hy * DEG) * Rz(p.hr * DEG) * Rx(p.hp * DEG); s.head = s.neck + nrm(s.C.y + s.H.y) * .085f + s.H.y * .072f + s.H.z * .018f;
  for (int i = 0; i < 2; i++) {
    int m = i ? 1 : -1; const Arm &a = p.a[i]; F th = a.raise * DEG, az = a.az * DEG; F lift = ss(60, 165, a.raise); V3 d{m * sinf(th) * cosf(az), -cosf(th), sinf(th) * sinf(az)}; s.sh[i] = s.chest + s.C * V3{m * (.172f - .030f * lift), .098f + .055f * lift, -.012f + .02f * d.z};
    V3 e = s.sh[i] + s.C * d * ((.285f + .255f) * min(a.reach, 1.f)); V3 pole = s.C * V3{m * mixf(.45f, 1.f, a.pole), mixf(-.7f, .25f, a.pole), mixf(-.5f, -.45f, a.pole)}; s.el[i] = reach(s.sh[i], e, .285f, .255f, pole); s.wr[i] = e;
    V3 u = nrm(s.wr[i] - s.el[i]); V3 pn = s.C.z * .8f + s.C.y * (a.raise < 105 ? -.75f : .15f); pn = nrm(pn - u * dot(pn, u)); F w = a.wrist * DEG; V3 hd = nrm(u * cosf(w) - pn * sinf(w)), hn = nrm(pn * cosf(w) + u * sinf(w)); s.hand[i] = {nrm(cross(hd, hn)) * (F)m, hd, hn}; s.curl[i] = a.curl;
  }
  auto &c = s.cap; auto put = [&](V3 a, V3 b, F ra, F rb) { c.push_back({a, b, ra, rb}); };
  put(s.hip[0] - s.P.z * .02f, s.hip[1] - s.P.z * .02f, .122f, .122f); put(s.pel, s.waist, .118f, .112f); put(s.waist, s.chest, .112f, .122f); put(s.chest + s.C * V3{-.075f, .02f, 0}, s.chest + s.C * V3{.075f, .02f, 0}, .124f, .124f); for (int i = 0; i < 2; i++) put(s.chest + s.C.y * .10f, s.sh[i], .078f, .064f); put(s.neck, s.head - s.H.y * .04f, .060f, .062f); put(s.head - s.H.y * .035f, s.head + s.H * V3{0, .032f, -.012f}, .100f, .110f);
  for (int i = 0; i < 2; i++) { put(s.sh[i], s.el[i], .056f, .046f); put(s.el[i], s.wr[i], .046f, .034f); put(s.wr[i], s.wr[i] + s.hand[i].y * .15f, .036f, .026f); put(s.hip[i], s.kn[i], .096f, .066f); put(s.kn[i], s.an[i], .064f, .044f); put(s.heel[i], s.toe[i], .042f, .036f); }
  return s;
}

// ------------------------------------------------------------------ pieces: everything is a grid
enum Mat { SKIN = 0, BODICE = 1, SKIRT = 2, SLEEVE = 3, MANTLE = 4, HEAD = 5 };
struct Piece { int mat, off, nu, nv, closed; };
static vector<Piece> PC; static int NV_ALL = 0, NCLOTH = 0;
static int piece(int mat, int nu, int nv, int closed) { PC.push_back({mat, NV_ALL, nu, nv, closed}); NV_ALL += nu * nv; return (int)PC.size() - 1; }
static void layout() { piece(SKIRT, 80, 29, 1); piece(SLEEVE, 17, 21, 0); piece(SLEEVE, 17, 21, 0); piece(MANTLE, 41, 65, 0); NCLOTH = NV_ALL;
  piece(BODICE, 16, 13, 1); for (int i = 0; i < 2; i++) piece(BODICE, 10, 13, 1); for (int i = 0; i < 2; i++) piece(SKIN, 10, 17, 1); for (int i = 0; i < 2; i++) piece(SKIN, 8, 9, 1); piece(HEAD, 24, 21, 1); for (int i = 0; i < 2; i++) { piece(SKIN, 8, 5, 1); for (int f = 0; f < 5; f++) piece(SKIN, 6, 5, 1); } }
/** a limb: rings along a line, each an ellipse. fr(t) gives centre, side axis, front axis, radii */
struct Ring { V3 c, a, b; F ra, rb; };
static void tube(vector<V3> &X, int id, const function<Ring(F, int)> &fr) { const Piece &p = PC[id]; for (int j = 0; j < p.nv; j++) { Ring r = fr(F(j) / (p.nv - 1), j); for (int i = 0; i < p.nu; i++) { F a = 2 * PI * i / p.nu; X[p.off + j * p.nu + i] = r.c + r.a * (cosf(a) * r.ra) + r.b * (sinf(a) * r.rb); } } }
static F prof(F t, initializer_list<F> v) { int n = v.size(); F u = t * (n - 1); int i = min(n - 2, (int)u); F f = u - i; f = f * f * (3 - 2 * f); const F *d = v.begin(); return mixf(d[i], d[i + 1], f); }
static V3 bez(V3 a, V3 b, V3 c, F t) { return mix(mix(a, b, t), mix(b, c, t), t); }
static void body(vector<V3> &X, const Skel &s) {
  int id = 4;
  tube(X, id++, [&](F t, int) { V3 lo = s.pel - s.P.y * .10f, hi = s.neck + s.C.y * .02f; V3 c = bez(lo, s.waist + s.P.y * .02f, hi, t); M3 A = s.P, B = s.C; V3 a = nrm(mix(A.x, B.x, ss(.15f, .75f, t))), z = nrm(mix(A.z, B.z, ss(.15f, .75f, t))); return Ring{c, a, z, prof(t, {.02f, .150f, .150f, .122f, .125f, .150f, .165f, .158f, .070f, .052f}), prof(t, {.02f, .112f, .115f, .094f, .098f, .114f, .116f, .098f, .062f, .050f})}; });
  for (int i = 0; i < 2; i++) { int m = i ? 1 : -1; tube(X, id++, [&](F t, int) { V3 k = s.chest + s.C * V3{m * .075f, .088f, -.008f}; V3 c = t < .12f ? mix(k, s.sh[i], t / .12f) : t < .56f ? mix(s.sh[i], s.el[i], (t - .12f) / .44f) : mix(s.el[i], s.wr[i], (t - .56f) / .44f); F bend = exp(-powf((t - .56f) * 14, 2)) * .012f; V3 u1 = nrm(s.el[i] - s.sh[i]), u2 = nrm(s.wr[i] - s.el[i]); V3 u = nrm(mix(u1, u2, ss(.48f, .64f, t))); c += nrm(u1 - u2) * bend * len(u1 - u2); V3 r = s.hand[i].x; V3 a = nrm(r - u * dot(r, u)), b = cross(u, a); return Ring{c, a, b, prof(t, {.050f, .064f, .056f, .048f, .044f, .045f, .040f, .033f, .029f}), prof(t, {.050f, .062f, .054f, .046f, .042f, .044f, .036f, .028f, .023f})}; }); }
  for (int i = 0; i < 2; i++) { tube(X, id++, [&](F t, int) { V3 c = t < .5f ? mix(s.hip[i], s.kn[i], t * 2) : mix(s.kn[i], s.an[i], t * 2 - 1); V3 u1 = nrm(s.kn[i] - s.hip[i]), u2 = nrm(s.an[i] - s.kn[i]), u = nrm(mix(u1, u2, ss(.42f, .58f, t))); V3 f = nrm(u1 - u2 + s.foot[i].z * .02f); c += f * (exp(-powf((t - .5f) * 13, 2)) * .02f * len(u1 - u2)); V3 z = s.foot[i].z + s.P.z; z = nrm(z - u * dot(z, u)); V3 a = nrm(cross(u, z)); c += z * (-.016f * exp(-powf((t - .68f) * 7, 2))); return Ring{c, a, z, prof(t, {.090f, .088f, .076f, .062f, .054f, .056f, .052f, .038f, .034f}), prof(t, {.092f, .090f, .078f, .064f, .056f, .062f, .056f, .040f, .038f})}; }); }
  for (int i = 0; i < 2; i++) { tube(X, id++, [&](F t, int j) { M3 f = s.foot[i]; V3 sole = t < .62f ? mix(s.heel[i], s.ball[i], t / .62f) : mix(s.ball[i], s.toe[i], (t - .62f) / .38f); V3 n = t < .62f ? f.y : V3{0, 1, 0}; F h = prof(t, {.020f, .040f, .046f, .036f, .026f, .020f, .016f, .012f, .004f}), w = prof(t, {.016f, .030f, .031f, .033f, .040f, .045f, .043f, .034f, .010f}); (void)j; return Ring{sole + n * (h - .020f), f.x, n, w, h}; }); }
  { const Piece &p = PC[id++]; /* skull, brow, sockets, nose, cheekbones, lips, chin: only the edge of the light will ever find them */
    auto bump = [](F x, F c, F w) { return expf(-powf((x - c) / w, 2)); };
    for (int j = 0; j < p.nv; j++) for (int i = 0; i < p.nu; i++) { F y = -cosf(PI * j / (p.nv - 1)), r = sqrtf(max(0.f, 1 - y * y)), ph = 2 * PI * i / p.nu - PI / 2; if (ph > PI) ph -= 2 * PI; F a = ph - .45f * sinf(ph), sd = sinf(a), f = cosf(a), as = fabsf(sd); V3 c = s.head + s.H.y * (y * .128f) + s.H.z * (.012f * (1 - y) * .5f + (y < -.2f ? .010f : 0)); V3 v = c + s.H.x * (sd * (.004f + r * (y < 0 ? mixf(.086f, .066f, sat(-y * 1.1f)) : .088f))) + s.H.z * (f * (.004f + r * (y < 0 ? .096f : .106f)));
      if (f > .25f) { F q = .008f * bump(y, .17f, .10f) * bump(sd, 0, .62f) - .013f * bump(y, .02f, .12f) * bump(as, .36f, .17f) + (y > -.30f && y < .16f ? .027f * sat((.16f - y) / .40f) * sat((y + .30f) / .07f) : 0.f) * bump(sd, 0, .15f) + .005f * bump(y, -.12f, .12f) * bump(as, .56f, .16f) + .010f * bump(y, -.42f, .055f) * bump(sd, 0, .24f) + .009f * bump(y, -.55f, .055f) * bump(sd, 0, .20f) - .005f * bump(y, -.66f, .06f) * bump(sd, 0, .26f) + .012f * bump(y, -.82f, .11f) * bump(sd, 0, .30f); v += s.H.z * (q * ss(.25f, .5f, f)); }
      X[p.off + j * p.nu + i] = v; } }
  for (int i = 0; i < 2; i++) {
    M3 h = s.hand[i]; V3 d = h.y, n = h.z, sd = h.x * -1.f; // sd = side of the thumb
    if (dot(cross(d, n), sd) == 0) sd = cross(d, n); F k = s.curl[i]; V3 w = s.wr[i];
    tube(X, id++, [&](F t, int) { return Ring{w + d * (t * .098f - .008f) - n * (.004f * sinf(t * PI)), h.x, n, prof(t, {.026f, .030f, .038f, .041f, .036f}), prof(t, {.021f, .017f, .016f, .014f, .010f})}; });
    for (int f = 0; f < 5; f++) { V3 r, q; F L; F spread = (.46f - .34f * min(k, 1.f)); if (f < 4) { F o = 1.5f - f; r = w + d * (.086f - .004f * o * o) + sd * (o * .0195f); q = rotAbout(d, n, 0); q = nrm(d + sd * (o * spread * .62f)); L = (const F[]){.084f, .095f, .088f, .070f}[f]; } else { r = w + d * .022f + sd * .026f; q = nrm(d * .62f + sd * .80f + n * .25f); L = .070f; }
      F c1 = (f == 4 ? .25f : .55f) * (k + .02f + .13f * abs(1.2f - f)), c2 = (f == 4 ? .4f : 1.1f) * (k + .10f), c3 = .7f * (k + .08f); V3 ax = nrm(cross(q, n)); V3 q1 = rotAbout(q, ax, c1), q2 = rotAbout(q, ax, c1 + c2), q3 = rotAbout(q, ax, c1 + c2 + c3); V3 P[5] = {r, r + q1 * (L * .46f), r + q1 * (L * .46f) + q2 * (L * .30f), r + q1 * (L * .46f) + q2 * (L * .30f) + q3 * (L * .20f), r + q1 * (L * .46f) + q2 * (L * .30f) + q3 * (L * .25f)}; V3 D[5] = {q1, nrm(q1 + q2), nrm(q2 + q3), q3, q3}; const F R[5] = {.0098f, .0092f, .0082f, .0070f, .0022f}; F g = f == 4 ? 1.12f : 1; tube(X, id++, [&](F, int j) { V3 a = nrm(cross(D[j], n)); return Ring{P[j], a, cross(a, D[j]), R[j] * g, R[j] * g * .92f}; }); }
  }
}

// ------------------------------------------------------------------ cloth
struct Con { int a, b; F l, w; };  // w: compliance
struct Sim {
  Clip c; vector<V3> x, q, v, n, pin; vector<F> im, th, den, area; vector<Con> con; vector<int> pc, gi, gj; vector<vector<V3>> frames;
  int id(int p, int i, int j) const { const Piece &P = PC[p]; if (P.closed) i = (i + P.nu) % P.nu; return P.off + j * P.nu + i; }
  void link(int a, int b, F l, F w) { con.push_back({a, b, l, w}); }
  void grid(int p, const function<F(F, F)> &lu, const function<F(F, F)> &lv, F soft, F bend) { const Piece &P = PC[p]; auto U = [&](F i) { return i / (P.closed ? P.nu : P.nu - 1); }; auto W = [&](F j) { return j / (P.nv - 1); };
    for (int col = 0; col < 2; col++) for (int j = 0; j < P.nv; j++) for (int i = col; i < (P.closed ? P.nu : P.nu - 1); i += 2) link(id(p, i, j), id(p, i + 1, j), lu(U(i + .5f), W(j)), 0);
    for (int col = 0; col < 2; col++) for (int j = col; j + 1 < P.nv; j += 2) for (int i = 0; i < P.nu; i++) link(id(p, i, j), id(p, i, j + 1), lv(U(i), W(j + .5f)), 0);
    for (int j = 0; j + 1 < P.nv; j++) for (int i = 0; i < (P.closed ? P.nu : P.nu - 1); i++) { F a = lu(U(i + .5f), W(j + .5f)), b = lv(U(i + .5f), W(j + .5f)), d = sqrtf(a * a + b * b); link(id(p, i, j), id(p, i + 1, j + 1), d, soft); link(id(p, i + 1, j), id(p, i, j + 1), d, soft); }
    for (int j = 0; j < P.nv; j++) for (int i = 0; i < (P.closed ? P.nu : P.nu - 2); i++) link(id(p, i, j), id(p, i + 2, j), 2 * lu(U(i + 1), W(j)), bend); for (int j = 0; j + 2 < P.nv; j++) for (int i = 0; i < P.nu; i++) link(id(p, i, j), id(p, i, j + 2), 2 * lv(U(i), W(j + 1)), bend); }
  static V3 hoodRim(const Skel &s, F u) { F a = (u - .5f) * 2 * 152 * DEG; F r = 1 + .10f * expf(-powf(a * 1.4f, 2)); return s.head + s.H * V3{sinf(a) * .113f, cosf(a) * .139f * r + .002f, .080f - .026f * fabsf(sinf(a * .5f))}; }
  static V3 armAt(const Skel &s, int m, F t) { return t < .5f ? mix(s.sh[m], s.el[m], t * 2) : mix(s.el[m], s.wr[m], t * 2 - 1); }
  void targets(const Skel &s, vector<V3> &t) const {
    { const Piece &P = PC[0]; for (int j = 0; j < 2; j++) for (int i = 0; i < P.nu; i++) { F a = 2 * PI * i / P.nu; t[id(0, i, j)] = s.pel + s.P * V3{cosf(a) * (.138f + .010f * j), .120f - .034f * j, sinf(a) * (.110f + .010f * j)}; } }
    for (int m = 0; m < 2; m++) { const Piece &P = PC[1 + m]; for (int i = 0; i < P.nu; i++) t[id(1 + m, i, 0)] = armAt(s, m, mixf(.06f, .93f, F(i) / (P.nu - 1))); }
    { const Piece &P = PC[3]; for (int i = 0; i < P.nu; i++) { F u = F(i) / (P.nu - 1); t[id(3, i, 0)] = hoodRim(s, u); if (abs(i - P.nu / 2) <= 5) { /* a pin at the crown: whatever the body does, the hood stays on the head */ F dx = (i - P.nu / 2) * .0145f, c = sqrtf(1 - dx * dx / (.137f * .137f)); t[id(3, i, 5)] = s.head + s.H * V3{dx, .137f * .70f * c, -.012f - .137f * .71f * c}; } } for (int m = 0; m < 2; m++) for (int j = 10; j < 12; j++) t[id(3, m ? P.nu - 1 : 0, j)] = s.chest + s.C * V3{(m ? 1 : -1) * (.098f + .012f * (j - 10)), .126f - .022f * (j - 10), .098f + .010f * (j - 10)}; }
  }
  void init(const Skel &s) {
    int N = NCLOTH; x.assign(N, {}); v.assign(N, {}); n.assign(N, {0, 1, 0}); im.assign(N, 1); th.assign(N, .012f); den.assign(N, .15f); pc.assign(N, 0); gi.assign(N, 0); gj.assign(N, 0); for (int p = 0; p < 4; p++) for (int j = 0; j < PC[p].nv; j++) for (int i = 0; i < PC[p].nu; i++) { int k = id(p, i, j); pc[k] = p; gi[k] = i; gj[k] = j; }
    // skirt: a cone of cloth, belted at the waist
    { F L = c.skirt, C1 = c.hem; const Piece &P = PC[0]; auto R = [=](F t) { return mixf(.80f, C1, t * (.65f + .35f * t)); }; grid(0, [=](F, F t) { return R(t) / P.nu; }, [=](F, F) { return L / (P.nv - 1); }, 2e-6f, 3e-3f); for (int j = 0; j < P.nv; j++) for (int i = 0; i < P.nu; i++) { F a = 2 * PI * i / P.nu, t = F(j) / (P.nv - 1), r = mixf(.13f, .46f, t) + .015f * sinf(a * 9 + j * .3f) * t; int k = id(0, i, j); x[k] = s.pel + V3{cosf(a) * r, .12f - t * L * .9f, sinf(a) * r}; th[k] = .013f; den[k] = .17f; if (j < 2) im[k] = 0; } }
    // sleeves: a curtain from the shoulder to the wrist, longest at the hand
    for (int m = 0; m < 2; m++) { const Piece &P = PC[1 + m]; auto Lv = [](F u) { return mixf(.20f, .56f, ss(0, 1, u)); }; grid(1 + m, [=](F, F t) { return .525f * mixf(1.f, 1.28f, t) / (P.nu - 1); }, [=](F u, F) { return Lv(u) / (P.nv - 1); }, 2e-6f, 4e-3f); for (int j = 0; j < P.nv; j++) for (int i = 0; i < P.nu; i++) { F u = F(i) / (P.nu - 1), t = F(j) / (P.nv - 1); int k = id(1 + m, i, j); x[k] = armAt(s, m, mixf(.06f, .93f, u)) + V3{0, -t * Lv(u), -.03f * t + .01f * sinf(i * 1.3f) * t}; th[k] = .015f; den[k] = .085f; if (j == 0) im[k] = 0; } }
    // the mantle: a hood deep enough to hide a face, a clasp on the breast, then down the back to the ground and beyond it
    { const Piece &P = PC[3]; F L = c.mantle; const F wide = c.wide; auto Wd = [wide](F t) { return mixf(.61f, .52f, ss(.02f, .16f, t)) + .55f * wide * ss(.16f, .80f, t); }; /* a veil, not a blanket: the back, the waist and the arms stay readable */ grid(3, [=](F, F t) { return Wd(t) / (P.nu - 1); }, [=](F u, F t) { F e = fabsf(2 * u - 1); return L / (P.nv - 1) * mixf(1.f, .72f, e * e * ss(.0f, .2f, .2f - t * .8f) + 0.f) * mixf(1.f, .82f, e * e * ss(.3f, 1.f, t)); }, 2e-6f, 3e-3f);
      for (int j = 0; j < P.nv; j++) for (int i = 0; i < P.nu; i++) { F u = F(i) / (P.nu - 1), t = F(j) / (P.nv - 1), arc = t * L, a = (u - .5f) * 2; V3 p; F hood = .42f; V3 rim = hoodRim(s, u); if (arc < hood) { F f = arc / hood, ph = f * 125 * DEG; F side = sinf(a * 152 * DEG * mixf(1, .62f, f)), top = cosf(a * 152 * DEG * mixf(1, .62f, f)); V3 back = s.head + s.H * V3{side * .165f, (top * .5f + .5f) * .165f * cosf(ph) - .14f * f, -.02f - .165f * sinf(ph)}; p = mix(rim, back, ss(0, .35f, f)); } else { F f = (arc - hood) / (L - hood); F w = mixf(.19f, .19f + .16f * wide, sat(f * 2)); F an = a * mixf(80, 66, f) * DEG; p = s.neck + V3{sinf(an) * w, .02f - (arc - hood), -cosf(an) * mixf(.19f, .30f, f) - .02f}; if (p.y < .03f) { p.z -= (.03f - p.y); p.y = .03f + .004f * (i % 3); } } int k = id(3, i, j); x[k] = p; th[k] = .024f; den[k] = .075f; if (j == 0 || (j == 5 && abs(i - P.nu / 2) <= 5) || ((i == 0 || i == P.nu - 1) && (j == 10 || j == 11))) im[k] = 0; } }
    q = x; pin = x; targets(s, pin); for (int i = 0; i < N; i++) if (im[i] == 0) x[i] = q[i] = pin[i];
  }
  void normals() { for (int p = 0; p < 4; p++) { const Piece &P = PC[p]; for (int j = 0; j < P.nv; j++) for (int i = 0; i < P.nu; i++) { int i0 = P.closed ? i - 1 : max(0, i - 1), i1 = P.closed ? i + 1 : min(P.nu - 1, i + 1), j0 = max(0, j - 1), j1 = min(P.nv - 1, j + 1); n[id(p, i, j)] = nrm(cross(x[id(p, i1, j)] - x[id(p, i0, j)], x[id(p, i, j1)] - x[id(p, i, j0)])); } } }
  void selfHit(const F D) { static thread_local vector<int> head, next; const int H = 1 << 15; head.assign(H, -1); next.assign(NCLOTH, -1); auto key = [&](int a, int b, int c) { return ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) & (H - 1); }; auto cell = [&](F f) { return (int)floorf(f / D); }; for (int i = 0; i < NCLOTH; i++) { int h = key(cell(x[i].x), cell(x[i].y), cell(x[i].z));
      int a = cell(x[i].x), b = cell(x[i].y), c_ = cell(x[i].z); for (int u = -1; u < 2; u++) for (int w = -1; w < 2; w++) for (int t = -1; t < 2; t++) for (int j = head[key(a + u, b + w, c_ + t)]; j >= 0; j = next[j]) { if (im[i] + im[j] == 0) continue; if (pc[i] == pc[j]) { int di = abs(gi[i] - gi[j]); if (PC[pc[i]].closed) di = min(di, PC[pc[i]].nu - di); if (di + abs(gj[i] - gj[j]) < 3) continue; } V3 d = x[i] - x[j]; F l2 = dot(d, d); if (l2 >= D * D || l2 < 1e-12f) continue; F l = sqrtf(l2); V3 g = d * ((D - l) / l * .5f / (im[i] + im[j])); x[i] += g * im[i]; x[j] = x[j] - g * im[j]; V3 vi = x[i] - q[i], vj = x[j] - q[j], av = (vi + vj) * .5f; q[i] += (vi - av) * .25f; q[j] += (vj - av) * .25f; } next[i] = head[h]; head[h] = i; } }
  void step(const Skel &s0, const Skel &s1, F dt, int sub, F time) {
    vector<V3> p0(NCLOTH), p1(NCLOTH); targets(s0, p0); targets(s1, p1); normals(); F h = dt / sub; int nc = s1.cap.size();
    for (int k = 0; k < sub; k++) {
      F f0 = F(k) / sub, f1 = F(k + 1) / sub; V3 wind{.22f * sinf(time * 1.9f + .4f), 0, .30f * sinf(time * 1.3f)};
      for (int i = 0; i < NCLOTH; i++) { q[i] = x[i]; if (im[i] == 0) { x[i] = mix(p0[i], p1[i], f1); continue; } V3 r = wind - v[i]; F vn = dot(r, n[i]); F drag = .72f / den[i] * fabsf(vn); drag = min(drag, .35f / h); v[i] += (n[i] * (vn * drag) + r * .22f + V3{0, -9.81f, 0}) * h; x[i] += v[i] * h; }
      for (auto &e : con) { F w = im[e.a] + im[e.b]; if (w == 0) continue; V3 d = x[e.a] - x[e.b]; F l = len(d); if (l < 1e-7f) continue; F C = l - e.l; if (e.w > 1e-3f && C > 0) continue; /* bending only resists folding */ F lam = C / (w + e.w / (h * h) * 1e-3f) / l; V3 g = d * lam; x[e.a] = x[e.a] - g * im[e.a]; x[e.b] += g * im[e.b]; }
      if (k % 2 == 0) selfHit(.024f);
      for (int c_ = 0; c_ < nc; c_++) { Cap A = s0.cap[c_], B = s1.cap[c_]; V3 a0 = mix(A.a, B.a, f0), b0 = mix(A.b, B.b, f0), a1 = mix(A.a, B.a, f1), b1 = mix(A.b, B.b, f1), ab = b1 - a1; F L2 = max(dot(ab, ab), 1e-8f), rm = max(B.ra, B.rb) + .03f; V3 mid = (a1 + b1) * .5f; F far_ = sqrtf(L2) * .5f + rm; bool arm = c_ >= 8 && (c_ - 8) % 6 < 3; int side = arm ? (c_ - 8) / 6 : -1;
        for (int i = 0; i < NCLOTH; i++) { if (im[i] == 0) continue; V3 m = x[i] - mid; if (dot(m, m) > far_ * far_) continue; if (arm && (pc[i] == 0 || (pc[i] == 1 + side && gj[i] < 3))) continue; /* the skirt never catches on a hand */ F t = sat(dot(x[i] - a1, ab) / L2); V3 c1 = a1 + ab * t, d = x[i] - c1; F r = mixf(B.ra, B.rb, t) + th[i], l2 = dot(d, d); if (l2 >= r * r || l2 < 1e-10f) continue; F l = sqrtf(l2); V3 nn = d * (1 / l); x[i] = c1 + nn * r; V3 mv = (c1 - mix(a0, b0, t)), rel = x[i] - q[i] - mv; V3 tg = rel - nn * dot(rel, nn); F tl = len(tg), mu = .32f * (r - l); x[i] = x[i] - tg * (tl > 1e-8f ? min(1.f, mu / tl) : 0); } }
      for (int i = 0; i < NCLOTH; i++) { if (im[i] == 0) { v[i] = {}; continue; } if (x[i].y < .012f) { F pen = .012f - x[i].y; x[i].y = .012f; V3 d = x[i] - q[i]; d.y = 0; F l = len(d); x[i] = x[i] - d * (l > 1e-8f ? min(1.f, (.5f * pen + .0002f) / l) : 0); } v[i] = (x[i] - q[i]) * (1 / h); F s_ = len(v[i]); if (s_ > 9) v[i] = v[i] * (9 / s_); }
    }
  }
};
const int FR = 64, SUBF = 4; const F BPM = 118;
static Skel skelAt(const Clip &c, F beat, F blend) { Pose p = at(c, beat); if (blend < 1) { Pose r{0, .93f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, {{34, 0, .97f, .3f, 0, .3f}, {34, 0, .97f, .3f, 0, .3f}}, {{-.13f, .03f, 0, -14, 0}, {.13f, .03f, 0, 14, 0}}}; F *a = (F *)&p, *b = (F *)&r; for (int i = 0; i < NP; i++) a[i] = mixf(b[i], a[i], blend); } return solve(p, c.turns * 360 * beat / 8 * blend); }


struct Baked { vector<vector<V3>> f; vector<F> freedom; };
static void run(const Clip &c, Baked &o) {
  const int LOOP = FR * SUBF, WARM = LOOP * 3; const F dt = 8 * 60 / BPM / LOOP; Sim S; S.c = c; Skel prev = skelAt(c, 0, 0); S.init(prev); vector<vector<V3>> A(2 * FR); if (WARM == 0) A[0] = S.x;
  for (int f = 0; f < WARM + 2 * LOOP; f++) { int r = f - WARM; if (r >= 0 && r % SUBF == 0) A[r / SUBF] = S.x; Skel cur = skelAt(c, F(f + 1) * 8 / LOOP, ss(30, 230, f)); S.step(prev, cur, dt, 16, f * dt); prev = cur; }
  o.f.assign(FR, vector<V3>(NV_ALL)); o.freedom.assign(NV_ALL, 0);
  for (int k = 0; k < FR; k++) { Skel s = skelAt(c, F(k) * 8 / FR, 1); body(o.f[k], s); F w = ss(.70f, 1.f, F(k) / FR); for (int i = 0; i < NCLOTH; i++) { o.f[k][i] = mix(A[FR + k][i], A[k][i], w); F d = 1; for (auto &q : s.cap) { V3 ab = q.b - q.a; F t = sat(dot(o.f[k][i] - q.a, ab) / max(dot(ab, ab), 1e-8f)); d = min(d, len(o.f[k][i] - q.a - ab * t) - mixf(q.ra, q.rb, t)); } o.freedom[i] += sat((d - .02f) / .30f) / FR; } }
}
static void put8(vector<uint8_t> &o, int v) { uint32_t z = (uint32_t(v) << 1) ^ uint32_t(v >> 31); while (z >= 128) { o.push_back(z & 127 | 128); z >>= 7; } o.push_back(z); }
template <class T> static void raw(vector<uint8_t> &o, const T *p, size_t n) { const uint8_t *b = (const uint8_t *)p; o.insert(o.end(), b, b + n * sizeof(T)); }
/** principal movements of a clip: eigenvectors of the frames' inner products (cyclic Jacobi), every basis rounded to the same step in metres */
static void pack(const Clip &c, const Baked &b, vector<uint8_t> &o) {
  const int V = NV_ALL, N = 3 * V; const F Q = .0034f; vector<F> mean(N, 0); vector<vector<F>> D(FR, vector<F>(N)); for (int f = 0; f < FR; f++) for (int i = 0; i < N; i++) { D[f][i] = ((const F *)b.f[f].data())[i]; mean[i] += D[f][i] / FR; } for (auto &d : D) for (int i = 0; i < N; i++) d[i] -= mean[i];
  vector<vector<double>> G(FR, vector<double>(FR)), U(FR, vector<double>(FR, 0)); for (int i = 0; i < FR; i++) { U[i][i] = 1; for (int j = 0; j <= i; j++) { double s = 0; for (int k = 0; k < N; k++) s += double(D[i][k]) * D[j][k]; G[i][j] = G[j][i] = s; } }
  for (int sw = 0; sw < 30; sw++) for (int p = 0; p < FR; p++) for (int q = p + 1; q < FR; q++) { double a = G[p][q]; if (fabs(a) < 1e-14) continue; double th = (G[q][q] - G[p][p]) / (2 * a), t = (th >= 0 ? 1 : -1) / (fabs(th) + sqrt(th * th + 1)), cs = 1 / sqrt(t * t + 1), sn = t * cs; for (int k = 0; k < FR; k++) { double x = G[k][p], y = G[k][q]; G[k][p] = cs * x - sn * y; G[k][q] = sn * x + cs * y; } for (int k = 0; k < FR; k++) { double x = G[p][k], y = G[q][k]; G[p][k] = cs * x - sn * y; G[q][k] = sn * x + cs * y; } for (int k = 0; k < FR; k++) { double x = U[k][p], y = U[k][q]; U[k][p] = cs * x - sn * y; U[k][q] = sn * x + cs * y; } }
  vector<int> ord(FR); for (int i = 0; i < FR; i++) ord[i] = i; sort(ord.begin(), ord.end(), [&](int a, int b) { return G[a][a] > G[b][b]; });
  vector<int16_t> M(N); for (int i = 0; i < N; i++) M[i] = (int16_t)lrintf(mean[i] * 8192); vector<F> co; vector<uint8_t> st; int K = 0; vector<vector<F>> R(FR, vector<F>(N, 0));
  for (int k = 0; k < FR; k++) { int e = ord[k]; if (G[e][e] < 1e-9) break; F cm = 0; for (int f = 0; f < FR; f++) cm = max(cm, (F)fabs(U[f][e])); vector<F> B(N, 0); for (int f = 0; f < FR; f++) for (int i = 0; i < N; i++) B[i] += (F)U[f][e] * D[f][i]; F mx = 0; for (auto &x : B) { x *= cm; mx = max(mx, fabsf(x)); } if (mx < .007f || k >= 44) break; vector<uint8_t> bytes; for (int a = 0; a < 3; a++) { int last = 0; for (int v = 0; v < V; v++) { F q = v < NCLOTH ? Q : Q / 4; if (v == NCLOTH) last = 0; int z = (int)lrintf(B[v * 3 + a] / q); put8(bytes, z - last); last = z; F w = z * q; for (int f = 0; f < FR; f++) R[f][v * 3 + a] += w * (F)(U[f][e] / cm); } } st.insert(st.end(), bytes.begin(), bytes.end()); for (int f = 0; f < FR; f++) co.push_back((F)(U[f][e] / cm)); K++; }
  double er = 0, eb = 0; for (int f = 0; f < FR; f++) for (int i = 0; i < N; i++) { double d = R[f][i] - D[f][i]; (i < 3 * NCLOTH ? er : eb) += d * d; } F q[2] = {Q, Q / 4}; int32_t h[2] = {K, (int)st.size()}; raw(o, q, 2); raw(o, h, 2); raw(o, M.data(), N); if (N & 1) o.insert(o.end(), 2, 0); raw(o, co.data(), co.size()); raw(o, st.data(), st.size()); while (o.size() & 3) o.push_back(0);
  printf("%-9s %2d movements, %4zu kB, error cloth %.1f mm body %.1f mm\n", c.name, K, st.size() / 1000, sqrt(er / (FR * NCLOTH)) * 1000, sqrt(eb / (FR * (V - NCLOTH))) * 1000);
}
/** a look without the engine: clips below each other, beats side by side, seen from behind at a slant (deg) and lit from the eye */
static void preview(const char *file, const vector<Baked> &B, F deg, int step) {
  const int w = 160, h = 200, S = 2, W = w * 8, H = h * (int)B.size(); vector<F> z(W * S * H * S, 1e9f); vector<V3> im(W * S * H * S, V3{.10f, .10f, .12f}); const V3 COL[6] = {{.62f, .38f, .26f}, {.42f, .16f, .20f}, {.80f, .30f, .22f}, {.92f, .62f, .22f}, {.34f, .44f, .86f}, {.62f, .38f, .26f}};
  V3 eye = Ry(deg * DEG) * V3{0, 1.45f, 4.9f}, at_{0, .98f, 0}; V3 fz = nrm(at_ - eye), fx = nrm(cross(fz, V3{0, 1, 0})), fy = cross(fx, fz); const F foc = 4.1f;
  for (size_t r = 0; r < B.size(); r++) for (int k = 0; k < 8; k++) { const auto &X = B[r].f[(k * step) % FR]; vector<V3> P(NV_ALL); for (int i = 0; i < NV_ALL; i++) { V3 d = X[i] - eye; F zz = dot(d, fz); P[i] = {(k * w + w / 2 + dot(d, fx) / zz * foc * h / 2 * .98f) * S, ((F)r * h + h / 2 - dot(d, fy) / zz * foc * h / 2 * .98f) * S, zz}; }
    for (auto &p : PC) for (int j = 0; j + 1 < p.nv; j++) for (int i = 0; i < (p.closed ? p.nu : p.nu - 1); i++) { int a = p.off + j * p.nu + i, b = p.off + j * p.nu + (i + 1) % p.nu, c = a + p.nu, d = b + p.nu; int T[2][3] = {{a, b, c}, {b, d, c}}; for (auto &t : T) { V3 A = P[t[0]], Bb = P[t[1]], C = P[t[2]]; F ar = (Bb.x - A.x) * (C.y - A.y) - (Bb.y - A.y) * (C.x - A.x); if (fabsf(ar) < 1e-6f) continue; V3 N = nrm(cross(X[t[1]] - X[t[0]], X[t[2]] - X[t[0]])); F l = fabsf(dot(N, fz)); V3 col = COL[p.mat] * (.10f + .90f * l * l); int x0 = max(k * w * S, (int)floorf(min({A.x, Bb.x, C.x}))), x1 = min((k + 1) * w * S - 1, (int)ceilf(max({A.x, Bb.x, C.x}))), y0 = max((int)r * h * S, (int)floorf(min({A.y, Bb.y, C.y}))), y1 = min(((int)r + 1) * h * S - 1, (int)ceilf(max({A.y, Bb.y, C.y}))); for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { F px = x + .5f, py = y + .5f, u = ((C.x - Bb.x) * (py - Bb.y) - (C.y - Bb.y) * (px - Bb.x)) / ar, v = ((A.x - C.x) * (py - C.y) - (A.y - C.y) * (px - C.x)) / ar, q = 1 - u - v; if (u < -1e-4f || v < -1e-4f || q < -1e-4f) continue; F zz = A.z * u + Bb.z * v + C.z * q; F &Z = z[y * W * S + x]; if (zz < Z) { Z = zz; im[y * W * S + x] = col; } } } } }
  FILE *f = fopen(file, "wb"); fprintf(f, "P6\n%d %d\n255\n", W, H); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { V3 s; for (int a = 0; a < S; a++) for (int b = 0; b < S; b++) s += im[(y * S + a) * W * S + x * S + b]; s = s * (1.f / (S * S)); auto g = [](F v) { return (uint8_t)(255 * powf(sat(v), 1 / 2.2f)); }; uint8_t p[3] = {g(s.x), g(s.y), g(s.z)}; fwrite(p, 1, 3, f); } fclose(f);
}
int main(int argc, char **argv) {
  if (argc < 2) return puts("company out.bin [preview.ppm [angle [frames between pictures]]]"), 1; layout(); auto C = clips(); vector<Baked> B(C.size()); printf("%d vertices, %d of cloth\n", NV_ALL, NCLOTH);
  size_t next = 0; { vector<thread> T; static int turn = 0; auto work = [&]() { for (;;) { int k = __sync_fetch_and_add(&turn, 1); if (k >= (int)C.size()) return; run(C[k], B[k]); } }; for (int i = 0; i < 2; i++) T.emplace_back(work); for (auto &t : T) t.join(); } (void)next;
  if (argc > 2) preview(argv[2], B, argc > 3 ? atof(argv[3]) : 205, argc > 4 ? atoi(argv[4]) : 8);
  vector<uint8_t> o; int32_t head[5] = {0x3243564e, (int)C.size(), NV_ALL, FR, (int)PC.size()}; raw(o, head, 5); for (auto &p : PC) { int32_t d[5] = {p.mat, p.off, p.nu, p.nv, p.closed}; raw(o, d, 5); } for (int i = 0; i < NV_ALL; i++) { F s = 0; for (auto &b : B) s += b.freedom[i] / B.size(); o.push_back((uint8_t)lrintf(sat(s) * 255)); } while (o.size() & 3) o.push_back(0); for (size_t k = 0; k < C.size(); k++) pack(C[k], B[k], o);
  FILE *f = fopen(argv[1], "wb"); fwrite(o.data(), 1, o.size(), f); fclose(f); printf("%zu kB\n", o.size() / 1000); return 0;
}

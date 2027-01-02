/**
 * The congregation asleep: single poses for the same bodies and the same cloth as the dances (company.cpp), each settled until nothing moves.
 *   g++ -O3 -march=native -ffast-math -std=c++20 -pthread tools/nave/statues.cpp -o $NAVE_TMP/statues
 *   $NAVE_TMP/statues $NAVE_TMP/statues.bin $NAVE_TMP/statues.ppm     (a minute)      gzip -9 -n -c $NAVE_TMP/statues.bin > public/nave/statues.bin
 * File: 'NVS1', poses, vertices; per pose x, y, z as int16 differences along the vertices (1/4000 m)
 */
#define main company_main
#include "company.cpp"
#undef main
int main(int argc, char **argv) {
  if (argc < 2) return puts("statues out.bin [preview.ppm [angle]]"), 1; layout(); struct St { const char *name; Pose p; F skirt, hem, mantle, wide; }; const Arm REST{24, 20, .95f, .3f, 6, .30f};
  const St A[] = {
    {"bowed", {.03f, .89f, .00f, -4, 4, 3, -2, 10, -3, 6, 26, 3, {{54, 80, .48f, .3f, 36, .22f}, {54, 80, .48f, .3f, 36, .22f}}, {{-.12f, .06f, 0, -14, 10}, {.12f, .00f, 0, 14, 0}}}, .99f, 3.2f, 2.3f, .42f},
    {"kneels and looks up", {.0f, .55f, .0f, 0, 5, 0, 0, -6, 0, 4, -24, 3, {{108, 80, .56f, .4f, 26, .12f}, {104, 80, .56f, .4f, 26, .12f}}, {{-.12f, -.42f, 0, -6, 78}, {.12f, -.42f, 0, 6, 78}}}, .99f, 3.2f, 2.3f, .45f},
    {"kneels, a palm on the floor", {.0f, .44f, -.10f, -6, 34, 4, -10, 26, -4, 8, 4, 0, {{60, 66, 1.0f, .4f, 40, .05f}, {44, 84, .55f, .4f, 20, .30f}}, {{-.13f, -.44f, 0, -6, 70}, {.12f, -.42f, 0, 6, 74}}}, .99f, 3.2f, 2.3f, .45f},
    {"one knee, the hand to the light", {.02f, .54f, .0f, -6, -2, 3, -10, -10, -5, -8, -26, -4, {{156, 48, 1.0f, .5f, 20, .08f}, {48, 74, .82f, .4f, 10, .25f}}, {{-.13f, .34f, 0, -8, 0}, {.12f, -.40f, 0, 6, 76}}}, .99f, 3.3f, 2.4f, .45f},
    {"embrace, he", {.02f, .90f, .06f, 4, 7, 2, 6, 10, 2, 34, 14, 12, {{72, 76, .86f, .5f, 4, .30f}, {60, 84, .84f, .4f, 4, .30f}}, {{-.13f, .05f, 0, -10, 0}, {.13f, -.05f, 0, 12, 6}}}, .99f, 2.9f, 2.2f, .40f},
    {"embrace, she", {-.02f, .88f, .07f, -4, 8, -2, -6, 10, -3, -36, 4, -14, {{104, 78, .80f, .5f, 4, .25f}, {112, 74, .78f, .6f, 4, .25f}}, {{-.10f, .02f, 0, -8, 16}, {.10f, .04f, 0, 8, 20}}}, .99f, 3.3f, 2.4f, .45f},
    {"lifts a child", {.0f, .90f, .02f, 2, -4, 1, 0, -14, 0, 0, -24, 2, {{140, 66, .88f, .5f, 8, .30f}, {140, 66, .88f, .5f, 8, .30f}}, {{-.15f, .08f, 0, -16, 0}, {.15f, -.06f, 0, 16, 10}}}, .99f, 3.2f, 2.3f, .40f},
    {"the child", {.0f, 1.10f, .02f, 0, 6, 0, 0, -8, 0, 0, -6, 0, {{104, 6, 1.0f, .4f, 16, .10f}, {112, 2, 1.0f, .4f, 16, .10f}}, {{-.10f, -.10f, .22f, -8, 50}, {.10f, .08f, .30f, 8, 40}}}, .78f, 2.2f, 1.1f, .25f},
    {"reaches up", {.07f, .92f, .02f, -10, -5, 6, -12, -12, -8, 8, -28, 4, {{58, 20, .90f, .3f, 24, .25f}, {168, 30, 1.0f, .6f, 20, .06f}}, {{-.17f, .10f, 0, -20, 34}, {.13f, -.02f, 0, 18, 0}}}, .99f, 3.3f, 2.5f, .45f},
    {"open", {.02f, .90f, .04f, 4, -8, 2, 4, -20, 3, 5, -28, 3, {{84, -18, 1.0f, .3f, 34, .06f}, {92, -14, 1.0f, .3f, 34, .06f}}, {{-.14f, -.04f, 0, -16, 0}, {.14f, .12f, 0, 18, 24}}}, .99f, 3.3f, 2.5f, .48f},
    {"old, on a shoulder that is no longer there", {-.03f, .84f, -.03f, 8, 20, -3, 6, 24, 4, -6, -16, -2, {{42, 72, .80f, .6f, 8, .45f}, {74, 50, .84f, .7f, 10, .35f}}, {{-.13f, .10f, 0, -18, 0}, {.14f, -.05f, 0, 20, 0}}}, .99f, 2.7f, 2.0f, .35f},
    {"shields the eyes", {.04f, .89f, .00f, -12, 2, 5, -14, 4, -5, 20, 8, 6, {{104, 72, .52f, .9f, 10, .15f}, REST}, {{-.12f, .05f, 0, -14, 10}, {.14f, -.03f, 0, 18, 0}}}, .99f, 3.1f, 2.3f, .42f},
    {"takes a step", {.02f, .89f, .02f, 10, 4, 2, -14, -2, -2, 4, -10, 0, {{36, 62, .92f, .3f, 10, .30f}, {38, -50, .92f, .3f, 10, .30f}}, {{-.10f, -.26f, 0, -8, 50}, {.10f, .28f, 0, 8, 0}}}, .99f, 3.3f, 2.5f, .45f},
    {"holds a child's hand", {.0f, .92f, .0f, 6, 2, -2, 8, 4, 5, 16, 16, 8, {{58, 84, .46f, .3f, 30, .25f}, {24, 24, 1.0f, .2f, 4, .45f}}, {{-.13f, .04f, 0, -14, 0}, {.11f, .00f, 0, 12, 0}}}, .99f, 3.1f, 2.3f, .42f}};
  const int N = sizeof(A) / sizeof(A[0]); vector<Baked> B(N); Pose r{0, .93f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, {{34, 0, .97f, .3f, 0, .3f}, {34, 0, .97f, .3f, 0, .3f}}, {{-.13f, .03f, 0, -14, 0}, {.13f, .03f, 0, 14, 0}}};
  auto one = [&](int k) { const St &a = A[k]; auto sk = [&](F b) { Pose q; for (int i = 0; i < NP; i++) ((F *)&q)[i] = mixf(((F *)&r)[i], ((F *)&a.p)[i], b); return solve(q, 0); }; Sim S; S.c = {"statue", {a.p}, 0, a.skirt, a.hem, a.mantle, a.wide, 0, 1}; Skel prev = sk(0); S.init(prev); const F dt = 1.f / 120; for (int f = 0; f < 760; f++) { Skel cur = sk(ss(20, 260, f)); S.step(prev, cur, dt, 16, f < 420 ? f * dt : 420 * dt); prev = cur; if (f > 520) for (auto &v : S.v) v = v * .96f; }
    vector<V3> X(NV_ALL); body(X, sk(1)); for (int i = 0; i < NCLOTH; i++) X[i] = S.x[i]; B[k].f.assign(FR, X); B[k].freedom.assign(NV_ALL, 0); printf("%s\n", a.name); };
  { static int turn = 0; vector<thread> T; for (int i = 0; i < 2; i++) T.emplace_back([&] { for (;;) { int k = __sync_fetch_and_add(&turn, 1); if (k >= N) return; one(k); } }); for (auto &t : T) t.join(); }
  if (argc > 2) { const char *f = argv[2]; vector<Baked> C; for (int k = 0; k < N; k += 8) { Baked b = B[k]; for (int i = 0; i < 8; i++) b.f[i * 8] = B[min(N - 1, k + i)].f[0]; C.push_back(b); } preview(f, C, argc > 3 ? atof(argv[3]) : 25, 8); }
  FILE *f = fopen(argv[1], "wb"); int32_t h[3] = {0x3153564e, N, NV_ALL}; fwrite(h, 4, 3, f); for (auto &b : B) for (int a = 0; a < 3; a++) { vector<int16_t> o; int last = 0; for (auto &v : b.f[0]) { int z = (int)lrintf(((const F *)&v)[a] * 4000); o.push_back((int16_t)(z - last)); last = z; } fwrite(o.data(), 2, o.size(), f); } fclose(f); return 0;
}

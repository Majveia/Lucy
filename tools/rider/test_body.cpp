// quick look at the bare anatomy
#include "body.h"
int main(int argc, char **argv) {
  float h = argc > 1 ? atof(argv[1]) : 0.005f; Timer T; auto f = [](V3 p) { V3 q(std::fabs(p.x), p.y, p.z); float d = std::min(bodySDF(p), headSDF(p)); d = std::min(d, footSDF(q)); d = std::min(d, handSDF(q)); return d; };
  Mesh m = surfaceNets(f, {-0.85f, 0.0f, -0.22f}, {0.85f, 1.95f, 0.36f}, h); printf("body %zu v %zu t  %.1fs\n", m.p.size(), m.t.size(), T.s());
  Clay c; c.init(m); V3 t(0, 0.98f, 0.03f); std::vector<Shot> s = {{{0, 1.05f, 5.2f}, t, 24}, {{3.6f, 1.2f, 3.6f}, t, 24}, {{5.2f, 1.05f, 0}, t, 24}, {{0, 1.05f, -5.2f}, t, 24}};
  c.render(s, 420, 820, 4, "/tmp/claude-0/s/407947632174/scratchpad/body.ppm", 10);
  std::vector<Shot> d = {{F_HA.at({0.0f, 0.09f, 0.5f}), F_HA.at({0.005f, 0.09f, 0}), 26}, {F_HA.at({0.1f, 0.05f, -0.5f}), F_HA.at({0.005f, 0.09f, 0}), 26}, {{0.75f, 0.35f, 0.55f}, {0.2f, 0.08f, 0.08f}, 24}, {{0.3f, 1.80f, 0.7f}, {0, 1.76f, 0.02f}, 26}};
  c.render(d, 420, 420, 4, "/tmp/claude-0/s/407947632174/scratchpad/body2.ppm", 10); printf("%.1fs\n", T.s());
}

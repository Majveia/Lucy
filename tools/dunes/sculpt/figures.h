#pragma once
#include "sdf.h"
#include "head.h"
static Figure makeFigure(const std::string& n) {
  if (n == "head") { return {n, [](V p) { return headSDF(p / 25.f) * 25.f; }, V(-26, -28, -28), V(26, 28, 30), 0.5f, 40000, -26, 0}; }
  if (n == "headking") { return {n, [](V p) { HeadOpt o; o.dress = 1; return headSDF(p / 25.f, o) * 25.f; }, V(-26, -28, -28), V(26, 40, 30), 0.5f, 40000, -26, 0}; }
  fprintf(stderr, "no figure %s\n", n.c_str()); exit(1);
}

// Where everything stands. World metres, y up. The spawn looks along -Z into the sun. Shared by the forge and the wind tunnel.
#pragma once
#include "sdf.h"
struct Place { const char* fig; float x, y, z, yaw, tilt, scale; };
static const Place PLACES[] = {
  {"queen", 0, -44, -520, 0, 0, 1}, {"drowned", -172, 3, 150, 0.30f, 0, 1}, {"hands", -128, -4, -48, 0.30f, 0, 1}, {"strider", 168, -1.6f, 52, -2.00f, 0, 1}, {"mother", -246, 28, -212, 0.36f, 0, 1}, {"fallen", 338, -4, -112, -0.12f, 0, 1}, {"ribs", -342, 0, -6, -0.14f, 0, 1},
  {"keeper", 62, -2, 262, -0.60f, 0.00f, 1}, {"keeper", -62, -4, 262, 0.60f, 0.03f, 1}, {"keeper", 60, -3, 160, -0.70f, -0.05f, 1}, {"keeper", -58, -12, 158, 0.75f, 0.16f, 1}, {"keeper", 58, -5, 20, -0.60f, 0.02f, 1}, {"keeper", -50, -3, 22, 0.60f, 0.00f, 1}, {"keeper", 66, -14, -70, -0.9f, -0.22f, 1},
};
static const int NPLACE = sizeof(PLACES) / sizeof(PLACES[0]);
static const float WINDX = -0.574f, WINDZ = -0.819f, TILE = 5120.f;
static inline V toLocal(const Place& q, V w) { V p = w - V(q.x, q.y, q.z); float c = std::cos(q.yaw), s = std::sin(q.yaw); p = V(c * p.x - s * p.z, p.y, s * p.x + c * p.z); float ct = std::cos(q.tilt), st = std::sin(q.tilt); return V(ct * p.x + st * p.y, -st * p.x + ct * p.y, p.z) / q.scale; }

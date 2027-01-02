// Skeleton, anatomy and hard-surface kit of the rider as signed distance functions.
// Model space: metres, +Y up, the figure faces +Z, its LEFT is +X. The bind pose has slightly bent
// limbs (half way between standing and riding) so that skinning deforms least where it matters.
#pragma once
#include "geo.h"

enum Bone { PELVIS, SPINE1, SPINE2, CHEST, NECK, HEAD,
  CLAV_L, ARM_L, ARMTW_L, FORE_L, FORETW_L, HAND_L, TH1_L, TH2_L, IX1_L, IX2_L, MD1_L, MD2_L, RG1_L, RG2_L, PK1_L, PK2_L,
  CLAV_R, ARM_R, ARMTW_R, FORE_R, FORETW_R, HAND_R, TH1_R, TH2_R, IX1_R, IX2_R, MD1_R, MD2_R, RG1_R, RG2_R, PK1_R, PK2_R,
  THIGH_L, THTW_L, KNEE_L, SHIN_L, FOOT_L, TOE_L, THIGH_R, THTW_R, KNEE_R, SHIN_R, FOOT_R, TOE_R,
  FLAP_B, FLAP_F, FLAP_L, FLAP_R, HOODTIP, TASS_L, TASS_R, NBONES };
static const char *BONE_NAME[NBONES] = {"pelvis", "spine1", "spine2", "chest", "neck", "head",
  "clavL", "armL", "armTwL", "foreL", "foreTwL", "handL", "th1L", "th2L", "ix1L", "ix2L", "md1L", "md2L", "rg1L", "rg2L", "pk1L", "pk2L",
  "clavR", "armR", "armTwR", "foreR", "foreTwR", "handR", "th1R", "th2R", "ix1R", "ix2R", "md1R", "md2R", "rg1R", "rg2R", "pk1R", "pk2R",
  "thighL", "thighTwL", "kneeL", "shinL", "footL", "toeL", "thighR", "thighTwR", "kneeR", "shinR", "footR", "toeR",
  "flapB", "flapF", "flapL", "flapR", "hoodTip", "tassL", "tassR"};
static const int BONE_PARENT[NBONES] = {-1, PELVIS, SPINE1, SPINE2, CHEST, NECK,
  CHEST, CLAV_L, ARM_L, ARM_L, FORE_L, FORE_L, HAND_L, TH1_L, HAND_L, IX1_L, HAND_L, MD1_L, HAND_L, RG1_L, HAND_L, PK1_L,
  CHEST, CLAV_R, ARM_R, ARM_R, FORE_R, FORE_R, HAND_R, TH1_R, HAND_R, IX1_R, HAND_R, MD1_R, HAND_R, RG1_R, HAND_R, PK1_R,
  PELVIS, THIGH_L, THIGH_L, THIGH_L, SHIN_L, FOOT_L, PELVIS, THIGH_R, THIGH_R, THIGH_R, SHIN_R, FOOT_R,
  CHEST, CHEST, CHEST, CHEST, HEAD, PELVIS, PELVIS};

/* ---- joints, left side ---- */
static const V3 J_SH(0.183f, 1.522f, -0.018f);
static const V3 D_UP = norm(V3(0.766f, -0.643f, 0.030f));
static const V3 J_EL = J_SH + D_UP * 0.298f;
static const V3 D_FO = norm(V3(0.640f, -0.680f, 0.375f));
static const V3 J_WR = J_EL + D_FO * 0.262f;
static const V3 D_HA = norm(V3(0.615f, -0.715f, 0.335f));
static const V3 J_HIP(0.092f, 0.960f, 0.002f);
static const V3 D_TH = norm(V3(0.150f, -0.944f, 0.292f));
static const V3 J_KN = J_HIP + D_TH * 0.455f;
static const V3 D_SH = norm(V3(0.085f, -0.957f, -0.278f));
static const V3 J_AN = J_KN + D_SH * 0.432f;
static const V3 D_FT = norm(V3(0.16f, 0, 1));
static const float SOLE = J_AN.y - 0.088f;

static const Frame F_UP(J_SH, J_EL, V3(0, 0, 1)), F_FO(J_EL, J_WR, V3(-0.3f, 0.0f, 1)), F_TH(J_HIP, J_KN, V3(0, 0, 1)), F_SH(J_KN, J_AN, V3(0, 0, 1));
/** hand frame: x towards the thumb side, y along the fingers, z = back of the hand */
struct HandFrame { V3 o, X, Y, Z; V3 to(V3 p) const { V3 d = p - o; return {dot(d, X), dot(d, Y), dot(d, Z)}; } V3 at(V3 l) const { return o + X * l.x + Y * l.y + Z * l.z; } V3 dir(V3 l) const { return X * l.x + Y * l.y + Z * l.z; } };
static HandFrame makeHand() { HandFrame h; h.o = J_WR; h.Y = D_HA; V3 back = norm(V3(0.80f, 0.60f, 0.12f)); h.Z = norm(back - h.Y * dot(back, h.Y)); h.X = cross(h.Y, h.Z); if (h.X.z < 0) h.X = -h.X; return h; }
static const HandFrame F_HA = makeHand();
struct FootFrame { V3 o, X, Y, Z; V3 to(V3 p) const { V3 d = p - o; return {dot(d, X), dot(d, Y), dot(d, Z)}; } V3 at(V3 l) const { return o + X * l.x + Y * l.y + Z * l.z; } };
static const FootFrame F_FT = {J_AN, norm(cross(V3(0, 1, 0), D_FT)), V3(0, 1, 0), D_FT};

struct FingerDef { V3 b; float yaw, l0, l1, l2, r0, r1, r2, r3; float c0, c1, c2; };
static const FingerDef FING[4] = { // base, spread(rad), lengths, radii, curls
  {{0.0345f, 0.0905f, 0.0015f}, 0.085f, 0.0440f, 0.0262f, 0.0215f, 0.0100f, 0.0088f, 0.0078f, 0.0064f, 0.20f, 0.36f, 0.22f},
  {{0.0112f, 0.0950f, 0.0030f}, 0.018f, 0.0490f, 0.0300f, 0.0225f, 0.0104f, 0.0092f, 0.0080f, 0.0066f, 0.26f, 0.42f, 0.25f},
  {{-0.0126f, 0.0910f, 0.0015f}, -0.045f, 0.0450f, 0.0278f, 0.0220f, 0.0098f, 0.0087f, 0.0077f, 0.0063f, 0.32f, 0.46f, 0.26f},
  {{-0.0346f, 0.0815f, -0.0015f}, -0.120f, 0.0350f, 0.0205f, 0.0195f, 0.0086f, 0.0076f, 0.0068f, 0.0056f, 0.36f, 0.48f, 0.26f}};
/** finger joints in hand-local coordinates: base, pip, dip, tip */
static std::array<V3, 4> fingerJoints(int i) { const FingerDef &f = FING[i]; V3 d(std::sin(f.yaw), std::cos(f.yaw), 0), n(0, 0, 1); std::array<V3, 4> j; j[0] = f.b; float a = f.c0; V3 e = d * std::cos(a) - n * std::sin(a); j[1] = j[0] + e * f.l0; a += f.c1; e = d * std::cos(a) - n * std::sin(a); j[2] = j[1] + e * f.l1; a += f.c2; e = d * std::cos(a) - n * std::sin(a); j[3] = j[2] + e * f.l2; return j; }
static const std::array<std::array<V3, 4>, 4> FJ = {fingerJoints(0), fingerJoints(1), fingerJoints(2), fingerJoints(3)};
static const std::array<V3, 4> TJ = {V3(0.0190f, 0.0200f, -0.0060f), V3(0.0455f, 0.0490f, -0.0190f), V3(0.0585f, 0.0800f, -0.0245f), V3(0.0610f, 0.1055f, -0.0265f)};

static V3 mirrorX(V3 p) { return {-p.x, p.y, p.z}; }
static std::array<V3, NBONES> bindPositions() {
  std::array<V3, NBONES> b; b[PELVIS] = {0, 1.000f, 0}; b[SPINE1] = {0, 1.085f, -0.012f}; b[SPINE2] = {0, 1.225f, -0.020f}; b[CHEST] = {0, 1.375f, -0.024f}; b[NECK] = {0, 1.565f, -0.034f}; b[HEAD] = {0, 1.672f, -0.008f};
  b[CLAV_L] = {0.022f, 1.530f, 0.030f}; b[ARM_L] = J_SH; b[ARMTW_L] = J_SH + D_UP * 0.149f; b[FORE_L] = J_EL; b[FORETW_L] = J_EL + D_FO * 0.131f; b[HAND_L] = J_WR; b[TH1_L] = F_HA.at(TJ[0]); b[TH2_L] = F_HA.at(TJ[1]);
  for (int i = 0; i < 4; i++) { b[IX1_L + i * 2] = F_HA.at(FJ[i][0]); b[IX2_L + i * 2] = F_HA.at(FJ[i][1]); }
  b[THIGH_L] = J_HIP; b[THTW_L] = J_HIP + D_TH * 0.2275f; b[KNEE_L] = J_KN; b[SHIN_L] = J_KN; b[FOOT_L] = J_AN; b[TOE_L] = F_FT.at({0, -0.066f, 0.118f});
  for (int i = 0; i < 16; i++) b[CLAV_R + i] = mirrorX(b[CLAV_L + i]); for (int i = 0; i < 6; i++) b[THIGH_R + i] = mirrorX(b[THIGH_L + i]);
  b[FLAP_B] = {0, 1.530f, -0.080f}; b[FLAP_F] = {0, 1.520f, 0.070f}; b[FLAP_L] = {0.150f, 1.545f, -0.010f}; b[FLAP_R] = {-0.150f, 1.545f, -0.010f}; b[HOODTIP] = {0, 1.800f, -0.120f}; b[TASS_L] = {0.150f, 1.030f, 0.000f}; b[TASS_R] = {-0.150f, 1.030f, 0.000f}; return b; }
static const std::array<V3, NBONES> BIND = bindPositions();

/* ================================================================ anatomy */
/** everything below takes q with q.x >= 0 (mirrored) */
inline float torsoSDF(V3 q) {
  float d = sdEllipsoid(q, {0, 1.362f, -0.012f}, {0.146f, 0.196f, 0.108f});                                  // rib cage
  d = smin(d, sdEllipsoid(q, {0.050f, 1.476f, -0.030f}, {0.128f, 0.086f, 0.084f}), 0.050f);                  // shoulder girdle
  d = smin(d, sdEllipsoid(q, {0, 1.150f, -0.004f}, {0.114f, 0.170f, 0.080f}), 0.055f);                       // waist
  d = smin(d, sdEllipsoid(q, {0, 1.012f, -0.008f}, {0.146f, 0.098f, 0.096f}), 0.060f);                       // pelvis
  d = smin(d, sdEllipsoid(q, {0.079f, 0.955f, -0.062f}, {0.083f, 0.094f, 0.074f}), 0.030f);                  // glutes
  { V3 c(0.076f, 1.420f, 0.064f); V3 r = q - c; float a = -0.22f; V3 k(r.x * std::cos(a) - r.y * std::sin(a), r.x * std::sin(a) + r.y * std::cos(a), r.z - r.x * -0.25f); d = smin(d, sdEllipsoid(k, V3(0), {0.088f, 0.060f, 0.036f}), 0.022f); } // pectorals
  d = smin(d, sdMuscle(q, {0.158f, 1.480f, -0.050f}, {0.052f, 1.130f, -0.072f}, 0.026f, 0.050f, 0.012f, 0.34f, norm(V3(0.5f, 0, -0.85f)), 0.62f), 0.035f); // latissimus
  d = smin(d, sdCone(q, {0.012f, 1.632f, -0.046f}, {0.160f, 1.540f, -0.034f}, 0.036f, 0.028f), 0.050f);        // trapezius
  d = smin(d, sdEllipsoid(q, {0.078f, 1.455f, -0.098f}, {0.062f, 0.080f, 0.026f}), 0.030f);                  // scapula
  d = smin(d, sdMuscle(q, {0.030f, 1.320f, -0.104f}, {0.034f, 1.020f, -0.082f}, 0.012f, 0.027f, 0.014f, 0.62f), 0.022f); // erector spinae
  d = smin(d, sdEllipsoid(q, {0.092f, 1.115f, 0.014f}, {0.036f, 0.072f, 0.056f}), 0.030f);                   // obliques
  for (int i = 0; i < 3; i++) d = smin(d, sdEllipsoid(q, {0.030f, 1.232f - i * 0.052f, 0.071f - i * 0.004f}, {0.029f, 0.024f, 0.014f}), 0.012f); // rectus abdominis
  d = smin(d, sdEllipsoid(q, {0.020f, 1.070f, 0.064f}, {0.034f, 0.055f, 0.018f}), 0.022f);
  d = smin(d, sdCone(q, {0, 1.560f, -0.034f}, {0, 1.690f, -0.004f}, 0.060f, 0.053f), 0.042f);                 // neck
  d = smin(d, sdMuscle(q, {0.018f, 1.552f, 0.030f}, {0.052f, 1.690f, -0.020f}, 0.007f, 0.012f, 0.010f, 0.5f), 0.016f); // sternomastoid
  d = smin(d, sdCone(q, {0.018f, 1.548f, 0.040f}, {0.150f, 1.552f, 0.004f}, 0.009f, 0.011f), 0.020f);          // clavicle
  return d;
}
inline float upperArmSDF(V3 q) {
  const Frame &f = F_UP; float d = sdCone(q, J_SH + D_UP * 0.03f, J_EL, 0.041f, 0.034f);
  d = smin(d, sdEllipsoid(q, J_SH + V3(0.020f, -0.012f, 0.002f), {0.056f, 0.066f, 0.058f}), 0.030f);           // deltoid
  d = smin(d, sdCone(q, J_SH + V3(0.024f, -0.010f, 0), f.at(0.016f, 0.150f, 0), 0.046f, 0.014f), 0.030f);
  d = smin(d, sdMuscle(q, f.at(0, 0.050f, 0.012f), f.at(-0.004f, 0.285f, 0.016f), 0.016f, 0.033f, 0.012f, 0.55f), 0.018f);   // biceps
  d = smin(d, sdMuscle(q, f.at(0.012f, 0.040f, -0.012f), f.at(0.006f, 0.262f, -0.022f), 0.018f, 0.030f, 0.016f, 0.42f), 0.018f); // triceps lateral
  d = smin(d, sdMuscle(q, f.at(-0.016f, 0.050f, -0.014f), f.at(-0.006f, 0.270f, -0.022f), 0.018f, 0.030f, 0.014f, 0.58f), 0.018f); // triceps long
  return d;
}
inline float foreArmSDF(V3 q) {
  const Frame &f = F_FO; float d = sdCone(q, J_EL, J_WR, 0.033f, 0.0225f);
  d = smin(d, sdMuscle(q, f.at(0.014f, -0.030f, 0.010f), f.at(0.008f, 0.205f, 0.008f), 0.014f, 0.030f, 0.012f, 0.36f), 0.020f);  // brachioradialis
  d = smin(d, sdMuscle(q, f.at(-0.014f, -0.005f, 0.006f), f.at(-0.004f, 0.215f, 0.004f), 0.016f, 0.029f, 0.011f, 0.32f), 0.020f); // flexors
  d = smin(d, sdMuscle(q, f.at(0.004f, 0.000f, -0.014f), f.at(0.002f, 0.220f, -0.006f), 0.014f, 0.024f, 0.012f, 0.35f), 0.018f);  // extensors
  d = smin(d, sdSphere(q, f.at(0.0f, 0.002f, -0.024f), 0.017f), 0.016f);                                                // olecranon
  { V3 l = f.to(q); float t = clampf(l.y / 0.262f); float w = 0.0275f, h = 0.0205f; if (t > 0.6f) { V3 c = F_HA.to(q); d = smin(d, std::max(sdEllipsoid({c.x, c.y * 0.35f, c.z}, {0, 0, 0}, {w, 0.03f, h}), -c.y - 0.07f), 0.02f); } }
  return d;
}
/** one hand in hand-local coordinates; which = -1 all */
/** fingers a third stronger than nature: from the player's seat a natural hand is a twig */
static const float STRONG = 1.28f;
inline float handLocal(V3 l) {
  float palm = sdBox({l.x + 0.001f, l.y - 0.052f, l.z + 0.001f * 0}, {0.0345f - 0.05f * std::max(0.0f, 0.05f - l.y), 0.0400f, 0.0050f}) - 0.0098f;
  palm = smin(palm, sdEllipsoid(l, {0.020f, 0.038f, -0.011f}, {0.018f, 0.030f, 0.013f}), 0.012f);  // thenar
  palm = smin(palm, sdEllipsoid(l, {-0.024f, 0.036f, -0.009f}, {0.013f, 0.030f, 0.012f}), 0.012f); // hypothenar
  palm = smin(palm, sdEllipsoid(l, {0, 0.004f, 0}, {0.0275f, 0.026f, 0.0195f}), 0.018f);           // wrist
  float d = palm;
  for (int i = 0; i < 4; i++) { FingerDef f = FING[i]; f.r0 *= STRONG * 0.96f; f.r1 *= STRONG; f.r2 *= STRONG; f.r3 *= STRONG * 1.02f; const auto &j = FJ[i]; if (len(l - j[1]) > 0.10f) { d = std::min(d, len(l - j[1]) - 0.05f); continue; }
    V3 mc = V3(j[0].x * 0.72f, j[0].y - 0.045f, j[0].z + 0.001f); float g = sdCone(l, mc, j[0], 0.0085f, f.r0 * 0.98f);
    g = smin(g, sdSphere(l, j[0] + V3(0, 0, 0.0018f), f.r0 * 0.96f), 0.006f);
    float s = sdCone(l, j[0], j[1], f.r0, f.r1 * 0.97f); s = smin(s, sdSphere(l, j[1] + V3(0, 0, 0.0008f), f.r1 * 1.05f), 0.0035f); s = smin(s, sdCone(l, j[1], j[2], f.r1, f.r2 * 0.98f), 0.0035f); s = smin(s, sdSphere(l, j[2] + V3(0, 0, 0.0005f), f.r2 * 1.04f), 0.003f); s = smin(s, sdCone(l, j[2], j[3], f.r2, f.r3), 0.003f);
    V3 pd = (j[0] + j[1]) * 0.5f - V3(0, 0, 1) * (f.r0 * 0.35f); s = smin(s, sdSphere(l, pd, f.r0 * 0.78f), 0.006f);
    g = smin(g, s, 0.006f); d = std::min(d, smin(palm, g, 0.010f)); }
  { float s = sdCone(l, TJ[0], TJ[1], 0.0165f, 0.0146f); s = smin(s, sdCone(l, TJ[1], TJ[2], 0.0142f, 0.0124f), 0.005f); s = smin(s, sdSphere(l, TJ[2], 0.0129f), 0.004f); s = smin(s, sdCone(l, TJ[2], TJ[3], 0.0122f, 0.0092f), 0.004f); d = smin(d, s, 0.013f); }
  return d;
}
inline float handSDF(V3 q) { V3 c = F_HA.at({0.006f, 0.085f, -0.005f}); float b = len(q - c) - 0.125f; if (b > 0.05f) return b; return handLocal(F_HA.to(q)); }
inline float thighSDF(V3 q) {
  const Frame &f = F_TH; float d = sdCone(q, f.at(0.004f, 0.02f, 0), J_KN, 0.078f, 0.047f);
  d = smin(d, sdMuscle(q, f.at(0.006f, 0.02f, 0.030f), f.at(0.0f, 0.420f, 0.022f), 0.030f, 0.048f, 0.018f, 0.45f), 0.026f);     // rectus femoris
  d = smin(d, sdMuscle(q, f.at(0.036f, 0.04f, 0.010f), f.at(0.018f, 0.415f, 0.018f), 0.030f, 0.046f, 0.018f, 0.50f), 0.024f);   // vastus lateralis
  d = smin(d, sdMuscle(q, f.at(-0.024f, 0.20f, 0.016f), f.at(-0.020f, 0.440f, 0.018f), 0.016f, 0.036f, 0.016f, 0.66f), 0.020f); // vastus medialis
  d = smin(d, sdMuscle(q, f.at(0.012f, 0.03f, -0.034f), f.at(0.026f, 0.430f, -0.020f), 0.034f, 0.044f, 0.012f, 0.45f), 0.022f); // biceps femoris
  d = smin(d, sdMuscle(q, f.at(-0.016f, 0.03f, -0.032f), f.at(-0.024f, 0.440f, -0.018f), 0.034f, 0.042f, 0.012f, 0.42f), 0.022f);
  d = smin(d, sdMuscle(q, f.at(-0.034f, 0.00f, 0.002f), f.at(-0.018f, 0.330f, 0.000f), 0.036f, 0.044f, 0.016f, 0.30f), 0.026f); // adductors
  return d;
}
inline float shinSDF(V3 q) {
  const Frame &f = F_SH; float d = sdCone(q, J_KN, J_AN, 0.044f, 0.030f);
  d = smin(d, sdEllipsoid(q, J_KN + V3(0, 0.004f, 0.036f), {0.027f, 0.034f, 0.022f}), 0.020f);                                 // patella
  d = smin(d, sdMuscle(q, f.at(-0.018f, -0.020f, -0.024f), f.at(-0.006f, 0.270f, -0.022f), 0.018f, 0.037f, 0.010f, 0.42f), 0.020f); // gastrocnemius medial
  d = smin(d, sdMuscle(q, f.at(0.018f, -0.020f, -0.022f), f.at(0.006f, 0.245f, -0.022f), 0.018f, 0.034f, 0.010f, 0.42f), 0.020f);   // lateral
  d = smin(d, sdMuscle(q, f.at(0.0f, 0.10f, -0.014f), f.at(0.0f, 0.370f, -0.026f), 0.022f, 0.034f, 0.012f, 0.40f), 0.018f);     // soleus
  d = smin(d, sdCone(q, f.at(0, 0.25f, -0.030f), f.at(0, 0.440f, -0.034f), 0.010f, 0.011f), 0.014f);                           // achilles
  d = smin(d, sdMuscle(q, f.at(0.014f, 0.03f, 0.016f), f.at(-0.004f, 0.370f, 0.014f), 0.016f, 0.026f, 0.010f, 0.32f), 0.016f);   // tibialis
  d = smin(d, sdSphere(q, J_AN + V3(0.024f, -0.004f, -0.004f), 0.0145f), 0.014f); d = smin(d, sdSphere(q, J_AN + V3(-0.022f, 0.006f, 0.002f), 0.0155f), 0.014f);
  return d;
}
/** tabi foot in foot-local coordinates (x lateral, z toes) */
inline float footLocal(V3 l, float grow = 0) {
  float heel = sdEllipsoid(l, {0.000f, -0.050f, -0.040f}, {0.0315f, 0.040f, 0.040f});
  float d = smin(heel, sdCone(l, {0, 0.01f, -0.004f}, {0, -0.040f, -0.012f}, 0.034f, 0.032f), 0.022f);
  d = smin(d, sdCone(l, {0.000f, -0.022f, 0.010f}, {-0.004f, -0.056f, 0.110f}, 0.034f, 0.0235f), 0.026f);
  d = smin(d, sdCone(l, {0.012f, -0.050f, 0.000f}, {0.026f, -0.066f, 0.108f}, 0.024f, 0.019f), 0.022f);
  d = smin(d, sdEllipsoid(l, {0.002f, -0.066f, 0.112f}, {0.046f, 0.0215f, 0.040f}), 0.020f);
  float big = smin(sdCone(l, {-0.0205f, -0.0665f, 0.126f}, {-0.0190f, -0.0700f, 0.172f}, 0.0185f, 0.0165f), sdSphere(l, {-0.0185f, -0.0700f, 0.180f}, 0.0158f), 0.010f);
  float rest = smin(sdCone(l, {0.0130f, -0.0680f, 0.126f}, {0.0110f, -0.0715f, 0.166f}, 0.0178f, 0.0145f), sdCone(l, {0.0320f, -0.0695f, 0.116f}, {0.0265f, -0.0730f, 0.150f}, 0.0158f, 0.0128f), 0.012f);
  float cleft = std::min(smin(d, big, 0.016f), smin(d, rest, 0.016f)); d = cleft; d -= grow;
  return smax(d, -(l.y + 0.0855f) - grow * 0.0f, 0.006f);
}
inline float footSDF(V3 q) { return footLocal(F_FT.to(q)); }
/** the whole undersuit body */
inline float bodySDF(V3 p) {
  V3 q(std::fabs(p.x), p.y, p.z); float d = 1e9f;
  if (q.y > 0.80f && q.x < 0.42f) d = torsoSDF(q);
  if (q.y > 1.15f && q.x > 0.05f) { d = smin(d, upperArmSDF(q), 0.030f); }
  if (q.x > 0.28f && q.y > 1.0f) d = smin(d, foreArmSDF(q), 0.020f);
  if (q.y < 1.12f) { float t = thighSDF(q); d = d > 1e8f ? t : smin(d, t, 0.030f); }
  if (q.y < 0.72f) d = smin(d, shinSDF(q), 0.026f);
  return d;
}
/** head and mask (the only visible part of the head) */
inline float maskSDF(V3 p) {
  V3 q(std::fabs(p.x), p.y, p.z); V3 c(0, 1.782f, 0.012f);
  float d = sdEllipsoid(q, c, {0.0775f, 0.1210f, 0.0980f});
  d = smin(d, sdEllipsoid(q, {0, 1.706f, 0.046f}, {0.034f, 0.034f, 0.038f}), 0.040f);           // chin
  V3 n1 = norm(V3(0.62f, 0.02f, 0.78f)); d = smax(d, dot(q - V3(0.052f, 1.76f, 0.078f), n1) - 0.004f, 0.045f); // cheek planes
  V3 n2 = norm(V3(0.10f, 0.62f, 0.78f)); d = smax(d, dot(q - V3(0, 1.842f, 0.084f), n2) - 0.004f, 0.060f);      // brow plane
  return d;
}
inline float headSDF(V3 p) { V3 q(std::fabs(p.x), p.y, p.z); return smin(maskSDF(p), sdEllipsoid(q, {0, 1.800f, -0.012f}, {0.076f, 0.104f, 0.098f}), 0.02f); }

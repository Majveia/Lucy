#pragma once
#include <zlib.h>
#include <cstdio>
#include <vector>
#include <cstdint>
static void writePNG(const char* fn, const uint8_t* rgb, int w, int h, int ch = 3) {
  FILE* f = fopen(fn, "wb"); auto u32 = [](uint8_t* p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; };
  const uint8_t sig[8] = {137, 80, 78, 71, 13, 10, 26, 10}; fwrite(sig, 1, 8, f);
  auto chunk = [&](const char* t, const uint8_t* d, uint32_t n) { uint8_t b[4]; u32(b, n); fwrite(b, 1, 4, f); fwrite(t, 1, 4, f); if (n) fwrite(d, 1, n, f); uLong c = crc32(0, (const Bytef*)t, 4); if (n) c = crc32(c, d, n); u32(b, c); fwrite(b, 1, 4, f); };
  uint8_t hd[13]; u32(hd, w); u32(hd + 4, h); hd[8] = 8; hd[9] = ch == 1 ? 0 : 2; hd[10] = hd[11] = hd[12] = 0; chunk("IHDR", hd, 13);
  std::vector<uint8_t> raw((size_t)(w * ch + 1) * h); for (int y = 0; y < h; y++) { raw[(size_t)y * (w * ch + 1)] = 0; memcpy(&raw[(size_t)y * (w * ch + 1) + 1], rgb + (size_t)y * w * ch, w * ch); }
  uLongf n = compressBound(raw.size()); std::vector<uint8_t> z(n); compress2(z.data(), &n, raw.data(), raw.size(), 6); chunk("IDAT", z.data(), n); chunk("IEND", nullptr, 0); fclose(f);
}

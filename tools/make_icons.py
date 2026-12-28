#!/usr/bin/env python3
"""classlog-mini 아이콘 생성기 — 사용자가 고른 2안(딥 초록 칠판 + 골드 테두리)에서 만듭니다.

원본: tools/icon_source_opt2.png (= downloads/classlog_mini_icon_v2_opt2.png, 512×512)
  · icon-512.png / icon-192.png / icon-180.png — LANCZOS 리사이즈
  · icon-512-maskable.png — 골드 테두리 바깥쪽(36px)을 잘라낸 초록 칠판 440×440 을 512 로 키워,
    마스크로 모서리가 잘려도 체크·분필 줄·반짝이가 안전 영역(가운데 원 지름 80%) 안에 오게 했습니다.
    (실측: 내용 최대 반지름 198.1px < 안전 반지름 204.8px)
    잘라낸 네 모서리에 남는 금테 조각은 안쪽 칠판 초록으로 덮어, 어떤 마스크 모양에서도 금테가
    잘린 조각처럼 보이지 않게 했습니다.
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "icon_source_opt2.png")
OUT = os.path.join(ROOT, "icons")


def _is_gold(c):
    # 금테와 금테 가장자리의 노란끼(초록 칠판·테두리·칠판 안쪽 선은 g 가 r 보다 훨씬 크고 b 도 높음)
    r, g, b = c[:3]
    return r >= 0.6 * max(g, 1) and b < 105


def _is_green(c):
    r, g, b = c[:3]
    return r < 0.6 * max(g, 1)


def _clean_corners(im, corner=48):
    """네 모서리에 남은 금테 조각을 대각선 안쪽의 짙은 초록 테두리 색으로 덮습니다."""
    px = im.load()
    n = im.size[0]
    for cy in (0, n - 1):
        sy = 1 if cy == 0 else -1
        for cx in (0, n - 1):
            sx = 1 if cx == 0 else -1
            for y in range(corner):
                for x in range(corner):
                    X, Y = cx + sx * x, cy + sy * y
                    if not _is_gold(px[X, Y]):
                        continue
                    k = 1
                    while k < 48 and not _is_green(px[min(max(X + sx * k, 0), n - 1), min(max(Y + sy * k, 0), n - 1)]):
                        k += 1
                    px[X, Y] = px[min(max(X + sx * k, 0), n - 1), min(max(Y + sy * k, 0), n - 1)]
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    im = Image.open(SRC).convert("RGB")
    assert im.size == (512, 512), im.size
    im.save(os.path.join(OUT, "icon-512.png"), optimize=True)
    im.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, "icon-192.png"), optimize=True)
    im.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, "icon-180.png"), optimize=True)
    m = im.crop((36, 36, 476, 476)).resize((512, 512), Image.LANCZOS)
    m = _clean_corners(m)
    m.save(os.path.join(OUT, "icon-512-maskable.png"), optimize=True)
    print("icons written:", sorted(os.listdir(OUT)))


if __name__ == "__main__":
    main()

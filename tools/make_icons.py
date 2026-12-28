#!/usr/bin/env python3
"""classlog-mini 아이콘 생성기 — 사용자가 고른 최종안(2안 · 버터 크림 반전 짝꿍)에서 만듭니다.

원본: tools/icon_source_opt2.png (= downloads/classlog_mini_icon_opt2.png, 512×512)
  · icon-512.png / icon-192.png / icon-180.png — LANCZOS 리사이즈
  · icon-512-maskable.png — 둥근 테두리 안쪽(420×420)을 잘라 512 로 채워, 마스크로 잘려도
    분필 줄·반짝이가 안전 영역 가운데에 오게 했습니다.
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "icon_source_opt2.png")
OUT = os.path.join(ROOT, "icons")


def main():
    os.makedirs(OUT, exist_ok=True)
    im = Image.open(SRC).convert("RGB")
    assert im.size == (512, 512), im.size
    im.save(os.path.join(OUT, "icon-512.png"), optimize=True)
    im.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, "icon-192.png"), optimize=True)
    im.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, "icon-180.png"), optimize=True)
    m = im.crop((46, 46, 466, 466)).resize((512, 512), Image.LANCZOS)
    m.save(os.path.join(OUT, "icon-512-maskable.png"), optimize=True)
    print("icons written:", sorted(os.listdir(OUT)))


if __name__ == "__main__":
    main()

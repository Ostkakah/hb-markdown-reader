"""生成 md-reader 应用图标（build/icon.ico + build/icon.png）

用纯 PIL 画一个「蓝色圆角方块 + 白色文档」的小图标，
保证缩到 16px 仍然可辨识。
"""
import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)))
S = 256

# ---- 渐变底板 ---------------------------------------------------------
def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

TOP = (72, 145, 240)      # #4891f0
BOTTOM = (29, 78, 216)    # #1d4ed8

base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
grad = Image.new("RGBA", (S, S))
gp = grad.load()
for y in range(S):
    c = lerp(TOP, BOTTOM, y / (S - 1))
    for x in range(S):
        gp[x, y] = c + (255,)

mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([10, 10, S - 10, S - 10], radius=52, fill=255)
base.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(base)

# ---- 白色文档页 --------------------------------------------------------
d.rounded_rectangle([70, 48, 186, 208], radius=10, fill=(255, 255, 255, 255))

# 页内文字线（蓝色，模拟段落）
line_c = (37, 99, 235, 255)
for i, (x1, x2, y, th) in enumerate([
    (86, 170, 78, 9),
    (86, 170, 100, 9),
    (86, 152, 122, 9),
    (86, 170, 144, 9),
    (86, 134, 166, 9),
]):
    d.rounded_rectangle([x1, y, x2, y + th], radius=th / 2, fill=line_c)

# 右上角「折角」
d.polygon([(162, 48), (186, 72), (162, 72)], fill=(219, 234, 254, 255))

# 左下角放大镜（呼应"阅读/检索"）
d.ellipse([36, 150, 92, 206], outline=(255, 255, 255, 255), width=11)
d.ellipse([46, 160, 82, 196], fill=(29, 78, 216, 255))
d.line([(84, 198), (104, 218)], fill=(255, 255, 255, 255), width=13)

# ---- 导出 -------------------------------------------------------------
png_path = os.path.join(OUT_DIR, "icon.png")
ico_path = os.path.join(OUT_DIR, "icon.ico")
base.save(png_path)
base.save(ico_path, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("已生成:", png_path)
print("已生成:", ico_path, os.path.getsize(ico_path), "bytes")

"""重绘 tabBar 图标：中性高级线性风格（未选=中性灰 #9A958C，选中=墨绿 #2F5D50）。"""
from PIL import Image, ImageDraw

S = 243  # 3x 渲染后缩小，保证线条平滑
def canvas():
    return Image.new("RGBA", (S, S), (0, 0, 0, 0))

def save(img, name):
    img = img.resize((81, 81), Image.LANCZOS)
    img.save(f"assets/tabbar/{name}.png", "PNG")

def stroke(d, xy, color, w=9):
    d.line(xy, fill=color, width=w, joint="curve")

def draw_grid(color):
    img = canvas(); d = ImageDraw.Draw(img)
    m, s = 62, 58
    for r in range(2):
        for c in range(2):
            x = m + c * (s + 16); y = m + r * (s + 16)
            d.rounded_rectangle([x, y, x + s, y + s], radius=14, outline=color, width=9)
    return img

def draw_box(color):
    img = canvas(); d = ImageDraw.Draw(img)
    # 箱体外框（立方体）
    L, R, T, B = 58, 185, 70, 178
    d.line([(L, T + 40), (S//2, T), (R, T + 40)], fill=color, width=9, joint="curve")      # 顶盖后沿
    d.line([(L, T + 40), (L, B), (R, B), (R, T + 40)], fill=color, width=9, joint="curve")  # 前后侧壁
    d.line([(S//2, T), (S//2, T + 40)], fill=color, width=9)                                 # 中缝
    # 入库/出库双向箭头（库存进出的核心语义）
    ay = 124
    d.line([(L + 36, ay + 26), (S//2, ay - 22), (R - 36, ay + 26)], fill=color, width=9, joint="curve")
    d.polygon([(S//2, ay - 30), (S//2 - 14, ay - 8), (S//2 + 14, ay - 8)], fill=color)
    return img

def draw_recipe(color):
    img = canvas(); d = ImageDraw.Draw(img)
    L, R, T, B = 64, 179, 60, 183
    d.rounded_rectangle([L, T, R, B], radius=14, outline=color, width=9)        # 配方卡片
    d.line([((L+R)//2, T), ((L+R)//2, B)], fill=color, width=7)                 # 装订中线
    for i, yy in enumerate([96, 120, 144]):
        d.line([(L + 22, yy), (R - 22, yy)], fill=color, width=7)               # 文字行
    return img

def draw_alert(color):
    img = canvas(); d = ImageDraw.Draw(img)
    pts = [(121, 56), (188, 178), (54, 178)]
    d.line([pts[0], pts[1], pts[2], pts[0]], fill=color, width=10, joint="curve")
    d.line([(121, 104), (121, 146)], fill=color, width=10, joint="curve")       # 感叹号竖
    d.ellipse([115, 160, 127, 172], fill=color)                                 # 感叹号点
    return img

def draw_mine(color):
    img = canvas(); d = ImageDraw.Draw(img)
    d.ellipse([93, 58, 149, 114], outline=color, width=9)                        # 头
    d.arc([58, 104, 184, 214], start=200, end=340, fill=color, width=10)         # 肩/身
    return img

ICONS = {
    "home": draw_grid, "stock": draw_box, "recipe": draw_recipe,
    "alert": draw_alert, "mine": draw_mine,
}
INACT = (154, 149, 140, 255)   # #9A958C
ACT = (47, 93, 80, 255)        # #2F5D50
for name, fn in ICONS.items():
    save(fn(INACT), name)
    save(fn(ACT), name + "-active")
print("tab icons regenerated")

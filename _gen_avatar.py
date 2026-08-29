"""咖啡库存小程序头像 v10 —— 莫兰迪 · 牛皮纸袋装饮品杯 · 扁平简约 · 无阴影（144x144）。

意境：打包饮品 = 牛皮纸袋（折口翻边+扁平提手+软袋身）里装着饮品杯。
关键区分于纸箱：折口向下翻折露出内层、提手为扁平带状、袋身上宽下窄且略收腰。
配色：莫兰迪暖调（牛皮纸卡其 + 奶白 + 暖棕）。
"""
from PIL import Image, ImageDraw

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# ---- 莫兰迪暖调色板（平涂）----
BG = (244, 236, 226)       # 浅米底
KRAFT = (196, 172, 142)    # #C4AC8E 牛皮纸卡其（袋身）
KRAFT_DARK = (168, 146, 118)   # 深卡其（折口内侧/线条）
KRAFT_LIGHT = (216, 194, 166)  # 浅卡其（折口外侧/高光）
CREAM = (250, 245, 238)    # 暖白（杯身/标签）
BROWN = (183, 152, 122)    # 暖棕（杯套）
STRAP = (148, 128, 104)    # 提手深卡其

# 圆角背景（纯色，无阴影）
bg = Image.new("RGBA", (S, S), BG)
m = Image.new("L", (S, S), 0)
ImageDraw.Draw(m).rounded_rectangle([0, 0, S, S], radius=120, fill=255)
bg.putalpha(m)
img = Image.alpha_composite(img, bg)
d = ImageDraw.Draw(img)

# ===== 饮品杯（先画，下半将被纸袋遮住）=====
# 杯身（梯形，上宽下窄）
d.polygon([(214, 190), (298, 190), (288, 328), (224, 328)], fill=CREAM)
d.line([(214, 190), (224, 328)], fill=(222, 212, 200), width=3)
d.line([(298, 190), (288, 328)], fill=(222, 212, 200), width=3)
# 杯套（暖棕横带）
d.polygon([(219, 234), (293, 234), (289, 268), (223, 268)], fill=BROWN)
# 杯盖（圆角，卡其色）
d.rounded_rectangle([206, 168, 306, 194], radius=12, fill=KRAFT)
d.ellipse([216, 154, 296, 178], fill=KRAFT_LIGHT)  # 盖顶圆穹
# 吸管（斜向伸出）
d.line([(258, 162), (290, 108)], fill=KRAFT_DARK, width=7)
d.line([(258, 162), (290, 108)], fill=KRAFT_LIGHT, width=3)

# ===== 牛皮纸袋（遮住杯下半）=====
# 扁平提手（横向带状，连在袋口两侧）
d.rounded_rectangle([164, 272, 348, 300], radius=14, fill=STRAP)

# 折口翻边（向下翻折的袋口，外层浅卡其 + 内层深卡其）
# 外层翻边（浅）
d.rounded_rectangle([156, 302, 356, 332], radius=10, fill=KRAFT_LIGHT)
# 内层开口（深，表示袋口内部）
d.rounded_rectangle([160, 310, 352, 330], radius=8, fill=KRAFT_DARK)

# 袋身（梯形，上宽下窄，略收腰 → 纸袋软感）
d.polygon([(164, 320), (348, 320), (336, 420), (176, 420)], fill=KRAFT)
# 袋身两侧竖向压痕线（纸袋特征）
d.line([(192, 324), (188, 416)], fill=KRAFT_DARK, width=2)
d.line([(320, 324), (324, 416)], fill=KRAFT_DARK, width=2)

# 袋身品牌标签（暖白小牌）
d.rounded_rectangle([210, 350, 302, 388], radius=10, fill=CREAM)
d.line([(228, 370), (284, 370)], fill=KRAFT_DARK, width=5)  # 标识横线

# 内描边（玻璃边，无阴影）
ImageDraw.Draw(img).rounded_rectangle(
    [3, 3, S - 3, S - 3], radius=118, outline=(255, 255, 255, 70), width=3)

# 缩小到 144
final = img.resize((144, 144), Image.LANCZOS)
final.save("assets/logo_avatar.png", "PNG")
print("saved", final.size)

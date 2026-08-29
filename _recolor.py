"""全项目中性化：将所有 .wxss / .js 中的莫兰迪色值替换为高级中性色。"""
import io, re, os

hexmap = {
 '#F2EFE9':'#F4F3F0','#3D3833':'#1F1F1F','#89A893':'#2F5D50','#7FA893':'#2F5D50',
 '#5E7E6C':'#3F5E54','#E3EBE6':'#ECEFEC','#C49A9A':'#B23B2E','#E9E3DA':'#E6E4DF',
 '#C06A67':'#B23B2E','#F6E0DF':'#F4E7E5','#B6895A':'#B07D2B','#F6ECDE':'#F4EDE0',
 '#D98C8C':'#B23B2E','#E0B070':'#B07D2B','#F3E6E5':'#F1E6E4','#B06B68':'#B23B2E',
 '#F1EBE0':'#F4EDE0','#9A7B4F':'#B07D2B','#FBEAE8':'#F4E7E5','#C0605C':'#B23B2E',
 '#9DBFAC':'#335E52',
 '#F1EDE8':'#F4F3F0','#D5CFC7':'#E6E4DF','#8A837B':'#6B6B66',
 '#E3EAE5':'#ECEFEC','#CBB89A':'#B07D2B','#B5AFA8':'#A8A39C',
}

def recolor(s):
    for k,v in hexmap.items():
        s = s.replace(k,v)
    s = re.sub(r'rgba\(137,\s*168,\s*147,\s*([0-9.]+)\)', r'rgba(47, 93, 80, \1)', s)
    s = re.sub(r'rgba\(196,\s*154,\s*154,\s*([0-9.]+)\)', r'rgba(178, 59, 46, \1)', s)
    s = re.sub(r'rgba\(200,\s*176,\s*152,\s*([0-9.]+)\)', r'rgba(176, 125, 43, \1)', s)
    s = re.sub(r'rgba\(213,\s*207,\s*199,\s*([0-9.]+)\)', r'rgba(230, 228, 223, \1)', s)
    s = re.sub(r'rgba\(227,\s*222,\s*213,\s*([0-9.]+)\)', r'rgba(237, 235, 230, \1)', s)
    s = re.sub(r'rgba\(241,\s*237,\s*232,\s*([0-9.]+)\)', r'rgba(244, 243, 240, \1)', s)
    s = re.sub(r'rgba\(154,\s*138,\s*130,\s*([0-9.]+)\)', r'rgba(36, 70, 61, \1)', s)
    return s

count = 0
for root, dirs, files in os.walk('.'):
    # 跳过 node_modules、miniprogram_npm 等
    dirs[:] = [d for d in dirs if d not in ('node_modules','miniprogram_npm','.git')]
    for f in files:
        if f.endswith(('.wxss', '.js')) and not f.startswith('_'):
            path = os.path.join(root, f)
            raw = io.open(path, encoding='utf-8').read()
            out = recolor(raw)
            if out != raw:
                io.open(path,'w',encoding='utf-8').write(out)
                count += 1
                print(f"  {path}")

print(f"\ndone: {count} files updated")

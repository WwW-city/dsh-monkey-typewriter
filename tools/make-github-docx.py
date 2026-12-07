"""生成「猴子打字机 · GitHub 上传说明」docx。"""
from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

OUT = r"C:\Users\weiji\Documents\deepseek-harness\default-workspace\projects\monkey-typewriter\dist\GitHub上传说明.docx"

doc = Document()

# 全局字体
normal = doc.styles["Normal"]
normal.font.name = "微软雅黑"
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn("w:eastAsia"), "微软雅黑")

for name in ("Title", "Heading 1", "Heading 2", "Heading 3"):
    try:
        st = doc.styles[name]
        st.font.name = "微软雅黑"
        st.element.rPr.rFonts.set(qn("w:eastAsia"), "微软雅黑")
    except Exception:
        pass

# 标题
h = doc.add_heading("猴子打字机 · GitHub 上传说明", level=0)
for run in h.runs:
    run.font.name = "微软雅黑"
    run.element.rPr.rFonts.set(qn("w:eastAsia"), "微软雅黑")

p = doc.add_paragraph("dsh-monkey-typewriter 1.0.0 · 2026-12-07")
p.alignment = WD_ALIGN_PARAGRAPH.LEFT
for run in p.runs:
    run.font.color.rgb = RGBColor(0x66, 0x66, 0x66)
    run.font.size = Pt(9.5)


def mono(paragraph, text):
    run = paragraph.add_run(text)
    run.font.name = "Consolas"
    run.element.rPr.rFonts.set(qn("w:eastAsia"), "Consolas")
    run.font.size = Pt(9.5)
    return run


def bullet(text):
    p = doc.add_paragraph(style="List Bullet")
    p.add_run(text)
    return p


def step(text):
    p = doc.add_paragraph(style="List Number")
    p.add_run(text)
    return p


# ── 一、包里有什么 ──
doc.add_heading("一、这个包里有什么", level=1)
doc.add_paragraph("桌面上「猴子打字机」文件夹里有三样东西：")

table = doc.add_table(rows=1, cols=2)
table.style = "Light Grid Accent 1"
hdr = table.rows[0].cells
hdr[0].text = "文件"
hdr[1].text = "用途"
rows = [
    ("dsh-monkey-typewriter-1.0.0.zip", "完整源码压缩包，可以上传，也可以留着当备份"),
    ("dsh-monkey-typewriter-1.0.0 文件夹", "解压后的源码，上传时直接拖这个文件夹里的内容"),
    ("GitHub上传说明.docx", "本文件"),
]
for name, use in rows:
    cells = table.add_row().cells
    cells[0].text = name
    cells[1].text = use

doc.add_paragraph()
doc.add_paragraph("上传前注意两件事：")
bullet("data 文件夹必须一起上传，插件运行时要读里面的中英文数据文件。")
bullet("5MB 的 jieba-dict.txt 不在包里，它只是重新生成数据的原料，仓库里不需要，也不影响使用。")

# ── 二、上传步骤 ──
doc.add_heading("二、上传到 GitHub（网页版，最省事）", level=1)
doc.add_paragraph("全程在浏览器里点，不需要装任何软件。")

step("打开 https://github.com ，用 WwW-city 登录。")
step("右上角「+」→「New repository」。")
step("Repository name 填 dsh-monkey-typewriter 。")
step("Description 填：DeepSeek Harness 插件：猴子打字机，生成可限长度、限字符类型、可接自定义字库的随机字符。")
step("选 Public（想先私有也行，以后可以改）。")
step("下面的「Add a README file」不要勾，本地已经有 README 了。")
step("点「Create repository」。")
step("新仓库页面中间有一段 Quick setup，点里面的「uploading an existing file」链接。")
step("打开桌面上的 dsh-monkey-typewriter-1.0.0 文件夹，按 Ctrl+A 全选里面的所有文件和文件夹，拖进浏览器的上传框。")
step("等文件列表加载完，底部 Commit changes 的说明填 initial commit，点绿色的「Commit changes」。")

doc.add_paragraph("传完后回到仓库首页，README 会自动显示出来，插件就算发布好了。")

p = doc.add_paragraph()
p.add_run("注意：").bold = True
p.add_run("拖的是文件夹里的内容，不是文件夹本身，否则仓库里会多套一层目录，GitHub 也认不出 package.json。")

# ── 三、仓库设置 ──
doc.add_heading("三、仓库设置建议（可选）", level=1)
doc.add_paragraph("这些不影响插件使用，只是让仓库看起来完整。")
bullet("首页右侧 About 旁的齿轮：Description 填上面那句；Topics 填 dsh、dsh-plugin、deepseek-harness、random-text、monkey-typewriter。")
bullet("想发版本的话：右侧 Releases → Draft a new release，Tag 填 v1.0.0，标题填 1.0.0，把 zip 拖进去当附件，然后 Publish release。")

# ── 四、装回 DSH ──
doc.add_heading("四、以后怎么从 GitHub 装回 DSH", level=1)
doc.add_paragraph("仓库里的内容就是插件的完整源码。要装回 DSH：")
step("在 GitHub 仓库页面点 Code → Download ZIP，解压到本地（或者直接 git clone）。")
step("在 DSH 里用插件管理器安装这个目录，install_bundle 的 target 填目录的绝对路径。")
step("装完如果工具列表没刷新，重启 DSH。")

doc.add_paragraph("升级时重复上面的步骤，注意先删掉旧的 dsh-monkey-typewriter 目录再解压新的。")

# ── 五、更新版本 ──
doc.add_heading("五、以后改插件、发新版本", level=1)
bullet("改完代码，把 package.json 里的 version 从 1.0.0 改成 1.0.1，CHANGELOG.md 里加一段。")
bullet("重新打包：压缩整个目录，或者直接在 GitHub 页面上传改过的文件。")
bullet("GitHub 网页上改单个文件也行：打开文件 → 右上角铅笔 → 改完 Commit changes。")

# ── 六、常见问题 ──
doc.add_heading("六、常见问题", level=1)

qa = [
    ("上传后仓库里没有 data 文件夹", "回到上传页面重新拖一次 data 文件夹，它在插件里是必需的。"),
    ("装完工具列表里没有 monkey_typewriter", "重启 DSH。插件是新装的，工具注册要重新加载才稳。"),
    ("设置里看不到插件的配置表单", "重启 DSH 后出现。不填配置也能用，默认值够日常使用。"),
    ("生成的中文读起来怪怪的", "机制本来如此：学者/博士猴子只是每步随机抽 5 个或 10 个字符再挑最合适的，不是语言模型，所以半通不通是正常现象。"),
    ("上传时提示文件太大", "不应该，整个包只有 160KB 左右。如果超了，检查是不是把 jieba-dict.txt 也拖进去了。"),
]
for q, a in qa:
    p = doc.add_paragraph()
    p.add_run(q).bold = True
    doc.add_paragraph(a)

doc.add_paragraph()
p = doc.add_paragraph()
p.add_run("许可：").bold = True
p.add_run("MIT，仓库里的 LICENSE 已经写好，版权人写的是 WwW-city，想改真名直接改那个文件。")

doc.save(OUT)
print("saved:", OUT)

"""Builds a single-file HTML copy of docs/guide/README.md with the screenshots embedded, for sending to
store owners. Handles only the Markdown the guide uses (headings, paragraphs, lists, tables, quotes,
images, links, bold, inline code). Usage: python3 scripts/build-guide.py"""
import base64, html, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs/guide/README.md'
OUT = ROOT / 'docs/guide/店长助理使用指南.html'
TMP = Path(tempfile.mkdtemp(prefix='adda-guide-'))


def image_data(rel: str) -> str:
    """JPEG at most 1440 px wide keeps the file small enough to send by chat."""
    src = (SRC.parent / rel).resolve()
    out = TMP / (src.stem + '.jpg')
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', '-Z', '1440', str(src), '--out', str(out)], check=True, capture_output=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(out.read_bytes()).decode()


def inline(text: str) -> str:
    parts = re.split(r'(`[^`]+`)', text)
    out = []
    for part in parts:
        if part.startswith('`') and part.endswith('`') and len(part) > 1:
            out.append('<code>' + html.escape(part[1:-1]) + '</code>')
            continue
        if re.match(r'\s*</?(p|img)\b', part):  # raw HTML the guide writes on purpose (e.g. the phone image pair)
            out.append(re.sub(r'src="([^"]+)"', lambda m: f'src="{image_data(m.group(1))}"', part))
            continue
        s = html.escape(part, quote=False)
        s = re.sub(r'!\[([^\]]*)\]\(([^)]+)\)', lambda m: f'<figure><img src="{image_data(m.group(2))}" alt="{m.group(1)}"><figcaption>{m.group(1)}</figcaption></figure>', s)
        s = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>', s)
        s = re.sub(r'&lt;(https?://[^&]+)&gt;', r'<a href="\1">\1</a>', s)
        s = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', s)
        out.append(s)
    return ''.join(out)


def convert(md: str) -> str:
    lines, out, i = md.splitlines(), [], 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1; continue
        if line.startswith('#'):
            level = len(line) - len(line.lstrip('#'))
            out.append(f'<h{level}>{inline(line[level:].strip())}</h{level}>'); i += 1; continue
        if line.strip() == '---':
            out.append('<hr>'); i += 1; continue
        if line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')]); i += 1
            head, body = rows[0], [r for r in rows[2:]]
            out.append('<table><thead><tr>' + ''.join(f'<th>{inline(c)}</th>' for c in head) + '</tr></thead><tbody>'
                       + ''.join('<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>' for r in body) + '</tbody></table>')
            continue
        if line.startswith('>'):
            quote = []
            while i < len(lines) and lines[i].startswith('>'):
                quote.append(lines[i][1:].strip()); i += 1
            out.append('<blockquote>' + '<br>'.join(inline(q) for q in quote) + '</blockquote>'); continue
        m = re.match(r'^(\s*)([-*]|\d+\.)\s', line)
        if m:
            tag = 'ol' if m.group(2)[0].isdigit() else 'ul'
            items = []
            while i < len(lines) and re.match(r'^\s*([-*]|\d+\.)\s', lines[i]):
                items.append(re.sub(r'^\s*([-*]|\d+\.)\s', '', lines[i])); i += 1
            out.append(f'<{tag}>' + ''.join(f'<li>{inline(x)}</li>' for x in items) + f'</{tag}>'); continue
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#|\||>|---|\s*([-*]|\d+\.)\s)', lines[i]):
            para.append(lines[i]); i += 1
        text = '\n'.join(para)
        body = inline(text)
        out.append(body if body.lstrip().startswith(('<figure', '<p')) else '<p>' + body.replace('\n', '<br>') + '</p>')
    return '\n'.join(out)


STYLE = """
:root{--ink:#16301f;--green:#123f24;--leaf:#e9f1ea;--line:#d8e3da;--lemon:#fff6c8;--lemon-ink:#7a6100;--muted:#5d7464}
*{box-sizing:border-box}body{margin:0;background:#fbfcf9;color:var(--ink);font:16px/1.75 -apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC","Noto Sans Bengali",sans-serif}
main{max-width:880px;margin:0 auto;padding:56px 24px 96px}
h1{font-size:2.1rem;line-height:1.25;margin:0 0 20px;color:var(--green);letter-spacing:-.01em}
h2{font-size:1.4rem;margin:56px 0 12px;color:var(--green);padding-top:20px;border-top:3px solid var(--green)}
h3{font-size:1.1rem;margin:32px 0 8px}
hr{display:none}
a{color:var(--green);text-underline-offset:3px}
code{background:var(--leaf);padding:1px 6px;border-radius:4px;font-size:.88em}
blockquote{margin:16px 0;padding:12px 16px;background:var(--lemon);border-left:4px solid #e2c200;color:var(--lemon-ink);border-radius:0 6px 6px 0}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:.94rem}
th{text-align:left;background:var(--green);color:#fff;font-weight:600;padding:8px 12px}
td{padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top}
tr:nth-child(even) td{background:#f3f7f3}
figure{margin:20px 0}figure img,p img{max-width:100%;border:1px solid var(--line);border-radius:8px;box-shadow:0 6px 24px rgba(18,63,36,.08)}
figcaption{font-size:.82rem;color:var(--muted);margin-top:6px}
p>img{margin-right:12px}
strong{color:var(--green)}
@media (max-width:640px){main{padding:32px 16px 64px}table{font-size:.86rem}th,td{padding:6px 8px}}
"""

body = convert(SRC.read_text(encoding='utf-8'))
OUT.write_text(f'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
               f'<title>ADDA 店长助理 · 使用指南</title><style>{STYLE}</style></head><body><main>{body}</main></body></html>', encoding='utf-8')
print(OUT, f'{OUT.stat().st_size / 1e6:.1f} MB', file=sys.stderr)

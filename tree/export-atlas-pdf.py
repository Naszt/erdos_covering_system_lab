"""Vector PDF renderer for construction-atlas.js scenes (no screenshot export)."""
import argparse
import json
import math
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A0, landscape
from reportlab.lib.colors import HexColor

parser = argparse.ArgumentParser()
parser.add_argument('scene')
parser.add_argument('output')
parser.add_argument('--stem', default='40-atlas')
args = parser.parse_args()
scene = json.loads(Path(args.scene).read_text(encoding='utf-8'))
output = Path(args.output)
output.mkdir(parents=True, exist_ok=True)

fonts = Path('C:/Windows/Fonts')
fallback = Path('C:/Users/Naszt/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/Library/share/fonts')
pdfmetrics.registerFont(TTFont('Mono', str(fonts / 'CascadiaMono.ttf')))
pdfmetrics.registerFont(TTFont('Han', str(fonts / 'msyh.ttc'), subfontIndex=0))
pdfmetrics.registerFont(TTFont('Symbols', str(fallback / 'DejaVuSans.ttf')))

def draw(page_canvas, items, height):
    for item in items:
        kind = item['type']
        if kind == 'rect':
            page_canvas.setFillColor(HexColor(item['fill']))
            page_canvas.rect(item['x'], height-item['y']-item['height'], item['width'], item['height'], stroke=0, fill=1)
        elif kind == 'line':
            page_canvas.setStrokeColor(HexColor(item['stroke']))
            page_canvas.setLineWidth(item['width'])
            page_canvas.line(item['x1'], height-item['y1'], item['x2'], height-item['y2'])
        elif kind == 'text':
            page_canvas.setFillColor(HexColor(item['fill']))
            x = item['x']
            for char in item['text']:
                font = 'Han' if ord(char) > 0x2e80 else 'Mono'
                if ord(char) not in pdfmetrics.getFont(font).face.charToGlyph:
                    font = 'Symbols'
                if ord(char) not in pdfmetrics.getFont(font).face.charToGlyph:
                    raise ValueError(f'Missing glyph {char!r}')
                page_canvas.setFont(font, item['size'])
                page_canvas.drawString(x, height-item['y'], char)
                x += item['size'] * (1 if ord(char) > 0x2e80 else .62)

pages = scene['pages']
sheet = canvas.Canvas(str(output / f'{args.stem}-a3.pdf'), pagesize=(scene['width'], scene['height']), pageCompression=1)
sheet.setTitle('40 - Complete construction atlas - A3')
sheet.setSubject('Complete symbolic structure; not a proof of coverage. Source: 40.nrec.')
for page in pages:
    draw(sheet, page['items'], page['height'])
    sheet.showPage()
sheet.save()

columns = math.ceil(math.sqrt(len(pages)*scene['height']/scene['width']))
rows = math.ceil(len(pages)/columns)
gap = 18
poster_w = columns*scene['width']+(columns-1)*gap
poster_h = rows*scene['height']+(rows-1)*gap
paper_w, paper_h = landscape(A0)
scale = min((paper_w-60)/poster_w, (paper_h-60)/poster_h)
poster = canvas.Canvas(str(output / f'{args.stem}-poster.pdf'), pagesize=(paper_w, paper_h), pageCompression=1)
poster.setTitle('40 - Complete construction atlas - single A0 sheet')
poster.setSubject('All 25 top-level terms and every referenced definition on one sheet. Structure only, not verified coverage.')
left = (paper_w-poster_w*scale)/2
top = (paper_h-poster_h*scale)/2
for i, page in enumerate(pages):
    x = left+(i % columns)*(scene['width']+gap)*scale
    y = paper_h-top-(i//columns*(scene['height']+gap)+scene['height'])*scale
    poster.saveState()
    poster.translate(x,y)
    poster.scale(scale,scale)
    draw(poster,page['items'],page['height'])
    poster.restoreState()
poster.showPage()
poster.save()
print(json.dumps({'pages_a3':len(pages),'pages_poster':1,'poster_body_pt':round(10*scale,2),'output':str(output)},ensure_ascii=False))

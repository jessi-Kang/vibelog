"""감은 눈(Tabler eye-off) 한 글자짜리 폰트를 만든다 — app/globals.css의 "vl-eye"에 넣은 값.

쓰기: pip install fonttools skia-pathops brotli svgpathtools && python scripts/eye-off-font.py
눈의 세로 가운데는 기준선에서 0.385em 위다 (Noto Sans KR 한글과 숫자의 실제 높이 가운데).
"""
import base64
import io

import pathops
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from svgpathtools import Arc, Line, parse_path

BOX, MID = 1100, 385  # 1em = 1000
K = BOX / 24
PATHS = [
    "M10.585 10.587a2 2 0 0 0 2.829 2.828",
    "M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87",
    "M3 3l18 18",
]


def pt(z):
    return (z.real * K, MID + (12 - z.imag) * K)


out = pathops.Path()
for d in PATHS:
    for sub in parse_path(d).continuous_subpaths():
        p = pathops.Path()
        pen = p.getPen()
        pen.moveTo(pt(sub[0].start))
        for s in sub:
            if isinstance(s, Line):
                pen.lineTo(pt(s.end))
            elif isinstance(s, Arc):
                n = 4
                for i in range(n):
                    a, b = i / n, (i + 1) / n
                    h = (b - a) / 3
                    pen.curveTo(pt(s.point(a) + s.derivative(a) * h), pt(s.point(b) - s.derivative(b) * h), pt(s.point(b)))
            else:
                pen.curveTo(pt(s.control1), pt(s.control2), pt(s.end))
        pen.endPath()
        p.stroke(2 * K, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
        p.convertConicsToQuads()
        out = pathops.op(out, p, pathops.PathOp.UNION)

g = TTGlyphPen(None)
out.draw(Cu2QuPen(g, 1.0, reverse_direction=True))
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder([".notdef", "eye"])
fb.setupCharacterMap({0xE000: "eye"})
fb.setupGlyf({".notdef": TTGlyphPen(None).glyph(), "eye": g.glyph()})
fb.setupHorizontalMetrics({".notdef": (BOX, 0), "eye": (BOX, fb.font["glyf"]["eye"].xMin)})
fb.setupHorizontalHeader(ascent=880, descent=-120)
fb.setupNameTable({"familyName": "vl-eye", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=880, sTypoDescender=-120, usWinAscent=1000, usWinDescent=200)
fb.setupPost()
fb.font.flavor = "woff2"
buf = io.BytesIO()
fb.save(buf)
print(base64.b64encode(buf.getvalue()).decode())

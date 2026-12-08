# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]
# ///
"""Build one course figure: turn a figure source (.figure.xml) into an SVG.

Usage: uv run --script build-figure.py <source.figure.xml> <out.svg>

The source is a small XML file. The root <figure> carries the canvas and the
chrome (background, title, subtitle, stripe band). Its children are either
macros (t, card, node, group, arrow, pill, chip, badge, mark, terminal) or raw
SVG elements, all in absolute canvas coordinates. style-guide.md beside this
file describes them, and figures.ts is the command that runs this script.

Lines are wrapped by measuring the text with Pillow in the macOS system fonts,
so the script runs only on macOS, and another Pillow release can wrap a line
differently. The published figures were built with the release pinned above.
"""
import html
import os
import re
import sys
import xml.etree.ElementTree as ET

from PIL import ImageFont

PALETTE = {
    'red': '#DC3A1E', 'orange': '#F48743', 'peach': '#FBD2AD',
    'deep-teal': '#285962', 'deep-navy': '#0C2D40',
    'navy': '#05264F', 'blue': '#186B8C', 'teal': '#2B8D99', 'plum': '#4F054B',
    'ink': '#333333', 'muted': '#666666', 'white': '#FFFFFF',
    'paper': '#FDFBF9', 'cream': '#FCF7ED', 'graph': '#F0E9D9', 'graph-line': '#C2C8BD',
    'rule': '#D9D0BE', 'black': '#131313', 'coral': '#FF9D6E', 'apricot': '#FFC897',
    'tint-red': '#FBE7E4', 'tint-orange': '#FEF1E8', 'tint-peach': '#FDE9D6',
    'tint-teal': '#E3F0F2', 'tint-navy': '#E1E5EA', 'tint-blue': '#E3EDF1', 'tint-plum': '#EAE1E9',
}
LIGHT_FILLS = {'orange', 'coral', 'peach', 'apricot', 'cream', 'paper', 'white', 'graph', 'tint-red', 'tint-orange',
               'tint-peach', 'tint-teal', 'tint-navy', 'tint-blue', 'tint-plum'}
BACKGROUNDS = {
    'dots': ('#FDFBF9', 'url(#bg-dots)'),
    'grid': ('#F0E9D9', 'url(#bg-grid)'),
    'chevron': ('#FFFFFF', 'url(#bg-chevron)'),
    'dark': ('#131313', 'url(#bg-dark)'),
    'plain': ('#FDFBF9', None),
}
CLASSES = {
    'title': dict(size=30, weight=700, lh=35, tracking=-0.3),
    'subtitle': dict(size=17, weight=700, lh=23),
    'h': dict(size=17, weight=700, lh=22),
    'big': dict(size=22, weight=700, lh=28),
    'label': dict(size=15, weight=700, lh=19),
    'body': dict(size=15, weight=400, lh=21),
    'small': dict(size=13, weight=400, lh=18),
    'over': dict(size=12, weight=700, lh=16, tracking=1.3, upper=True),
    'mono': dict(size=13, weight=400, lh=18, family='mono'),
    'num': dict(size=15, weight=700, lh=15),
    'stat': dict(size=40, weight=700, lh=44),
    'quote': dict(size=24, weight=500, lh=32),
}
INLINE = {'em', 'b', 'key', 'code'}
MACROS = {'t', 'card', 'node', 'group', 'arrow', 'pill', 'chip', 'badge', 'mark', 'terminal'}
HN = '/System/Library/Fonts/HelveticaNeue.ttc'
FACE_FILES = {
    'hn400': (HN, 0), 'hn500': (HN, 10), 'hn700': (HN, 1),
    'ar400': ('/System/Library/Fonts/Supplemental/Arial.ttf', 0),
    'ar700': ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 0),
    'geo': ('/System/Library/Fonts/Supplemental/Georgia Bold Italic.ttf', 0),
}
_faces = {}


class FigureError(Exception):
    pass


class MissingFontError(FigureError):
    pass


def face(key):
    if key not in _faces:
        path, index = FACE_FILES[key]
        try:
            _faces[key] = ImageFont.truetype(path, 200, index=index)
        except OSError:
            raise MissingFontError('the builder measures text with the macOS system fonts, and %s is missing' % path)
    return _faces[key]


def text_width(text, size, weight=400, family='sans', tracking=0.0):
    """Width in px, taking the wider of Helvetica Neue and Arial so a line fits under both."""
    if not text:
        return 0.0
    if family == 'mono':
        width = 0.602 * size * len(text)
    elif family == 'serif':
        width = face('geo').getlength(text) * size / 200
    else:
        key = 700 if weight >= 700 else 500 if weight >= 500 else 400
        helvetica = face('hn%d' % key).getlength(text)
        arial = face('ar700' if weight >= 500 else 'ar400').getlength(text)
        width = max(helvetica, arial) * size / 200
    return width + tracking * len(text)


def esc(value):
    return html.escape(str(value), quote=True)


def n(value):
    text = ('%.2f' % float(value)).rstrip('0').rstrip('.')
    return '0' if text == '-0' else text


def color(name, default=None):
    if name is None:
        name = default
    if name is None:
        return None
    if name in PALETTE:
        return PALETTE[name]
    if name in ('none', 'transparent'):
        return 'none'
    if re.fullmatch(r'#[0-9A-Fa-f]{6}', name):
        return name.upper()
    raise FigureError('unknown color "%s". Use a palette name: %s' % (name, ', '.join(sorted(PALETTE))))


def num(attrs, key, default=None, required=False, where=''):
    if key not in attrs:
        if required:
            raise FigureError('<%s> needs a %s attribute' % (where, key))
        return default
    try:
        return float(attrs[key])
    except ValueError:
        raise FigureError('<%s %s="%s"> is not a number' % (where, key, attrs[key]))


def flag(attrs, key):
    return attrs.get(key, 'false').lower() in ('true', '1', 'yes')


# ---------------------------------------------------------------- text engine

def runs_of(element):
    runs = []

    def add(text, style):
        if text:
            runs.append((text, style))

    add(element.text, None)
    for child in element:
        if child.tag == 'br':
            runs.append(('\n', 'br'))
        elif child.tag in INLINE:
            add(''.join(child.itertext()), child.tag)
        else:
            raise FigureError('<%s> is not allowed inside text. Inline tags: em, b, key, code, br' % child.tag)
        add(child.tail, None)
    return runs


def words_of(runs, upper):
    """Split runs into words. A word is a list of (text, style) atoms with no space between them."""
    words, current, pending_space = [], [], False

    def close():
        nonlocal current
        if current:
            words.append(current)
            current = []

    for text, style in runs:
        if style == 'br':
            close()
            words.append('br')
            pending_space = False
            continue
        if upper and style != 'code':
            text = text.upper()
        if style == 'code':
            token = ' '.join(text.split())
            if not token:
                continue
            if text[:1].isspace():
                pending_space = True
            if pending_space:
                close()
            current.append((token, style))
            pending_space = text[-1:].isspace()
            continue
        for piece in re.findall(r'\s+|\S+', text):
            if piece.isspace():
                pending_space = True
                continue
            if pending_space:
                close()
            current.append((piece, style))
            pending_space = False
    close()
    return words


def atom_width(text, style, size, weight, family, tracking):
    if style == 'em':
        return text_width(text, size, 700, 'serif')
    if style in ('b', 'key'):
        return text_width(text, size, 700, 'sans', tracking)
    if style == 'code':
        return text_width(text, size * 0.88, 400, 'mono')
    return text_width(text, size, weight, family, tracking)


def layout_text(runs, cls, size=None, w=None):
    meta = CLASSES[cls]
    size = float(size or meta['size'])
    weight, family = meta['weight'], meta.get('family', 'sans')
    tracking, upper = meta.get('tracking', 0.0), meta.get('upper', False)
    space = text_width(' ', size, weight, family, tracking) or size * 0.28
    if family == 'mono':
        space = 0.602 * size
    lines, line, width = [], [], 0.0
    for word in words_of(runs, upper):
        if word == 'br':
            lines.append((line, width))
            line, width = [], 0.0
            continue
        word_width = sum(atom_width(t, s, size, weight, family, tracking) for t, s in word)
        if line and w is not None and width + space + word_width > w:
            lines.append((line, width))
            line, width = [], 0.0
        width += (space if line else 0.0) + word_width
        line.append(word)
    if line or not lines:
        lines.append((line, width))
    return lines, size


def line_markup(words):
    pieces = []
    for index, word in enumerate(words):
        if index:
            previous_style = words[index - 1][-1][1]
            next_style = word[0][1]
            pieces.append((previous_style if previous_style == next_style and previous_style else None, ' '))
        pieces.extend((style, text) for text, style in word)
    merged = []
    for style, text in pieces:
        if merged and merged[-1][0] == style:
            merged[-1] = (style, merged[-1][1] + text)
        else:
            merged.append((style, text))
    out = []
    for style, text in merged:
        out.append(esc(text) if style is None else '<tspan class="i-%s">%s</tspan>' % (style, esc(text)))
    return ''.join(out)


def text_svg(runs, cls='body', x=None, y=None, cx=None, cy=None, w=None, anchor=None, tone=None,
             size=None, lh=None, maxlines=None, extra='', bold=False):
    if cls not in CLASSES:
        raise FigureError('unknown text class "%s". Use one of: %s' % (cls, ', '.join(CLASSES)))
    meta = CLASSES[cls]
    lines, size = layout_text(runs, cls, size, w)
    scale = size / meta['size']
    lh = float(lh) if lh is not None else round(meta['lh'] * scale, 1)
    if cx is not None:
        x, anchor = cx, 'middle'
    if x is None:
        raise FigureError('text needs x or cx')
    count = len(lines)
    if maxlines is not None and count > int(maxlines):
        raise FigureError('text wraps to %d lines, more than maxlines=%s: "%s"' % (
            count, maxlines, ' '.join(t for word in lines[0][0] for t, _ in word)[:60]))
    if cy is not None:
        y = cy - (count - 1) * lh / 2 + size * 0.35
    if y is None:
        raise FigureError('text needs y or cy')
    attrs = ['class="t-%s"' % cls, 'x="%s"' % n(x), 'y="%s"' % n(y)]
    if anchor and anchor != 'start':
        attrs.append('text-anchor="%s"' % anchor)
    styles = []
    if tone:
        styles.append('fill:%s' % color(tone))
    if abs(size - meta['size']) > 0.01:
        styles.append('font-size:%spx' % n(size))
    if bold:
        styles.append('font-weight:700')
    if styles:
        attrs.append('style="%s"' % ';'.join(styles))
    if extra:
        attrs.append(extra)
    spans = []
    for index, (words, _) in enumerate(lines):
        spans.append('<tspan x="%s" dy="%s">%s</tspan>' % (n(x), n(0 if index == 0 else lh), line_markup(words)))
    svg = '<text %s>%s</text>' % (' '.join(attrs), ''.join(spans))
    info = dict(lines=count, width=max(width for _, width in lines), first=y, last=y + (count - 1) * lh, lh=lh,
                size=size)
    return svg, info


# -------------------------------------------------------------------- macros

def render_t(element, context):
    a = element.attrib
    svg, _ = text_svg(runs_of(element), cls=a.get('class', 'body'), x=num(a, 'x', where='t'),
                      y=num(a, 'y', where='t'), cx=num(a, 'cx', where='t'), cy=num(a, 'cy', where='t'),
                      w=num(a, 'w', where='t'), anchor=a.get('anchor'), tone=a.get('tone'),
                      size=num(a, 'size', where='t'), lh=num(a, 'lh', where='t'), maxlines=a.get('maxlines'))
    return svg


def card_shapes(x, y, w, h, accent, fill, stroke, dashed, shadow, rx, kind='card'):
    out = []
    fill_hex, stroke_hex = color(fill, 'white'), color(stroke, 'rule')
    accent_hex = color(accent) if accent and accent != 'none' else None
    dash = ' stroke-dasharray="6 5"' if dashed else ''
    filt = ' filter="url(#shadow)"' if shadow and not dashed else ''
    if accent_hex:
        bar = 6
        out.append('<rect x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"%s/>' % (
            n(x), n(y), n(w), n(h), n(rx), accent_hex, filt))
        out.append('<path d="M%s %sH%sV%sa%s %s 0 0 1 -%s %sH%sa%s %s 0 0 1 -%s -%sZ" fill="%s"/>' % (
            n(x), n(y + bar), n(x + w), n(y + h - rx), n(rx), n(rx), n(rx), n(rx), n(x + rx), n(rx), n(rx),
            n(rx), n(rx), fill_hex))
        out.append('<rect data-box="%s" data-surface="%s" x="%s" y="%s" width="%s" height="%s" rx="%s" fill="none" '
                   'stroke="%s" stroke-width="1"%s/>' % (kind, fill_hex, n(x), n(y), n(w), n(h), n(rx), stroke_hex,
                                                        dash))
    else:
        out.append('<rect data-box="%s" data-surface="%s" x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s" '
                   'stroke="%s" stroke-width="%s"%s%s/>' % (kind, fill_hex, n(x), n(y), n(w), n(h), n(rx), fill_hex,
                                                           stroke_hex, '1.5' if dashed else '1', dash, filt))
    return out


def box_args(a, where):
    return (num(a, 'x', required=True, where=where), num(a, 'y', required=True, where=where),
            num(a, 'w', required=True, where=where), num(a, 'h', required=True, where=where))


def render_card(element, context):
    a = element.attrib
    x, y, w, h = box_args(a, 'card')
    out = ['<g>']
    out += card_shapes(x, y, w, h, a.get('accent'), a.get('fill'), a.get('stroke'), flag(a, 'dashed'),
                       a.get('shadow', 'true') != 'false', num(a, 'rx', 10))
    out += [render(child, context) for child in element]
    out.append('</g>')
    return '\n'.join(out)


def badge_svg(cx, cy, label, fill='red', r=13):
    fill_hex = color(fill)
    tone = 'navy' if fill in LIGHT_FILLS else 'white'
    size = 15 if len(str(label)) < 2 else 13
    return ('<g><circle data-box="badge" data-surface="%s" cx="%s" cy="%s" r="%s" fill="%s"/>'
            '<text class="t-num" x="%s" y="%s" text-anchor="middle" style="fill:%s;font-size:%spx">%s</text></g>' % (
                fill_hex, n(cx), n(cy), n(r), fill_hex, n(cx), n(cy + size * 0.36), color(tone), size, esc(label)))


def render_badge(element, context):
    a = element.attrib
    return badge_svg(num(a, 'cx', required=True, where='badge'), num(a, 'cy', required=True, where='badge'),
                     a.get('n', ''), a.get('color', 'red'), num(a, 'r', 13))


def render_node(element, context):
    a = element.attrib
    x, y, w, h = box_args(a, 'node')
    accent = a.get('accent')
    has_accent = bool(accent) and accent != 'none'
    out = ['<g>']
    out += card_shapes(x, y, w, h, accent, a.get('fill'), a.get('stroke'), flag(a, 'dashed'),
                       a.get('shadow', 'true') != 'false', num(a, 'rx', 10))
    title_runs = [(a['title'], None)] if a.get('title') else None
    detail_element = element.find('detail')
    detail_runs = runs_of(detail_element) if detail_element is not None else (
        [(a['detail'], None)] if a.get('detail') else None)
    title_class = a.get('title-class', 'label')
    detail_class = a.get('detail-class', 'small')
    tone = a.get('tone')
    pad = num(a, 'pad', 16)
    top = y + (6 if has_accent else 0)
    inner_h = h - (6 if has_accent else 0)
    badge = a.get('n')
    if a.get('align', 'left') == 'center':
        tw = w - 2 * pad
        title_lines = layout_text(title_runs, title_class, None, tw)[0] if title_runs else []
        detail_lines = layout_text(detail_runs, detail_class, None, tw)[0] if detail_runs else []
        tlh, dlh = CLASSES[title_class]['lh'], CLASSES[detail_class]['lh']
        tsize, dsize = CLASSES[title_class]['size'], CLASSES[detail_class]['size']
        gap = 5 if title_lines and detail_lines else 0
        block = (len(title_lines) * tlh if title_lines else 0) + gap + (len(detail_lines) * dlh if detail_lines else 0)
        cursor = top + (inner_h - block) / 2
        if title_runs:
            svg, _ = text_svg(title_runs, title_class, cx=x + w / 2, y=cursor + tsize * 0.86 + (tlh - tsize) / 2,
                              w=tw, tone=tone)
            out.append(svg)
            cursor += len(title_lines) * tlh + gap
        if detail_runs:
            svg, _ = text_svg(detail_runs, detail_class, cx=x + w / 2,
                              y=cursor + dsize * 0.86 + (dlh - dsize) / 2, w=tw,
                              tone=a.get('detail-tone'))
            out.append(svg)
    else:
        left = x + pad + (30 if badge else 0)
        tw = x + w - pad - left
        cursor = top + pad + 13
        if badge:
            out.append(badge_svg(x + pad + 11, top + pad + 8, badge, a.get('badge-color', accent or 'red'), 12))
        if title_runs:
            svg, info = text_svg(title_runs, title_class, x=left, y=cursor, w=tw, tone=tone)
            out.append(svg)
            cursor = info['last'] + 21
        if detail_runs:
            svg, info = text_svg(detail_runs, detail_class, x=x + pad if not badge else left, y=cursor,
                                 w=(w - 2 * pad) if not badge else tw, tone=a.get('detail-tone'))
            out.append(svg)
    if a.get('chip'):
        out.append(chip_svg(a['chip'], x=x + pad, y=y + h - pad - 24))
    out += [render(child, context) for child in element if child.tag != 'detail']
    out.append('</g>')
    return '\n'.join(out)


def render_group(element, context):
    a = element.attrib
    x, y, w, h = box_args(a, 'group')
    stroke = color(a.get('color'), 'blue')
    fill = a.get('fill', 'white')
    opacity = a.get('opacity', '0.6' if fill == 'white' else '1')
    dash = ' stroke-dasharray="7 5"' if flag(a, 'dashed') else ''
    surface = context['surface'] if color(fill) == 'none' else color(fill)
    out = ['<g>', '<rect data-box="group" data-surface="%s" x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s" '
           'fill-opacity="%s" stroke="%s" stroke-width="1.5"%s/>' % (surface, n(x), n(y), n(w), n(h),
                                                                      n(num(a, 'rx', 14)), color(fill), opacity,
                                                                      stroke, dash)]
    if a.get('label'):
        svg, _ = text_svg([(a['label'], None)], 'over', x=x + 16, y=y + 25, tone=a.get('color', 'blue'))
        out.append(svg)
    out += [render(child, context) for child in element]
    out.append('</g>')
    return '\n'.join(out)


def render_arrow(element, context):
    a = element.attrib
    name = a.get('color', 'deep-navy')
    stroke = color(name)
    if 'd' in a:
        d = a['d']
    else:
        x1, y1 = num(a, 'x1', required=True, where='arrow'), num(a, 'y1', required=True, where='arrow')
        x2, y2 = num(a, 'x2', required=True, where='arrow'), num(a, 'y2', required=True, where='arrow')
        d = 'M%s %sL%s %s' % (n(x1), n(y1), n(x2), n(y2))
    context['markers'].add(name)
    attrs = ['data-edge="1"', 'd="%s"' % esc(d), 'fill="none"', 'stroke="%s"' % stroke,
             'stroke-width="%s"' % ('3' if flag(a, 'thick') else '2'), 'stroke-linejoin="round"']
    if flag(a, 'dashed'):
        attrs.append('stroke-dasharray="6 5"')
    if a.get('head', 'true') != 'false':
        attrs.append('marker-end="url(#ah-%s)"' % name)
    if flag(a, 'both'):
        attrs.append('marker-start="url(#ah-%s)"' % name)
    out = ['<path %s/>' % ' '.join(attrs)]
    if a.get('label'):
        lx, ly = num(a, 'lx', required=True, where='arrow label'), num(a, 'ly', required=True, where='arrow label')
        label_class = a.get('label-class', 'small')
        svg, info = text_svg([(a['label'], None)], label_class, cx=lx, y=ly, tone=a.get('label-tone', name),
                             extra='data-edge-label="1"', bold=True)
        width = text_width(a['label'], CLASSES[label_class]['size'], 700) + 10
        size = CLASSES[label_class]['size']
        out.insert(1, '<rect x="%s" y="%s" width="%s" height="%s" rx="3" fill="%s" fill-opacity="0.94"/>' % (
            n(lx - width / 2), n(ly - size * 0.95), n(width), n(size * 1.35), context['surface']))
        out.append(svg)
    return '\n'.join(out)


def render_pill(element, context):
    a = element.attrib
    label = ' '.join(''.join(element.itertext()).split())
    h = num(a, 'h', 26)
    size = num(a, 'size', 13)
    w = num(a, 'w', text_width(label, size, 700) + 26)
    x = num(a, 'cx') - w / 2 if 'cx' in a else num(a, 'x', required=True, where='pill')
    y = num(a, 'y', required=True, where='pill')
    name = a.get('color', 'navy')
    outline = flag(a, 'outline')
    tone = a.get('tone', name if outline else ('navy' if name in LIGHT_FILLS else 'white'))
    surface = color(a.get('surface'), 'white') if outline else color(name)
    rect = '<rect data-box="pill" data-surface="%s" x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"%s/>' % (
        surface, n(x), n(y), n(w), n(h), n(h / 2), surface if outline else color(name),
        ' stroke="%s" stroke-width="1.5"' % color(name) if outline else '')
    text = '<text class="t-label" x="%s" y="%s" text-anchor="middle" style="font-size:%spx;fill:%s">%s</text>' % (
        n(x + w / 2), n(y + h / 2 + size * 0.36), n(size), color(tone), esc(label))
    return '<g>%s%s</g>' % (rect, text)


def chip_svg(label, x=None, y=0.0, cx=None, dark=False, h=24.0, fill=None, tone=None, pad=10.0):
    size = 13
    w = 0.602 * size * len(label) + 2 * pad
    if cx is not None:
        x = cx - w / 2
    fill_hex = color(fill, 'deep-navy' if dark else 'tint-navy')
    tone_hex = color(tone, 'cream' if dark else 'deep-navy')
    return ('<g><rect data-box="chip" data-surface="%s" x="%s" y="%s" width="%s" height="%s" rx="5" fill="%s"/>'
            '<text class="t-mono" x="%s" y="%s" style="fill:%s">%s</text></g>' % (
                fill_hex, n(x), n(y), n(w), n(h), fill_hex, n(x + pad), n(y + h / 2 + size * 0.34), tone_hex,
                esc(label)))


def render_chip(element, context):
    a = element.attrib
    label = ' '.join(''.join(element.itertext()).split())
    if 'x' not in a and 'cx' not in a:
        raise FigureError('<chip> needs x or cx')
    return chip_svg(label, x=num(a, 'x'), y=num(a, 'y', required=True, where='chip'), cx=num(a, 'cx'),
                    dark=flag(a, 'dark'), h=num(a, 'h', 24), fill=a.get('fill'), tone=a.get('tone'), pad=num(a, 'pad', 10))


def render_mark(element, context):
    a = element.attrib
    cx, cy = num(a, 'cx', required=True, where='mark'), num(a, 'cy', required=True, where='mark')
    r = num(a, 'r', 11)
    kind = a.get('kind', 'check')
    s = r / 11.0
    if kind == 'check':
        fill, glyph = 'teal', 'M%s %sl%s %sl%s %s' % (n(cx - 5 * s), n(cy + 0.5 * s), n(3.4 * s), n(3.6 * s),
                                                       n(6.4 * s), n(-7.4 * s))
    elif kind == 'cross':
        fill, glyph = 'red', 'M%s %sl%s %sM%s %sl%s %s' % (n(cx - 4.2 * s), n(cy - 4.2 * s), n(8.4 * s), n(8.4 * s),
                                                           n(cx + 4.2 * s), n(cy - 4.2 * s), n(-8.4 * s), n(8.4 * s))
    elif kind == 'warn':
        fill, glyph = 'orange', 'M%s %sv%sM%s %sv%s' % (n(cx), n(cy - 5.5 * s), n(6 * s), n(cx), n(cy + 3.6 * s),
                                                        n(1.6 * s))
    else:
        raise FigureError('<mark kind="%s">: use check, cross or warn' % kind)
    fill = a.get('color', fill)
    return ('<g><circle cx="%s" cy="%s" r="%s" fill="%s"/><path d="%s" fill="none" stroke="#FFFFFF" '
            'stroke-width="%s" stroke-linecap="round" stroke-linejoin="round"/></g>' % (
                n(cx), n(cy), n(r), color(fill), glyph, n(2.2 * s)))


def render_terminal(element, context):
    a = element.attrib
    x, y, w, h = box_args(a, 'terminal')
    out = ['<g>', '<rect data-box="card" data-surface="#0C2D40" x="%s" y="%s" width="%s" height="%s" rx="10" '
           'fill="#0C2D40" filter="url(#shadow)"/>' % (n(x), n(y), n(w), n(h))]
    for index, name in enumerate(('red', 'orange', 'peach')):
        out.append('<circle cx="%s" cy="%s" r="4" fill="%s"/>' % (n(x + 18 + index * 13), n(y + 16), PALETTE[name]))
    if a.get('title'):
        out.append('<text class="t-mono" x="%s" y="%s" text-anchor="middle" style="fill:#FBD2AD;font-size:12px">'
                   '%s</text>' % (n(x + w / 2), n(y + 20), esc(a['title'])))
    cursor = y + 46
    for line in element.findall('l'):
        tone = line.attrib.get('tone', 'cream')
        text = ''.join(line.itertext())
        out.append('<text class="t-mono" x="%s" y="%s" style="fill:%s" xml:space="preserve">%s</text>' % (
            n(x + 16), n(cursor), color(tone), esc(text)))
        cursor += 19
    out.append('</g>')
    return '\n'.join(out)


RENDERERS = {'t': render_t, 'card': render_card, 'node': render_node, 'group': render_group,
             'arrow': render_arrow, 'pill': render_pill, 'chip': render_chip, 'badge': render_badge,
             'mark': render_mark, 'terminal': render_terminal}
FORBIDDEN = {'script', 'foreignObject', 'image', 'style', 'a', 'use', 'iframe'}


def swap_palette(value):
    return re.sub(r'\$([a-z-]+)', lambda match: color(match.group(1)), value)


def render_raw(element, context):
    if element.tag in FORBIDDEN:
        raise FigureError('<%s> is not allowed in a figure' % element.tag)
    attrs = ''.join(' %s="%s"' % (key, esc(swap_palette(value))) for key, value in element.attrib.items())
    inner = esc(element.text) if element.text and element.text.strip() else ''
    for child in element:
        inner += render(child, context)
        if child.tail and child.tail.strip():
            inner += esc(child.tail)
    if not inner:
        return '<%s%s/>' % (element.tag, attrs)
    return '<%s%s>%s</%s>' % (element.tag, attrs, inner, element.tag)


def render(element, context):
    if element.tag in RENDERERS:
        return RENDERERS[element.tag](element, context)
    return render_raw(element, context)


# --------------------------------------------------------------------- chrome

STYLE = '''
text { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; fill: #333333; }
.t-title { font-size: 30px; font-weight: 700; fill: #DC3A1E; letter-spacing: -0.3px; }
.t-subtitle { font-size: 17px; font-weight: 700; fill: #05264F; }
.t-h { font-size: 17px; font-weight: 700; fill: #05264F; }
.t-big { font-size: 22px; font-weight: 700; fill: #05264F; }
.t-label { font-size: 15px; font-weight: 700; fill: #05264F; }
.t-body { font-size: 15px; }
.t-small { font-size: 13px; }
.t-over { font-size: 12px; font-weight: 700; letter-spacing: 1.3px; fill: #186B8C; }
.t-mono { font-family: Menlo, Consolas, "Liberation Mono", "Courier New", monospace; font-size: 13px; fill: #0C2D40; }
.t-num { font-size: 15px; font-weight: 700; fill: #FFFFFF; }
.t-stat { font-size: 40px; font-weight: 700; fill: #DC3A1E; }
.t-quote { font-size: 24px; font-weight: 500; fill: #186B8C; }
.i-em { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 700; fill: #DC3A1E; }
.i-b { font-weight: 700; }
.i-key { font-weight: 700; fill: #2B8D99; }
.i-code { font-family: Menlo, Consolas, "Liberation Mono", "Courier New", monospace; font-size: 0.88em; }
'''.strip()

PATTERNS = '''
<pattern id="bg-dots" width="21" height="21" patternUnits="userSpaceOnUse"><circle cx="5.25" cy="5.25" r="1.3" fill="#E7EDF0"/><circle cx="15.75" cy="15.75" r="1.3" fill="#FBE9E5"/></pattern>
<pattern id="bg-grid" width="23" height="23" patternUnits="userSpaceOnUse"><path d="M23 0.5H0.5V23" fill="none" stroke="#C2C8BD" stroke-width="1"/></pattern>
<pattern id="bg-chevron" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M0 22L22 0H44V22L22 44V22Z" fill="#FCF7ED"/></pattern>
<pattern id="bg-dark" width="50" height="50" patternUnits="userSpaceOnUse"><circle cx="12.5" cy="12.5" r="5.5" fill="#05264F"/><circle cx="37.5" cy="37.5" r="5.5" fill="#58170C"/></pattern>
<filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0C2D40" flood-opacity="0.16"/></filter>
'''.strip()

STRIPES = ('#DC3A1E', '#F48743', '#FBD2AD', '#285962', '#0C2D40')


def build(source_path):
    try:
        root = ET.parse(source_path).getroot()
    except ET.ParseError as error:
        raise FigureError('the source is not well-formed XML: %s (escape & as &amp; and < as &lt;)' % error)
    if root.tag != 'figure':
        raise FigureError('the root element must be <figure>')
    a = root.attrib
    figure_id = a.get('id') or os.path.basename(source_path).split('.')[0]
    width, height = int(num(a, 'width', 800)), int(num(a, 'height', required=True, where='figure'))
    background = a.get('bg', 'dots')
    if background not in BACKGROUNDS:
        raise FigureError('bg must be one of: %s' % ', '.join(BACKGROUNDS))
    base, pattern = BACKGROUNDS[background]
    dark = background == 'dark'
    stripe = a.get('stripe', 'true') != 'false'
    context = {'markers': set(), 'surface': base, 'dark': dark}
    title, subtitle = a.get('title', '').strip(), a.get('subtitle', '').strip()
    if not title:
        raise FigureError('<figure> needs a title')
    alt_element = root.find('alt')
    alt = ' '.join(''.join(alt_element.itertext()).split()) if alt_element is not None else ''
    if not alt:
        raise FigureError('<figure> needs an <alt> child with the full description of the figure')
    if any(character in alt for character in '[]"`'):
        raise FigureError('<alt> becomes the alt text of a Markdown image, so it cannot contain '
                          'square brackets, double quotes or backticks')
    margin = 40
    head = []
    svg, info = text_svg([(title, None)], 'title', x=margin, y=58, w=width - 2 * margin, maxlines=2,
                         tone='white' if dark else None)
    head.append(svg)
    cursor = info['last']
    if subtitle:
        svg, info = text_svg([(subtitle, None)], 'subtitle', x=margin, y=cursor + 28, w=width - 2 * margin,
                             maxlines=2, tone='peach' if dark else None)
        head.append(svg)
        cursor = info['last']
    content_top = cursor + 26
    content_bottom = height - (20 if stripe else 0) - 24
    body = [render(child, context) for child in root if child.tag != 'alt']
    markers = []
    for name in sorted(context['markers']):
        markers.append('<marker id="ah-%s" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="11" markerHeight="11" '
                       'orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0.6L10 5L0 9.4Z" '
                       'fill="%s"/></marker>' % (name, color(name)))
    out = ['<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" role="img" '
           'aria-labelledby="figure-title figure-description" data-surface="%s">' % (width, height, width, height,
                                                                                    base),
           '<title id="figure-title">%s</title>' % esc(title),
           '<desc id="figure-description">%s</desc>' % esc(alt),
           '<defs>', '<style>%s</style>' % STYLE, PATTERNS, '\n'.join(markers), '</defs>',
           '<rect width="%d" height="%d" fill="%s"/>' % (width, height, base)]
    if pattern:
        out.append('<rect width="%d" height="%d" fill="%s"/>' % (width, height, pattern))
    out += head
    out += body
    if stripe:
        for index, stripe_color in enumerate(STRIPES):
            out.append('<rect x="0" y="%d" width="%d" height="4" fill="%s"/>' % (height - 20 + index * 4, width,
                                                                                 stripe_color))
    out.append('</svg>')
    return figure_id, '\n'.join(part for part in out if part) + '\n', alt, (content_top, content_bottom, width, height)


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    try:
        figure_id, svg, _, (top, bottom, width, height) = build(sys.argv[1])
    except MissingFontError as error:
        print('BUILD ERROR: %s' % error)
        sys.exit(3)
    except FigureError as error:
        print('BUILD ERROR: %s' % error)
        sys.exit(2)
    with open(sys.argv[2], 'w', encoding='utf-8') as handle:
        handle.write(svg)
    print('built %s (%dx%d). Content area: x 40 to %d, y %d to %d.' % (figure_id, width, height, width - 40, top,
                                                                      bottom))


if __name__ == '__main__':
    main()

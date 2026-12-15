"""src/ 템플릿 → public/*.html 만들기 (머리말·메뉴·바닥글을 한곳에서 관리)
실행: python3 tools/build_pages.py
"""
import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
read = lambda p: open(P(p), encoding='utf-8').read()

NAV = [('cars', '/cars.html', '신차 장기렌트'), ('instant', '/instant.html', '즉시출고'), ('used', '/used.html', '중고렌트'),
       ('self', '/self-quote.html', '셀프 견적'), ('verify', '/verify.html', '견적 검증'), ('tv', '/#tv', '방송')]
OUT = {'index': 'index.html', 'cars': 'cars.html', 'instant': 'instant.html', 'used': 'used.html', 'used-car': 'used-car.html',
       'self-quote': 'self-quote.html', 'verify': 'verify.html', 'apply': 'apply.html'}

head, header, footer, modal, apply = (read(f'src/partials/{n}.html') for n in ('head', 'header', 'footer', 'car-modal', 'apply'))

for src, out in OUT.items():
    body = read(f'src/pages/{src}.html')
    m = re.match(r'<!-- page: (.*?) \| title: (.*?) \| desc: (.*?) \| modal: (\d) -->\n', body)
    page, title, desc, use_modal = m.groups()
    body = body[m.end():].replace('{{apply}}', apply)
    active = {'used-car': 'used'}.get(page, page)
    nav = '\n'.join(f'      <a href="{h}"{" aria-current=\"page\"" if k == active else ""}>{"<b>" + t + "</b>" if k == "cars" else t}</a>' for k, h, t in NAV)
    mnav = ''.join(f'<a href="{h}">{t}</a>' for k, h, t in NAV)
    hdr = header.replace('{{nav}}', nav).replace('{{mnav}}', mnav).replace('{{req_cur}}', ' aria-current="page"' if page == 'apply' else '')
    html = ('<!doctype html>\n<html lang="ko" data-theme="blue">\n<head>\n' + head.replace('{{title}}', title).replace('{{desc}}', desc) +
            '</head>\n<body data-page="' + page + '">\n\n' + hdr + '\n' + body.rstrip() + '\n\n' + footer + (modal if use_modal == '1' else '') + '</body>\n</html>\n')
    open(P('public', out), 'w', encoding='utf-8').write(html)
    print('built', out)

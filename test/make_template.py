"""Schema.gs의 탭·열·처음 값으로 엑셀 템플릿을 만든다.
python3 test/make_template.py <schema.json> <out.xlsx>"""
import json, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.comments import Comment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
SCHEMA, SEED, EDIT, NOTES, W = d['SCHEMA'], d['SEED'], d['EDITABLE_TABS'], d['TAB_NOTES'], d['COL_WIDTHS']
FONT = 'Arial'
YELLOW, GREY = PatternFill('solid', fgColor='FFE9A8'), PatternFill('solid', fgColor='E4E4E4')
INPUT = PatternFill('solid', fgColor='FFF8E1')
thin = Side(style='thin', color='1D1A14')

wb = Workbook()
guide = wb.active
guide.title = '안내'
rows = [
    ('우리 학년 책장 — 시트 템플릿', None),
    ('이 파일을 구글 드라이브에 올려 구글 스프레드시트로 연 뒤, [확장 프로그램 > Apps Script]에 코드를 붙여넣습니다. 자세한 순서는 README.md를 보세요.', None),
    ('', None),
    ('색', '뜻'),
    ('노란 탭', '선생님이 채우거나 고치는 탭 (설정, 사용자, 관심 주제, 아이 말, 검색어 사전, 책의 종류, 활동, 책 분류, 책)'),
    ('회색 탭', '앱이 쓰는 탭. 손으로 고치지 않습니다. 부적절한 기록은 독서 기록 탭의 숨김 칸에 Y만 넣습니다'),
    ('연노랑 칸', '설정 탭에서 학교마다 바꾸는 값'),
    ('', None),
    ('처음 할 일', None),
    ('1', '설정 탭: 학교 이름, 현재 학년도, 학년별 반 수, 최대 번호를 바꿉니다'),
    ('2', '사용자 탭: 예시 4줄을 지우고 교사(담임·부장·사서)와 로그인할 학생 명단을 붙여넣습니다. 간편 기록만 쓰는 학생은 넣지 않아도 됩니다'),
    ('3', '검색어 사전 탭: 교과서 용어와 비슷한 말을 아이 말에 연결합니다(예시 11줄)'),
    ('4', '궁동초 학년별 필독 목록(166권)과 책 분류가 처음부터 들어 있습니다. 책 분류 탭에서 사서가 확인·수정하세요(사서가 고침 Y는 자동 분류가 덮어쓰지 않음)'),
    ('', None),
    ('탭', '설명'),
] + [(name, NOTES.get(name, '')) for name in SCHEMA]
for r, (a, b) in enumerate(rows, 1):
    guide.cell(r, 1, a)
    if b is not None:
        guide.cell(r, 2, b)
for row in guide.iter_rows():
    for c in row:
        c.font = Font(name=FONT, size=11)
        c.alignment = Alignment(vertical='top', wrap_text=True)
guide['A1'].font = Font(name=FONT, size=16, bold=True)
for r in (4, 9, 15):
    for c in (1, 2):
        guide.cell(r, c).font = Font(name=FONT, size=11, bold=True)
        guide.cell(r, c).border = Border(bottom=thin)
guide['A5'].fill, guide['A6'].fill, guide['A7'].fill = YELLOW, GREY, INPUT
for r in range(16, 16 + len(SCHEMA)):
    guide.cell(r, 1).fill = YELLOW if guide.cell(r, 1).value in EDIT else GREY
guide.merge_cells('A2:B2')
guide.row_dimensions[2].height = 32
guide.column_dimensions['A'].width = 16
guide.column_dimensions['B'].width = 110
guide.sheet_properties.tabColor = '1D1A14'

TEXT_COLS = {'설정': ['값'], '책': ['ISBN']}
for name, headers in SCHEMA.items():
    ws = wb.create_sheet(name)
    editable = name in EDIT
    ws.sheet_properties.tabColor = 'F2B705' if editable else '9A9A9A'
    for j, h in enumerate(headers, 1):
        c = ws.cell(1, j, h)
        c.font = Font(name=FONT, bold=True, size=11)
        c.fill = YELLOW if editable else GREY
        c.border = Border(bottom=thin)
        ws.column_dimensions[get_column_letter(j)].width = max(10, round((W.get(h, 120)) / 7.5))
    ws.cell(1, 1).comment = Comment(NOTES.get(name, ''), '독서 앱')
    for i, row in enumerate(SEED.get(name, []), 2):
        for j, v in enumerate(row, 1):
            c = ws.cell(i, j, v)
            c.font = Font(name=FONT, size=11)
    for h in TEXT_COLS.get(name, []):
        col = get_column_letter(headers.index(h) + 1)
        for i in range(2, 401):
            ws[f'{col}{i}'].number_format = '@'
            ws[f'{col}{i}'].font = Font(name=FONT, size=11)
    ws.freeze_panes = 'A2'

# 설정: 값 칸 표시
st = wb['설정']
for i in range(2, len(SEED['설정']) + 2):
    st.cell(i, 2).fill = INPUT
    st.cell(i, 2).alignment = Alignment(horizontal='left')
    st.cell(i, 3).font = Font(name=FONT, size=10, color='5D574B')

def dv(ws, header, formula, rows=1000):
    col = get_column_letter(SCHEMA[ws.title].index(header) + 1)
    v = DataValidation(type='list', formula1=formula, allow_blank=True, showErrorMessage=False)
    ws.add_data_validation(v)
    v.add(f'{col}2:{col}{rows}')

dv(wb['사용자'], '역할', '"학생,담임,부장,사서,관리자"')
dv(wb['사용자'], '보호자 동의', '"Y,N"')
dv(wb['사용자'], '활성', '"Y,N"')
dv(wb['검색어 사전'], '종류', '"교과서 용어,비슷한 말"')
dv(wb['검색어 사전'], '아이가 고를 수 있는 말', "'아이 말'!$B$2:$B$300")
dv(wb['아이 말'], '관심 주제', "'관심 주제'!$A$2:$A$50")
dv(wb['책 분류'], '대표 아이 말', "'아이 말'!$B$2:$B$300")
dv(wb['책 분류'], '책의 종류', "'책의 종류'!$A$2:$A$50")
dv(wb['책 분류'], '사서가 고침', '"Y"')
dv(wb['독서 기록'], '숨김', '"Y"')

# 관심 주제: 색 칸을 그 색으로 칠해 보이게
tp = wb['관심 주제']
for i in range(2, tp.max_row + 1):
    hexv = str(tp.cell(i, 3).value or '').lstrip('#').upper()
    if len(hexv) == 6:
        tp.cell(i, 3).fill = PatternFill('solid', fgColor=hexv)

wb.save(out)
print('saved', out, [ws.title for ws in wb.worksheets])

"""Build a printable DOCX version of docs/答辩讲稿.md."""
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "答辩讲稿.md"
TARGET = ROOT / "docs" / "答辩讲稿.docx"

BRAND = RGBColor(0x0D, 0x6B, 0x5F)
INK = RGBColor(0x10, 0x20, 0x1C)
MUTED = RGBColor(0x5C, 0x6B, 0x66)
CODE = RGBColor(0x9A, 0x3E, 0x2A)
BODY_FONT = "微软雅黑"
TITLE_FONT = "宋体"
CODE_FONT = "Consolas"


def set_run_font(run, name=BODY_FONT, size=10.5, bold=None, color=None):
    run.font.name = name
    run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), name)


def shade(cell, hex_color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def set_cell_margins(table, top=70, bottom=70, left=100, right=100):
    tbl_pr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for key, value in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{key}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tbl_pr.append(mar)


def mark_header_row(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def prevent_row_split(row):
    tr_pr = row._tr.get_or_add_trPr()
    cant_split = OxmlElement("w:cantSplit")
    cant_split.set(qn("w:val"), "true")
    tr_pr.append(cant_split)


def add_page_number(paragraph):
    run = paragraph.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_end)


def add_inline(paragraph, text, size=10.5, color=INK):
    parts = re.split(r"(\*\*.+?\*\*|`[^`]+`)", text)
    for part in parts:
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            set_run_font(run, BODY_FONT, size, bold=True, color=color)
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            set_run_font(run, CODE_FONT, size - 0.8, color=CODE)
        else:
            run = paragraph.add_run(part)
            set_run_font(run, BODY_FONT, size, color=color)


def parse_table_row(line):
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def is_separator(cells):
    return all(re.fullmatch(r":?-{2,}:?", cell or "") for cell in cells)


def add_table(document, rows):
    header, body = rows[0], rows[1:]
    columns = len(header)
    table = document.add_table(rows=1, cols=columns)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    set_cell_margins(table)
    widths = {
        2: [Cm(4.6), Cm(12.4)],
        3: [Cm(4.4), Cm(4.8), Cm(7.8)],
        4: [Cm(3.2), Cm(5.4), Cm(5.4), Cm(3.0)],
    }.get(columns)
    head = table.rows[0]
    mark_header_row(head)
    for idx, value in enumerate(header):
        cell = head.cells[idx]
        cell.text = ""
        paragraph = cell.paragraphs[0]
        add_inline(paragraph, value, size=9.2, color=INK)
        for run in paragraph.runs:
            run.bold = True
        shade(cell, "DDECE7")
        if widths and idx < len(widths):
            cell.width = widths[idx]
    for row_values in body:
        row = table.add_row()
        prevent_row_split(row)
        for idx, value in enumerate(row_values):
            cell = row.cells[idx]
            cell.text = ""
            paragraph = cell.paragraphs[0]
            add_inline(paragraph, value, size=9.2)
            if widths and idx < len(widths):
                cell.width = widths[idx]
    document.add_paragraph().paragraph_format.space_after = Pt(2)


def add_bottom_border(paragraph, color="C9D8D2", size="6"):
    p_pr = paragraph._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), size)
    bottom.set(qn("w:space"), "4")
    bottom.set(qn("w:color"), color)
    borders.append(bottom)
    p_pr.append(borders)


def style_document(document):
    section = document.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(1.9)
    section.bottom_margin = Cm(1.8)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)

    normal = document.styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), BODY_FONT)
    normal.paragraph_format.line_spacing_rule = WD_LINE_SPACING.MULTIPLE
    normal.paragraph_format.line_spacing = 1.28
    normal.paragraph_format.space_after = Pt(3)

    for name, size, color, before, after in (
        ("Heading 1", 15, BRAND, 14, 5),
        ("Heading 2", 12, INK, 9, 3),
    ):
        style = document.styles[name]
        style.font.name = BODY_FONT
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.element.rPr.rFonts.set(qn("w:eastAsia"), BODY_FONT)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run("第 17 组 · 拾光账本 · 答辩讲稿　　")
    set_run_font(run, BODY_FONT, 8.5, color=MUTED)
    run = footer.add_run("第 ")
    set_run_font(run, BODY_FONT, 8.5, color=MUTED)
    add_page_number(footer)
    run = footer.add_run(" 页")
    set_run_font(run, BODY_FONT, 8.5, color=MUTED)


def build():
    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    document = Document()
    style_document(document)
    document.core_properties.title = "拾光账本 · 课程设计答辩讲稿"
    document.core_properties.author = "第 17 组"
    document.core_properties.subject = "Web 程序设计课程设计答辩"

    title_done = False
    i = 0
    while i < len(lines):
        raw = lines[i].rstrip()
        line = raw.strip()

        if not line:
            i += 1
            continue

        if line.startswith("# ") and not title_done:
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(0)
            paragraph.paragraph_format.space_after = Pt(2)
            run = paragraph.add_run(line[2:].strip())
            set_run_font(run, TITLE_FONT, 23, bold=True, color=BRAND)
            subtitle = document.add_paragraph()
            subtitle.paragraph_format.space_after = Pt(10)
            run = subtitle.add_run("第 17 组 · 5 人分工版 · 8 分 30 秒")
            set_run_font(run, BODY_FONT, 10, color=MUTED)
            add_bottom_border(subtitle)
            title_done = True
            i += 1
            continue

        if line.startswith("### "):
            document.add_heading(line[4:].strip(), level=2)
            i += 1
            continue

        if line.startswith("## "):
            paragraph = document.add_heading(line[3:].strip(), level=1)
            add_bottom_border(paragraph)
            i += 1
            continue

        if line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = parse_table_row(lines[i])
                if not is_separator(cells):
                    rows.append(cells)
                i += 1
            if rows:
                add_table(document, rows)
            continue

        if line.startswith("> "):
            quote_lines = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip().lstrip(">").strip())
                i += 1
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.left_indent = Cm(0.55)
            paragraph.paragraph_format.right_indent = Cm(0.3)
            paragraph.paragraph_format.space_before = Pt(3)
            paragraph.paragraph_format.space_after = Pt(6)
            add_inline(paragraph, " ".join(quote_lines), size=10.2, color=RGBColor(0x33, 0x3F, 0x3B))
            continue

        if line in ("---", "***"):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(1)
            paragraph.paragraph_format.space_after = Pt(1)
            add_bottom_border(paragraph, color="E3E8E5", size="4")
            i += 1
            continue

        if re.fullmatch(r"\*\*.+\*\*", line):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(8)
            paragraph.paragraph_format.space_after = Pt(2)
            paragraph.paragraph_format.keep_with_next = True
            add_inline(paragraph, line, size=10.8, color=BRAND)
            for run in paragraph.runs:
                run.bold = True
            i += 1
            continue

        if line.startswith("- [ ]"):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.left_indent = Cm(0.35)
            paragraph.paragraph_format.first_line_indent = Cm(0.0)
            run = paragraph.add_run("☐ ")
            set_run_font(run, BODY_FONT, 10.5, color=MUTED)
            add_inline(paragraph, line[5:].strip(), size=10.3)
            i += 1
            continue

        if line.startswith("- "):
            paragraph = document.add_paragraph(style="List Bullet")
            paragraph.paragraph_format.left_indent = Cm(0.6)
            add_inline(paragraph, line[2:].strip(), size=10.3)
            i += 1
            continue

        numbered = re.match(r"^(\d+)\.\s+(.*)$", line)
        if numbered:
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.left_indent = Cm(0.7)
            paragraph.paragraph_format.first_line_indent = Cm(-0.45)
            run = paragraph.add_run(f"{numbered.group(1)}. ")
            set_run_font(run, BODY_FONT, 10.5, bold=True, color=BRAND)
            add_inline(paragraph, numbered.group(2), size=10.3)
            i += 1
            continue

        paragraph = document.add_paragraph()
        add_inline(paragraph, line, size=10.5)
        i += 1

    document.save(TARGET)
    print(f"saved {TARGET}")


if __name__ == "__main__":
    build()
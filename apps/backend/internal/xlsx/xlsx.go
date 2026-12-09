// Package xlsx writes small Office Open XML workbooks with the standard library: inline strings,
// numbers and a bold style, enough for report exports (SPEC 16) without a spreadsheet dependency.
package xlsx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Row is one sheet row; Bold marks a header or section title.
type Row struct {
	Cells []any
	Bold  bool
}

// Sheet is one worksheet. Widths are column widths in characters; missing columns use the default.
type Sheet struct {
	Name   string
	Widths []float64
	Rows   []Row
}

// Values builds a row from cells: string, int, int64, float64, *float64 (nil is empty) or nil.
func Values(cells ...any) Row { return Row{Cells: cells} }

// Header builds a bold row.
func Header(cells ...any) Row { return Row{Cells: cells, Bold: true} }

// Write encodes the sheets as an .xlsx file. Sheet names are cut to 31 characters and must be unique.
func Write(w io.Writer, sheets []Sheet) error {
	if len(sheets) == 0 {
		return fmt.Errorf("xlsx: no sheet")
	}
	z := zip.NewWriter(w)
	file := func(name, body string) error {
		f, err := z.Create(name)
		if err == nil {
			_, err = io.WriteString(f, xml.Header+body)
		}
		return err
	}
	var types, rels, entries strings.Builder
	names := map[string]bool{}
	for i, sheet := range sheets {
		name := sheetName(sheet.Name)
		if names[name] {
			return fmt.Errorf("xlsx: duplicate sheet %q", name)
		}
		names[name] = true
		n := i + 1
		fmt.Fprintf(&types, `<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`, n)
		fmt.Fprintf(&rels, `<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>`, n, n)
		fmt.Fprintf(&entries, `<sheet name="%s" sheetId="%d" r:id="rId%d"/>`, escape(name), n, n)
		if err := file(fmt.Sprintf("xl/worksheets/sheet%d.xml", n), worksheet(sheet)); err != nil {
			return err
		}
	}
	styles := len(sheets) + 1
	parts := []struct{ name, body string }{
		{"[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` + types.String() + `</Types>`},
		{"_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
		{"xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` + entries.String() + `</sheets></workbook>`},
		{"xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + rels.String() + fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`, styles) + `</Relationships>`},
		// Style 0 is the default, style 1 bold; both wrap nothing and use the default number format.
		{"xl/styles.xml", `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`},
	}
	for _, part := range parts {
		if err := file(part.name, part.body); err != nil {
			return err
		}
	}
	return z.Close()
}

func worksheet(sheet Sheet) string {
	var b strings.Builder
	b.WriteString(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`)
	if len(sheet.Widths) > 0 {
		b.WriteString("<cols>")
		for i, width := range sheet.Widths {
			fmt.Fprintf(&b, `<col min="%d" max="%d" width="%g" customWidth="1"/>`, i+1, i+1, width)
		}
		b.WriteString("</cols>")
	}
	b.WriteString("<sheetData>")
	for r, row := range sheet.Rows {
		fmt.Fprintf(&b, `<row r="%d">`, r+1)
		style := ""
		if row.Bold {
			style = ` s="1"`
		}
		for c, value := range row.Cells {
			ref := column(c) + strconv.Itoa(r+1)
			if v, ok := value.(*float64); ok && v == nil {
				continue
			}
			if number, ok := numeric(value); ok {
				fmt.Fprintf(&b, `<c r="%s"%s><v>%s</v></c>`, ref, style, number)
			} else if text := fmt.Sprint(value); value != nil && text != "" {
				fmt.Fprintf(&b, `<c r="%s"%s t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>`, ref, style, escape(text))
			}
		}
		b.WriteString("</row>")
	}
	b.WriteString("</sheetData></worksheet>")
	return b.String()
}

func numeric(value any) (string, bool) {
	switch v := value.(type) {
	case int:
		return strconv.Itoa(v), true
	case int64:
		return strconv.FormatInt(v, 10), true
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64), true
	case *float64:
		if v != nil {
			return strconv.FormatFloat(*v, 'f', -1, 64), true
		}
	}
	return "", false
}

// column converts a zero-based index to letters: 0 → A, 26 → AA.
func column(i int) string {
	name := ""
	for i++; i > 0; i = (i - 1) / 26 {
		name = string(rune('A'+(i-1)%26)) + name
	}
	return name
}

// sheetName drops the characters Excel forbids in sheet names and keeps at most 31 characters.
func sheetName(name string) string {
	name = strings.Map(func(r rune) rune {
		if strings.ContainsRune(`[]:*?/\`, r) {
			return -1
		}
		return r
	}, name)
	if utf8.RuneCountInString(name) > 31 {
		name = string([]rune(name)[:31])
	}
	if name == "" {
		return "Sheet"
	}
	return name
}

// escape writes XML text, dropping characters XML 1.0 cannot carry.
func escape(text string) string {
	text = strings.Map(func(r rune) rune {
		if r == '\t' || r == '\n' || r == '\r' || r >= 0x20 && r != 0xFFFE && r != 0xFFFF {
			return r
		}
		return -1
	}, text)
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(text))
	return b.String()
}

// Package docx writes small WordprocessingML documents with the standard library: paragraphs,
// bordered tables, borderless layout tables and native charts on an A4 page, enough for the
// student report (SPEC 22) without a document dependency.
package docx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"strings"
)

// Run is a piece of text with one format. Size is in points; 0 is the document size (13 pt).
type Run struct {
	Text      string
	Bold      bool
	Italic    bool
	Underline bool
	Size      float64
}

// Paragraph is a block of runs.
type Paragraph struct {
	Runs   []Run
	Center bool
	Right  bool
	// Indent is the left indent in millimetres.
	Indent float64
	// After is the space after the paragraph in points.
	After float64
	// PageBreak starts the paragraph on a new page.
	PageBreak bool
	// KeepNext keeps the paragraph on the page of the next block, as a caption with its chart.
	KeepNext bool
}

// Table is a grid of text cells. Widths are column shares in percent; a table without borders
// lays out side-by-side blocks such as the document header.
type Table struct {
	Widths    []float64
	Rows      []TableRow
	NoBorders bool
}

type TableRow struct {
	Cells []Cell
	// Header rows are bold, shaded and repeated on each page.
	Header bool
}

// Cell holds one or more paragraphs; Text is a shortcut for a single plain paragraph.
type Cell struct {
	Text       string
	Paragraphs []Paragraph
	Center     bool
}

// Block is a Paragraph or a Table.
type Block interface{ block() }

func (Paragraph) block() {}
func (Table) block()     {}
func (Chart) block()     {}

// Text builds a paragraph of plain runs.
func Text(text string) Paragraph { return Paragraph{Runs: []Run{{Text: text}}} }

// Heading builds a bold section title.
func Heading(text string) Paragraph {
	return Paragraph{Runs: []Run{{Text: text, Bold: true}}, After: 4}
}

// Row builds a table row of plain cells.
func Row(cells ...string) TableRow {
	row := TableRow{}
	for _, text := range cells {
		row.Cells = append(row.Cells, Cell{Text: text})
	}
	return row
}

// HeaderRow builds a bold, shaded row.
func HeaderRow(cells ...string) TableRow {
	row := Row(cells...)
	row.Header = true
	return row
}

const (
	font = "Times New Roman"
	// A4 with the margins of administrative documents (Nghị định 30/2020): 20 mm top and bottom,
	// 30 mm left, 20 mm right, in twentieths of a point.
	pageWidth, pageHeight = 11906, 16838
	marginTop, marginLeft = 1134, 1701
	marginRight           = 1134
	textWidth             = pageWidth - marginLeft - marginRight
)

// Write encodes the blocks as a .docx file.
func Write(w io.Writer, blocks []Block) error {
	z := zip.NewWriter(w)
	var body, types, rels strings.Builder
	charts := 0
	for _, b := range blocks {
		switch v := b.(type) {
		case Paragraph:
			paragraph(&body, v)
		case Table:
			table(&body, v)
		case Chart:
			// rId1 is the styles part; chart n is rId(n+1).
			charts++
			drawing(&body, v, charts)
			fmt.Fprintf(&types, `<Override PartName="/word/charts/chart%d.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`, charts)
			fmt.Fprintf(&rels, `<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart%d.xml"/>`, charts+1, charts)
			f, err := z.Create(fmt.Sprintf("word/charts/chart%d.xml", charts))
			if err == nil {
				_, err = io.WriteString(f, xml.Header+chartSpace(v))
			}
			if err != nil {
				return err
			}
		}
	}
	fmt.Fprintf(&body, `<w:sectPr><w:pgSz w:w="%d" w:h="%d"/><w:pgMar w:top="%d" w:right="%d" w:bottom="%d" w:left="%d" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>`,
		pageWidth, pageHeight, marginTop, marginRight, marginTop, marginLeft)
	parts := []struct{ name, body string }{
		{"[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` + types.String() + `</Types>`},
		{"_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`},
		{"word/_rels/document.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` + rels.String() + `</Relationships>`},
		// Times New Roman 13 pt, single spacing, 3 pt after each paragraph.
		{"word/styles.xml", `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="` + font + `" w:hAnsi="` + font + `" w:eastAsia="` + font + `" w:cs="` + font + `"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`},
		{"word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="` + nsRel + `" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="` + nsDrawing + `" xmlns:c="` + nsChart + `"><w:body>` + body.String() + `</w:body></w:document>`},
	}
	for _, part := range parts {
		f, err := z.Create(part.name)
		if err == nil {
			_, err = io.WriteString(f, xml.Header+part.body)
		}
		if err != nil {
			return err
		}
	}
	return z.Close()
}

func paragraph(b *strings.Builder, p Paragraph) {
	b.WriteString("<w:p><w:pPr>")
	if p.KeepNext {
		b.WriteString("<w:keepNext/>")
	}
	if p.PageBreak {
		b.WriteString("<w:pageBreakBefore/>")
	}
	if p.After > 0 {
		fmt.Fprintf(b, `<w:spacing w:after="%d"/>`, int(p.After*20))
	}
	if p.Indent > 0 {
		fmt.Fprintf(b, `<w:ind w:left="%d"/>`, int(p.Indent*56.7))
	}
	switch {
	case p.Center:
		b.WriteString(`<w:jc w:val="center"/>`)
	case p.Right:
		b.WriteString(`<w:jc w:val="right"/>`)
	}
	b.WriteString("</w:pPr>")
	for _, r := range p.Runs {
		b.WriteString("<w:r><w:rPr>")
		if r.Bold {
			b.WriteString("<w:b/>")
		}
		if r.Italic {
			b.WriteString("<w:i/>")
		}
		if r.Underline {
			b.WriteString(`<w:u w:val="single"/>`)
		}
		if r.Size > 0 {
			fmt.Fprintf(b, `<w:sz w:val="%d"/><w:szCs w:val="%d"/>`, int(r.Size*2), int(r.Size*2))
		}
		b.WriteString("</w:rPr>")
		// A line break inside the text becomes a Word line break.
		for i, line := range strings.Split(r.Text, "\n") {
			if i > 0 {
				b.WriteString("<w:br/>")
			}
			fmt.Fprintf(b, `<w:t xml:space="preserve">%s</w:t>`, escape(line))
		}
		b.WriteString("</w:r>")
	}
	b.WriteString("</w:p>")
}

func table(b *strings.Builder, t Table) {
	border := `w:val="single" w:sz="4" w:space="0" w:color="000000"`
	if t.NoBorders {
		border = `w:val="nil"`
	}
	b.WriteString(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/><w:tblBorders>`)
	for _, side := range []string{"top", "left", "bottom", "right", "insideH", "insideV"} {
		fmt.Fprintf(b, `<w:%s %s/>`, side, border)
	}
	b.WriteString(`</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>`)
	widths := make([]int, len(t.Widths))
	for i, share := range t.Widths {
		widths[i] = int(share / 100 * textWidth)
		fmt.Fprintf(b, `<w:gridCol w:w="%d"/>`, widths[i])
	}
	b.WriteString("</w:tblGrid>")
	for _, row := range t.Rows {
		b.WriteString("<w:tr>")
		if row.Header {
			b.WriteString("<w:trPr><w:tblHeader/></w:trPr>")
		}
		for i, cell := range row.Cells {
			b.WriteString("<w:tc><w:tcPr>")
			if i < len(widths) {
				fmt.Fprintf(b, `<w:tcW w:w="%d" w:type="dxa"/>`, widths[i])
			}
			if row.Header {
				b.WriteString(`<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>`)
			}
			b.WriteString("</w:tcPr>")
			paragraphs := cell.Paragraphs
			if len(paragraphs) == 0 {
				paragraphs = []Paragraph{{Runs: []Run{{Text: cell.Text, Bold: row.Header, Size: 12}}, Center: cell.Center || row.Header}}
			}
			for _, p := range paragraphs {
				paragraph(b, p)
			}
			b.WriteString("</w:tc>")
		}
		b.WriteString("</w:tr>")
	}
	b.WriteString("</w:tbl>")
	// Word needs a paragraph between two tables, otherwise it merges them.
	b.WriteString(`<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`)
}

// escape writes XML text, dropping characters XML 1.0 cannot carry.
func escape(text string) string {
	text = strings.Map(func(r rune) rune {
		if r == '\t' || r >= 0x20 && r != 0xFFFE && r != 0xFFFF {
			return r
		}
		return -1
	}, text)
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(text))
	return b.String()
}

package docx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"strings"
	"testing"
)

func TestWriteDocument(t *testing.T) {
	var buf bytes.Buffer
	gpa := 3.25
	err := Write(&buf, []Block{
		Paragraph{Runs: []Run{{Text: "BÁO CÁO", Bold: true, Size: 16}}, Center: true},
		Text("A & <B>\x01 dòng 1\ndòng 2"),
		Table{Widths: []float64{30, 70}, Rows: []TableRow{HeaderRow("Mục", "Giá trị"), Row("MSSV", "9990001")}},
		Table{Widths: []float64{50, 50}, NoBorders: true, Rows: []TableRow{{Cells: []Cell{{Paragraphs: []Paragraph{Heading("Trái")}}, {Text: "Phải", Center: true}}}}},
		Paragraph{Runs: []Run{{Text: "Trang mới", Italic: true, Underline: true}}, PageBreak: true, KeepNext: true, Right: true, Indent: 10, After: 6},
		Chart{Kind: ChartLine, Categories: []string{"HK01 25-26", "HK02 25-26"}, Max: 4, Series: []Series{{Name: "TB học kỳ", Color: "#2a78d6", Values: []*float64{&gpa, nil}}, {Name: "TB tích lũy", Color: "#eb6834", Values: []*float64{&gpa, &gpa}}}},
		Chart{Kind: ChartBar, Categories: []string{"A & B"}, Percent: true, Labels: true, HideAxis: true, Series: []Series{{Name: "Chỉ số", Color: "2a78d6", Values: []*float64{&gpa}}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	r, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{}
	for _, f := range r.File {
		rc, _ := f.Open()
		body, _ := io.ReadAll(rc)
		files[f.Name] = string(body)
	}
	for _, name := range []string{"[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/styles.xml", "word/document.xml", "word/charts/chart1.xml", "word/charts/chart2.xml"} {
		if files[name] == "" {
			t.Fatalf("missing %s", name)
		}
		// Every part must be well-formed XML, or Word refuses the file.
		decoder := xml.NewDecoder(strings.NewReader(files[name]))
		for {
			if _, err := decoder.Token(); err == io.EOF {
				break
			} else if err != nil {
				t.Fatalf("%s: %v", name, err)
			}
		}
	}
	doc := files["word/document.xml"]
	for _, want := range []string{
		`<w:b/><w:sz w:val="32"/>`, "A &amp; &lt;B&gt; dòng 1</w:t><w:br/><w:t xml:space=\"preserve\">dòng 2",
		`<w:tblHeader/>`, `w:fill="D9E2F3"`, `<w:top w:val="nil"/>`, `<w:top w:val="single"`,
		`<w:keepNext/><w:pageBreakBefore/>`, `<w:jc w:val="right"/>`, `<w:ind w:left="567"/>`, `<w:spacing w:after="120"/>`, `<w:u w:val="single"/>`,
		`<w:pgSz w:w="11906" w:h="16838"/>`,
	} {
		if !strings.Contains(doc, want) {
			t.Errorf("document lacks %q", want)
		}
	}
	if !strings.Contains(doc, `<c:chart r:id="rId3"/>`) || !strings.Contains(files["word/_rels/document.xml.rels"], `Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart2.xml"`) ||
		!strings.Contains(files["[Content_Types].xml"], `PartName="/word/charts/chart2.xml"`) {
		t.Error("chart 2 is not linked")
	}
	line, bar := files["word/charts/chart1.xml"], files["word/charts/chart2.xml"]
	// A missing value is a gap, not 0; two series get a legend, one does not.
	if !strings.Contains(line, `<c:ptCount val="2"/><c:pt idx="0"><c:v>3.25</c:v></c:pt></c:numLit>`) || !strings.Contains(line, `<c:dispBlanksAs val="gap"/>`) || !strings.Contains(line, `<c:max val="4"/>`) || !strings.Contains(line, "<c:legend>") {
		t.Errorf("line chart = %s", line)
	}
	if !strings.Contains(bar, `<c:formatCode>0%</c:formatCode>`) || !strings.Contains(bar, "<c:showVal val=\"1\"/>") || !strings.Contains(bar, "A &amp; B") || strings.Contains(bar, "<c:legend>") || !strings.Contains(bar, `<a:srgbClr val="2a78d6"/>`) || !strings.Contains(bar, `<c:delete val="1"/>`) || strings.Contains(bar, "majorGridlines") {
		t.Errorf("bar chart = %s", bar)
	}
	if strings.Contains(doc, "\x01") {
		t.Error("control character kept")
	}
}

package xlsx

import (
	"archive/zip"
	"bytes"
	"io"
	"strings"
	"testing"
)

func TestWriteWorkbook(t *testing.T) {
	var buf bytes.Buffer
	gpa := 3.25
	err := Write(&buf, []Sheet{
		{Name: "Thông tin", Rows: []Row{Values("Kỳ", "HK01 · 2026-2027"), Values("A & <B>", "x\x01y")}},
		{Name: "Danh sách/lớp [CTK47]: rất dài quá ba mươi mốt ký tự", Widths: []float64{12, 30}, Rows: []Row{Header("MSSV", "GPA", "TC"), Values("001", &gpa, 15), Values("002", (*float64)(nil), int64(0))}},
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
	for _, name := range []string{"[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"} {
		if files[name] == "" {
			t.Fatalf("missing %s", name)
		}
	}
	if !strings.Contains(files["xl/workbook.xml"], `name="Danh sáchlớp CTK47 rất dài quá "`) {
		t.Errorf("sheet name not cleaned: %s", files["xl/workbook.xml"])
	}
	first := files["xl/worksheets/sheet1.xml"]
	if !strings.Contains(first, "A &amp; &lt;B&gt;") || !strings.Contains(first, ">xy<") {
		t.Errorf("text not escaped: %s", first)
	}
	second := files["xl/worksheets/sheet2.xml"]
	for _, want := range []string{`<c r="A1" s="1" t="inlineStr">`, `<c r="B2"><v>3.25</v></c>`, `<c r="C2"><v>15</v></c>`, `<c r="C3"><v>0</v></c>`, `<col min="2" max="2" width="30" customWidth="1"/>`} {
		if !strings.Contains(second, want) {
			t.Errorf("sheet2 lacks %s: %s", want, second)
		}
	}
	if strings.Contains(second, `r="B3"`) {
		t.Errorf("nil number must be an empty cell: %s", second)
	}
}

func TestColumnAndDuplicateNames(t *testing.T) {
	for i, want := range map[int]string{0: "A", 25: "Z", 26: "AA", 701: "ZZ", 702: "AAA"} {
		if got := column(i); got != want {
			t.Errorf("column(%d) = %s, want %s", i, got, want)
		}
	}
	if err := Write(io.Discard, []Sheet{{Name: "A"}, {Name: "A"}}); err == nil {
		t.Error("duplicate sheet names must fail")
	}
}

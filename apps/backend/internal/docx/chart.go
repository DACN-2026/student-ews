package docx

import (
	"fmt"
	"strconv"
	"strings"
)

const (
	nsRel     = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
	nsDrawing = "http://schemas.openxmlformats.org/drawingml/2006/main"
	nsChart   = "http://schemas.openxmlformats.org/drawingml/2006/chart"
	// Recessive ink for axes and grid, primary ink for values (text never wears a series color).
	inkSecondary = "52514E"
	inkPrimary   = "0B0B0B"
	gridColor    = "E4E3DF"
	emuPerCm     = 360000
)

type ChartKind int

const (
	// ChartBar draws clustered columns; for counts and scores.
	ChartBar ChartKind = iota
	// ChartLine draws lines with markers and gaps where a value is missing; for averages.
	ChartLine
)

// Chart is a native Word chart over one category axis and one value axis starting at 0. Word draws
// it from the values stored in the chart; there is no linked workbook to edit.
type Chart struct {
	Kind       ChartKind
	Categories []string
	Series     []Series
	// Max fixes the top of the value axis; 0 lets Word choose.
	Max float64
	// Percent formats values given as shares of 1 as percentages.
	Percent bool
	// Labels writes each value above its mark.
	Labels bool
	// HideAxis drops the value axis and grid when the labels carry the values, as for counts.
	HideAxis bool
	// Height is in centimetres; 0 is 7 cm. The width is the text width.
	Height float64
}

// Series is one named series; a nil value is left out, never drawn as 0.
type Series struct {
	Name   string
	Color  string
	Values []*float64
}

func drawing(b *strings.Builder, c Chart, n int) {
	height := c.Height
	if height == 0 {
		height = 7
	}
	width := textWidth * 635 // twentieths of a point to EMU
	fmt.Fprintf(b, `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="%d" cy="%d"/><wp:docPr id="%d" name="Biểu đồ %d"/><a:graphic><a:graphicData uri="%s"><c:chart r:id="rId%d"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
		width, int(height*emuPerCm), n, n, nsChart, n+1)
}

func fill(color string) string {
	return `<a:solidFill><a:srgbClr val="` + strings.TrimPrefix(color, "#") + `"/></a:solidFill>`
}

// text is the font of axis labels, legend and data labels: Times New Roman like the document.
func text(size int, color string, bold bool) string {
	b := "0"
	if bold {
		b = "1"
	}
	return fmt.Sprintf(`<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="%d" b="%s">%s<a:latin typeface="%s"/><a:cs typeface="%s"/></a:defRPr></a:pPr><a:endParaRPr lang="vi-VN"/></a:p></c:txPr>`, size, b, fill(color), font, font)
}

func chartSpace(c Chart) string {
	format := "General"
	if c.Percent {
		format = "0%"
	}
	var b strings.Builder
	b.WriteString(`<c:chartSpace xmlns:c="` + nsChart + `" xmlns:a="` + nsDrawing + `" xmlns:r="` + nsRel + `"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>`)
	if c.Kind == ChartLine {
		b.WriteString(`<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>`)
	} else {
		b.WriteString(`<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>`)
	}
	for i, s := range c.Series {
		fmt.Fprintf(&b, `<c:ser><c:idx val="%d"/><c:order val="%d"/><c:tx><c:v>%s</c:v></c:tx>`, i, i, escape(s.Name))
		if c.Kind == ChartLine {
			// 1.5 pt lines; 7 pt markers ringed in white so overlapping points stay apart.
			fmt.Fprintf(&b, `<c:spPr><a:ln w="19050" cap="rnd">%s<a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>%s<a:ln w="12700">%s</a:ln></c:spPr></c:marker>`, fill(s.Color), fill(s.Color), fill("FFFFFF"))
		} else {
			fmt.Fprintf(&b, `<c:spPr>%s</c:spPr><c:invertIfNegative val="0"/>`, fill(s.Color))
		}
		if c.Labels {
			pos := "outEnd"
			if c.Kind == ChartLine {
				pos = "t"
			}
			fmt.Fprintf(&b, `<c:dLbls><c:numFmt formatCode="%s" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>%s<c:dLblPos val="%s"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`, format, text(900, inkPrimary, false), pos)
		}
		fmt.Fprintf(&b, `<c:cat><c:strLit><c:ptCount val="%d"/>`, len(c.Categories))
		for k, name := range c.Categories {
			fmt.Fprintf(&b, `<c:pt idx="%d"><c:v>%s</c:v></c:pt>`, k, escape(name))
		}
		fmt.Fprintf(&b, `</c:strLit></c:cat><c:val><c:numLit><c:formatCode>%s</c:formatCode><c:ptCount val="%d"/>`, format, len(c.Categories))
		for k, v := range s.Values {
			if v != nil {
				fmt.Fprintf(&b, `<c:pt idx="%d"><c:v>%s</c:v></c:pt>`, k, strconv.FormatFloat(*v, 'f', -1, 64))
			}
		}
		b.WriteString(`</c:numLit></c:val>`)
		if c.Kind == ChartLine {
			b.WriteString(`<c:smooth val="0"/>`)
		}
		b.WriteString(`</c:ser>`)
	}
	if c.Kind == ChartLine {
		b.WriteString(`<c:marker val="1"/>`)
	} else {
		// A gap between the columns of one category keeps adjacent fills apart.
		b.WriteString(`<c:gapWidth val="80"/><c:overlap val="-8"/>`)
	}
	b.WriteString(`<c:axId val="1"/><c:axId val="2"/>`)
	if c.Kind == ChartLine {
		b.WriteString(`</c:lineChart>`)
	} else {
		b.WriteString(`</c:barChart>`)
	}
	axisLine := `<c:spPr><a:ln w="9525">` + fill(gridColor) + `</a:ln></c:spPr>`
	b.WriteString(`<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` + axisLine + text(900, inkSecondary, false) + `<c:crossAx val="2"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`)
	scaling := `<c:orientation val="minMax"/>`
	if c.Max > 0 {
		scaling += `<c:max val="` + strconv.FormatFloat(c.Max, 'f', -1, 64) + `"/>`
	}
	scaling += `<c:min val="0"/>`
	valueAxis := `<c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350">` + fill(gridColor) + `</a:ln></c:spPr></c:majorGridlines>`
	if c.HideAxis {
		valueAxis = `<c:delete val="1"/><c:axPos val="l"/>`
	}
	b.WriteString(`<c:valAx><c:axId val="2"/><c:scaling>` + scaling + `</c:scaling>` + valueAxis + `<c:numFmt formatCode="` + format + `" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` + text(900, inkSecondary, false) + `<c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`)
	b.WriteString(`</c:plotArea>`)
	// One series is named by the caption; two or more need a legend.
	if len(c.Series) > 1 {
		b.WriteString(`<c:legend><c:legendPos val="b"/><c:overlay val="0"/>` + text(1000, inkPrimary, false) + `</c:legend>`)
	}
	b.WriteString(`<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`)
	return b.String()
}

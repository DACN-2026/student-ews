package students

import (
	"strings"
	"testing"
)

func TestValidateNoteContent(t *testing.T) {
	for _, test := range []struct {
		name, content, want string
		valid               bool
	}{
		{"trim and newline", "  Đã gọi phụ huynh.\nCần theo dõi.  ", "Đã gọi phụ huynh.\nCần theo dõi.", true},
		{"empty", "", "", false}, {"whitespace", " \n\t ", "", false},
		{"unicode limit", strings.Repeat("😀", 5000), strings.Repeat("😀", 5000), true},
		{"too long", strings.Repeat("á", 5001), "", false},
		{"invalid UTF-8", string([]byte{0xff}), "", false},
		{"plain markup", "<script>alert('example')</script>", "<script>alert('example')</script>", true},
	} {
		t.Run(test.name, func(t *testing.T) {
			value, err := validateNoteContent(test.content)
			if (err == nil) != test.valid || value != test.want {
				t.Fatalf("valid=%v value length=%d err=%v", test.valid, len(value), err)
			}
		})
	}
}

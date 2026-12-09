package catalog

import (
	"encoding/json"
	"errors"
	"testing"
)

func TestParseFieldsNormalizesCodesAndPreservesNullableFields(t *testing.T) {
	spec, ok := resourceByName("specializations")
	if !ok {
		t.Fatal("specialization resource not found")
	}
	fields, err := parseFields(spec, map[string]json.RawMessage{
		"major_id": json.RawMessage("7"),
		"code":     json.RawMessage("\"  \""),
		"name":     json.RawMessage("\"  Kỹ thuật phần mềm  \""),
	}, nil, true)
	if err != nil {
		t.Fatalf("parse fields: %v", err)
	}
	if fields["code"] != nil {
		t.Fatalf("blank optional code = %#v, want nil", fields["code"])
	}
	if fields["name"] != "Kỹ thuật phần mềm" {
		t.Fatalf("name = %#v", fields["name"])
	}
	if fields["major_id"] != int64(7) {
		t.Fatalf("major_id = %#v", fields["major_id"])
	}
}

func TestParseFieldsValidatesAcademicYear(t *testing.T) {
	spec, _ := resourceByName("academic-years")
	for _, code := range []string{"\"2023/2024\"", "\"2023-2025\""} {
		_, err := parseFields(spec, map[string]json.RawMessage{"code": json.RawMessage(code)}, nil, true)
		var validation *ValidationError
		if !errors.As(err, &validation) {
			t.Fatalf("code %s error = %v, want ValidationError", code, err)
		}
		if len(validation.Fields) == 0 || validation.Fields[0].Field != "code" {
			t.Fatalf("code %s validation details = %#v", code, validation.Fields)
		}
	}
}

func TestParseFieldsRejectsMissingParentAndUnknownField(t *testing.T) {
	spec, _ := resourceByName("student-classes")
	_, err := parseFields(spec, map[string]json.RawMessage{
		"code": json.RawMessage("\"CTK47A\""),
		"name": json.RawMessage("\"CTK47A\""),
	}, nil, true)
	var validation *ValidationError
	if !errors.As(err, &validation) || validation.Fields[0].Field != "cohort_id" {
		t.Fatalf("missing parent error = %#v", err)
	}

	_, err = parseFields(spec, map[string]json.RawMessage{
		"cohort_id": json.RawMessage("1"),
		"code":      json.RawMessage("\"CTK47A\""),
		"name":      json.RawMessage("\"CTK47A\""),
		"major_id":  json.RawMessage("2"),
	}, nil, true)
	validation = nil
	if !errors.As(err, &validation) || validation.Fields[0].Field != "major_id" {
		t.Fatalf("unknown field error = %#v", err)
	}
}

func TestParentFilterIsOnlyAllowedOnChildCatalogs(t *testing.T) {
	if !ParentFilterAllowed("student-classes") || !ParentFilterAllowed("academic-terms") {
		t.Fatal("expected child catalogs to allow a parent filter")
	}
	if ParentFilterAllowed("departments") || ParentFilterAllowed("campuses") {
		t.Fatal("top-level catalogs must not allow a parent filter")
	}
}

import { render, screen } from "@testing-library/react";
import { Form, Input } from "antd";
import { describe, expect, it } from "vitest";
import { FormField } from "./form-field";

describe("FormField", () => {
  it("shows the validation error beside its field", () => {
    render(
      <Form>
        <FormField label="Mã sinh viên" error="Trường này bắt buộc.">
          <Input />
        </FormField>
      </Form>,
    );

    expect(screen.getByText("Mã sinh viên")).toBeInTheDocument();
    expect(screen.getByText("Trường này bắt buộc.")).toBeInTheDocument();
  });
});

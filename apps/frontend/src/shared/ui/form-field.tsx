import { Form } from "antd";
import type { ReactNode } from "react";

type FormFieldProps = {
  label: string;
  error?: string;
  children: ReactNode;
};

export function FormField({ label, error, children }: FormFieldProps) {
  return (
    <Form.Item
      label={label}
      validateStatus={error ? "error" : undefined}
      help={error}
    >
      {children}
    </Form.Item>
  );
}

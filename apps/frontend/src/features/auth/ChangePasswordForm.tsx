import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input } from "antd";
import { changePassword } from "../../shared/api/client";
import { adminSessionQueryKey } from "./session";

type PasswordForm = { current_password: string; new_password: string; confirm: string };

export default function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const [form] = Form.useForm<PasswordForm>();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (values: PasswordForm) => changePassword({ current_password: values.current_password, new_password: values.new_password }),
    onSuccess: async () => {
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: adminSessionQueryKey });
      onDone?.();
    },
  });

  return (
    <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => mutation.mutate(values)}>
      {mutation.isError && (
        <Alert className="mb-4" type="error" showIcon title={mutation.error instanceof Error ? mutation.error.message : "Không đổi được mật khẩu."} />
      )}
      <Form.Item name="current_password" label="Mật khẩu hiện tại" rules={[{ required: true, message: "Nhập mật khẩu hiện tại." }]}>
        <Input.Password autoComplete="current-password" />
      </Form.Item>
      <Form.Item
        name="new_password"
        label="Mật khẩu mới"
        rules={[{ required: true, min: 12, message: "Mật khẩu mới cần ít nhất 12 ký tự." }]}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item
        name="confirm"
        label="Nhập lại mật khẩu mới"
        dependencies={["new_password"]}
        rules={[
          { required: true, message: "Nhập lại mật khẩu mới." },
          ({ getFieldValue }) => ({
            validator: (_, value) =>
              !value || value === getFieldValue("new_password") ? Promise.resolve() : Promise.reject(new Error("Mật khẩu nhập lại không khớp.")),
          }),
        ]}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Button type="primary" htmlType="submit" loading={mutation.isPending}>
        Đổi mật khẩu
      </Button>
    </Form>
  );
}

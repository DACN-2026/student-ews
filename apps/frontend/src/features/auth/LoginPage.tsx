import { GoogleOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Divider, Form, Input, Layout, Typography } from "antd";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiClientError, getAuthProviders, getCurrentAdmin, googleLoginPath, loginAdmin } from "../../shared/api/client";
import BrandLogos from "../../shared/ui/BrandLogos";
import { adminSessionQueryKey } from "./RequireAdmin";

type LoginForm = {
  username: string;
  password: string;
};

type LoginLocationState = {
  sessionExpired?: boolean;
};

// Set by the API's Google callback when sign-in does not finish.
const googleErrors: Record<string, string> = {
  cancelled: "Đã hủy đăng nhập bằng Google.",
  domain: "Chỉ chấp nhận tài khoản Google @dlu.edu.vn.",
  not_provisioned: "Email này chưa được cấp tài khoản hoặc tài khoản đã bị khóa. Liên hệ quản trị viên.",
  failed: "Không thể đăng nhập bằng Google. Vui lòng thử lại.",
};

export default function LoginPage() {
  const [form] = Form.useForm<LoginForm>();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as LoginLocationState | null;
  const [searchParams] = useSearchParams();
  const googleError = searchParams.get("google_error");
  const providers = useQuery({ queryKey: ["auth", "providers"], queryFn: getAuthProviders, retry: false });
  const login = useMutation({
    mutationFn: loginAdmin,
    onSuccess: async () => {
      const session = await getCurrentAdmin();
      form.resetFields();
      queryClient.setQueryData(adminSessionQueryKey, session);
      await navigate("/", { replace: true });
    },
  });

  return (
    <Layout className="min-h-screen bg-slate-50">
      <Layout.Content className="mx-auto flex w-full max-w-md items-center px-6 py-10">
        <Card className="w-full shadow-sm">
          <div className="login-brand">
            <BrandLogos size={64} />
            <Typography.Text type="secondary">Trường Đại học Đà Lạt · Khoa Công nghệ Thông tin</Typography.Text>
          </div>
          <Typography.Title level={2}>Đăng nhập quản trị</Typography.Title>
          <Typography.Paragraph type="secondary">
            Dành cho quản trị viên nội bộ Academic 360.
          </Typography.Paragraph>
          {locationState?.sessionExpired && (
            <Alert
              className="mb-5"
              type="info"
              showIcon
              title="Phiên đăng nhập chưa có hiệu lực hoặc đã bị thu hồi. Vui lòng đăng nhập lại."
            />
          )}
          {googleError && (
            <Alert
              className="mb-5"
              type={googleError === "cancelled" ? "info" : "error"}
              showIcon
              title={googleErrors[googleError] ?? googleErrors.failed}
            />
          )}
          {login.isError && (
            <Alert
              className="mb-5"
              type="error"
              showIcon
              title={
                login.error instanceof ApiClientError && login.error.status === 429
                  ? "Quá nhiều lần đăng nhập không thành công. Vui lòng thử lại sau 15 phút."
                  : login.error instanceof Error
                    ? login.error.message
                    : "Không thể đăng nhập. Vui lòng thử lại."
              }
            />
          )}
          {providers.data?.google && (
            <>
              <Button block size="large" icon={<GoogleOutlined />} href={googleLoginPath}>
                Đăng nhập bằng Google (@dlu.edu.vn)
              </Button>
              <Divider plain>hoặc dùng tên đăng nhập</Divider>
            </>
          )}
          <Form<LoginForm>
            form={form}
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => login.mutate(values)}
          >
            <Form.Item
              label="Tên đăng nhập"
              name="username"
              rules={[{ required: true, message: "Nhập tên đăng nhập." }]}
            >
              <Input autoComplete="username" maxLength={100} autoFocus />
            </Form.Item>
            <Form.Item
              label="Mật khẩu"
              name="password"
              rules={[{ required: true, message: "Nhập mật khẩu." }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={login.isPending}>
              Đăng nhập
            </Button>
          </Form>
        </Card>
      </Layout.Content>
    </Layout>
  );
}

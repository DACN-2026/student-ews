import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Flex, Layout, Spin, Typography } from "antd";
import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { ApiClientError, getCurrentAdmin, type AdminSession } from "../../shared/api/client";
import AccountMenu from "../../app/AccountMenu";
import ChangePasswordForm from "./ChangePasswordForm";
import { adminSessionQueryKey } from "./session";

export { adminSessionQueryKey };

export default function RequireAdmin({ children }: { children: (session: AdminSession) => ReactNode }) {
  const session = useQuery({
    queryKey: adminSessionQueryKey,
    queryFn: getCurrentAdmin,
    retry: false,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  if (session.isPending) {
    return (
      <Layout className="min-h-screen">
        <Flex className="min-h-screen" align="center" justify="center" gap="middle" role="status">
          <Spin />
          <span>Đang kiểm tra phiên đăng nhập…</span>
        </Flex>
      </Layout>
    );
  }

  if (session.isError) {
    if (session.error instanceof ApiClientError && session.error.status === 401) {
      return <Navigate to="/login" replace state={{ sessionExpired: true }} />;
    }
    return (
      <Layout className="min-h-screen">
        <Layout.Content className="mx-auto w-full max-w-3xl px-6 py-10">
          <Typography.Title level={3}>Không kiểm tra được phiên đăng nhập</Typography.Title>
          <Alert
            type="error"
            showIcon
            title={session.error instanceof Error ? session.error.message : "Dịch vụ chưa sẵn sàng."}
          />
          <Button className="mt-4" onClick={() => void session.refetch()}>
            Thử lại
          </Button>
        </Layout.Content>
      </Layout>
    );
  }

  if (session.data.must_change_password) {
    return (
      <Layout className="min-h-screen bg-slate-50">
        <Layout.Content className="mx-auto w-full max-w-md px-6 py-10">
          <Flex justify="flex-end" className="mb-4">
            <AccountMenu session={session.data} />
          </Flex>
          <Card>
            <Typography.Title level={3}>Đổi mật khẩu</Typography.Title>
            <Typography.Paragraph type="secondary">
              Tài khoản đang dùng mật khẩu tạm. Vui lòng đặt mật khẩu mới trước khi tiếp tục.
            </Typography.Paragraph>
            <ChangePasswordForm />
          </Card>
        </Layout.Content>
      </Layout>
    );
  }

  return children(session.data);
}

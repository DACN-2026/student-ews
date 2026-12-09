import { KeyOutlined, LogoutOutlined, UserOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Dropdown, Modal, Typography } from "antd";
import { useState } from "react";
import { useNavigate } from "react-router";
import ChangePasswordForm from "../features/auth/ChangePasswordForm";
import { logoutAdmin, roleLabels, type AdminSession } from "../shared/api/client";

export default function AccountMenu({ session }: { session: AdminSession }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const logout = useMutation({
    mutationFn: logoutAdmin,
    onSuccess: async () => {
      queryClient.clear();
      await navigate("/login", { replace: true });
    },
  });
  const roles = session.roles.map((role) => roleLabels[role]).join(", ");

  return (
    <>
      <Dropdown
        trigger={["click"]}
        open={open}
        onOpenChange={setOpen}
        menu={{
          id: "admin-account-menu",
          items: [
            {
              key: "username",
              label: (
                <span>
                  {session.full_name || session.username}
                  <br />
                  <Typography.Text type="secondary">{roles || "Chưa có vai trò"}</Typography.Text>
                </span>
              ),
              disabled: true,
            },
            { type: "divider" },
            ...(session.must_change_password ? [] : [{
              key: "password",
              label: "Đổi mật khẩu",
              icon: <KeyOutlined aria-hidden="true" />,
            }]),
            {
              key: "logout",
              label: "Đăng xuất",
              icon: <LogoutOutlined aria-hidden="true" />,
              disabled: logout.isPending,
            },
          ],
          onClick: ({ key }) => {
            if (key === "logout") {
              logout.mutate(undefined, { onError: () => setOpen(true) });
            }
            if (key === "password") {
              setOpen(false);
              setPasswordOpen(true);
            }
          },
        }}
        popupRender={(menu) => (
          <div className="admin-account-popup">
            {logout.isError && (
              <Alert
                className="admin-account-error"
                type="error"
                showIcon
                title={logout.error instanceof Error ? logout.error.message : "Không thể đăng xuất."}
              />
            )}
            {menu}
          </div>
        )}
      >
        <Button
          aria-label="Tài khoản"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="admin-account-menu"
          className="admin-account-trigger"
        >
          <UserOutlined aria-hidden="true" />
          <Typography.Text>Tài khoản</Typography.Text>
        </Button>
      </Dropdown>
      <Modal title="Đổi mật khẩu" open={passwordOpen} footer={null} destroyOnHidden onCancel={() => setPasswordOpen(false)}>
        <ChangePasswordForm onDone={() => setPasswordOpen(false)} />
      </Modal>
    </>
  );
}

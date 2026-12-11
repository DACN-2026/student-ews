import { MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined, UserOutlined } from "@ant-design/icons";
import { Avatar, Badge, Breadcrumb, Button, Drawer, Layout, Menu, Popover, Typography } from "antd";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  getCatalogRecords,
  getCurrentAcademicTerm,
  roleLabels,
  type AdminSession,
} from "../shared/api/client";
import AccountMenu from "./AccountMenu";
import BrandLogos from "../shared/ui/BrandLogos";
import { SessionContext } from "../features/auth/session";
import { getAdminPage, navigationItemsFor } from "./navigation";

const mobileBreakpoint = "(max-width: 991px)";

export type AdminLayoutOutletContext = {
  currentTermError: boolean;
};

function displayTermPart(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "—";
}

export default function AdminLayout({ session }: { session: AdminSession }) {
  const location = useLocation();
  const page = getAdminPage(location.pathname);
  const currentTermQuery = useQuery({
    queryKey: ["catalog", "current-term"],
    queryFn: getCurrentAcademicTerm,
  });
  const academicYearsQuery = useQuery({
    queryKey: ["catalog", "academic-years"],
    queryFn: () => getCatalogRecords("academic-years"),
  });
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia?.(mobileBreakpoint).matches ?? false,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpen = useRef(false);
  const currentTerm = currentTermQuery.data;
  const currentYear = academicYearsQuery.data?.items.find(
    (item) => item.id === currentTerm?.academic_year_id,
  );
  const yearLabel = displayTermPart(currentYear?.code ?? currentTerm?.academic_year_id);
  const termCode = currentTerm ? displayTermPart(currentTerm.code) : "";
  const currentTermLabel = currentTermQuery.isError
    ? "Không tải được"
    : currentTermQuery.isPending
      ? "Đang tải…"
      : currentTerm
        ? `${yearLabel} · ${termCode}`
        : "Chưa đặt";
  const currentTermStatus = currentTermQuery.isError
    ? "error"
    : currentTermQuery.isPending
      ? "processing"
      : currentTerm
        ? "success"
        : "default";

  useEffect(() => {
    const mediaQuery = window.matchMedia?.(mobileBreakpoint);
    if (!mediaQuery) return;

    const updateBreakpoint = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
      if (!event.matches) setDrawerOpen(false);
    };
    mediaQuery.addEventListener("change", updateBreakpoint);
    return () => mediaQuery.removeEventListener("change", updateBreakpoint);
  }, []);

  useEffect(() => {
    if (wasDrawerOpen.current && !drawerOpen && isMobile) {
      menuButtonRef.current?.focus();
    }
    wasDrawerOpen.current = drawerOpen;
  }, [drawerOpen, isMobile]);

  const breadcrumbTitles = [page.group, page.section, page.title].filter(
    (title): title is string => Boolean(title),
  );
  const breadcrumbItems = isMobile && breadcrumbTitles.length > 1
    ? [
        {
          title: (
            <Popover
              trigger="click"
              placement="bottomLeft"
              content={(
                <ol className="admin-breadcrumb-path" aria-label="Đường dẫn đầy đủ">
                  {breadcrumbTitles.map((title, index) => <li key={index}>{title}</li>)}
                </ol>
              )}
            >
              <Button type="text" size="small" aria-label="Xem đường dẫn đầy đủ">…</Button>
            </Popover>
          ),
        },
        { title: <span title={page.title} aria-current="page">{page.title}</span> },
      ]
    : breadcrumbTitles.map((title, index) => ({
        title: <span aria-current={index === breadcrumbTitles.length - 1 ? "page" : undefined}>{title}</span>,
      }));

  const userName = session.full_name || session.username;
  const userRoles = session.roles.map((role) => roleLabels[role]).join(", ") || "Chưa có vai trò";
  // Who is signed in, above the pages. Narrowed to icons only the picture fits; hover tells the rest.
  const user = (compact: boolean) => (
    <div className="admin-user" role="group" aria-label="Người đang đăng nhập" title={`${userName} · ${userRoles}`}>
      <Avatar size={compact ? 32 : 40} icon={<UserOutlined aria-hidden="true" />} />
      {!compact && (
        <div className="admin-user-text">
          <Typography.Text strong>{userName}</Typography.Text>
          <Typography.Text type="secondary">{userRoles}</Typography.Text>
        </div>
      )}
    </div>
  );

  const navigation = (
    <nav id="admin-navigation" aria-label="Điều hướng chính" className="admin-nav">
      <Menu
        mode="inline"
        inlineCollapsed={!isMobile && collapsed}
        selectedKeys={[page.key]}
        // Section headings with every page listed under them: there is nothing to unfold.
        items={navigationItemsFor(session).map((item) => "children" in item ? {
          type: "group" as const,
          key: item.key,
          label: item.label,
          children: item.children.map((child) => ({
            ...child,
            title: child.label,
            label: <NavLink to={child.key} aria-current={page.key === child.key ? "page" : undefined}>{child.label}</NavLink>,
          })),
        } : {
          ...item,
          title: item.label,
          label: <NavLink to={item.key} end={item.key === "/"}>{item.label}</NavLink>,
        })}
        onClick={() => {
          if (isMobile) setDrawerOpen(false);
        }}
      />
    </nav>
  );

  return (
    <Layout className="admin-shell">
      <a className="admin-skip-link" href="#main-content">Bỏ qua điều hướng</a>
      {isMobile ? (
        <Drawer
          className="admin-drawer"
          closable={false}
          title={<span className="admin-brand-title"><BrandLogos size={28} /><Typography.Text strong>Student EWS</Typography.Text></span>}
          extra={
            <Button
              type="text"
              aria-label="Đóng điều hướng"
              onClick={() => setDrawerOpen(false)}
            >
              Đóng
            </Button>
          }
          placement="left"
          width="min(280px, 100vw)"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
        >
          {user(false)}
          {navigation}
        </Drawer>
      ) : (
        <Layout.Sider
          className="admin-sidebar"
          width={240}
          collapsedWidth={72}
          collapsed={collapsed}
          theme="light"
          trigger={null}
        >
          <div className="admin-brand">
            {collapsed ? (
              <BrandLogos size={32} dluOnly />
            ) : (
              <>
                <BrandLogos size={32} />
                <Typography.Text strong>Student EWS</Typography.Text>
              </>
            )}
          </div>
          {user(collapsed)}
          {navigation}
          <div className="admin-sidebar-footer">
            <Button
              block
              type="text"
              aria-label={collapsed ? "Mở rộng điều hướng" : "Thu gọn điều hướng"}
              onClick={() => setCollapsed((value) => !value)}
              icon={collapsed ? <MenuUnfoldOutlined aria-hidden="true" /> : <MenuFoldOutlined aria-hidden="true" />}
            >
              {!collapsed && "Thu gọn"}
            </Button>
          </div>
        </Layout.Sider>
      )}

      <Layout className="admin-main-layout">
        <Layout.Header className="admin-header">
          {isMobile && (
            <Button
              ref={menuButtonRef}
              type="text"
              aria-label="Mở điều hướng"
              aria-expanded={drawerOpen}
              aria-controls="admin-navigation"
              onClick={() => setDrawerOpen(true)}
              icon={<MenuOutlined aria-hidden="true" />}
            />
          )}
          <Breadcrumb className="admin-breadcrumb" aria-label="Vị trí hiện tại" items={breadcrumbItems} />
          <Badge
            className="admin-current-term"
            status={currentTermStatus}
            text={(
              <span role="status" aria-label={`Kỳ hiện tại: ${currentTermLabel}`}>
                <span className="admin-current-term-prefix">Kỳ hiện tại: </span>
                {currentTerm && !currentTermQuery.isError && (
                  <span className="admin-current-term-year">{yearLabel} · </span>
                )}
                <span>{currentTerm && !currentTermQuery.isError ? termCode : currentTermLabel}</span>
              </span>
            )}
          />
          <AccountMenu session={session} />
        </Layout.Header>
        <Layout.Content className="admin-content">
          <main id="main-content" className="admin-main" tabIndex={-1}>
            <SessionContext.Provider value={session}>
              <Outlet context={{ currentTermError: currentTermQuery.isError }} />
            </SessionContext.Provider>
          </main>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}

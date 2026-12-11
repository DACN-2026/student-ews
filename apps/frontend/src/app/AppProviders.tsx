import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StyleProvider } from "@ant-design/cssinjs";
import { ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { useEffect, useState, type ReactNode } from "react";
import { BrowserRouter } from "react-router";
import { retryQuery } from "../shared/api/client";

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retry: retryQuery } },
      }),
  );

  useEffect(() => {
    const clearProtectedData = () => queryClient.removeQueries();
    window.addEventListener("academic360:unauthorized", clearProtectedData);
    return () => {
      window.removeEventListener("academic360:unauthorized", clearProtectedData);
    };
  }, []);

  return (
    <StyleProvider layer>
      <ConfigProvider
        locale={viVN}
        theme={{
          token: {
            colorPrimary: "#1677ff",
            colorBgLayout: "#f5f5f5",
            colorBgContainer: "#ffffff",
            fontSize: 14,
            borderRadius: 8,
          },
          // Wide tables fit a laptop screen before they need to scroll.
          components: { Table: { cellPaddingInline: 10 } },
        }}
      >
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>{children}</BrowserRouter>
        </QueryClientProvider>
      </ConfigProvider>
    </StyleProvider>
  );
}

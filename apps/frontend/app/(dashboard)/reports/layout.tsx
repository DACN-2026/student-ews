import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cảnh báo học tập" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

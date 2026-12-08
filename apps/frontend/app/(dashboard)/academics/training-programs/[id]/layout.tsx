import type { Metadata } from "next";

export const metadata: Metadata = { title: { absolute: "Chương trình đào tạo · SEWS" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

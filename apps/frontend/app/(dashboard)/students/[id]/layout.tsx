import type { Metadata } from "next";

export const metadata: Metadata = { title: { absolute: "Hồ sơ sinh viên · SEWS" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

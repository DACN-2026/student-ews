import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sinh viên" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

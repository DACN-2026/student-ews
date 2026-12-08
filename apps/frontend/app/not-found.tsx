import Link from "next/link";

export default function NotFound() {
  return <main className="mx-auto max-w-xl space-y-4 p-8">
    <h1 className="text-xl font-semibold text-slate-900">Không tìm thấy trang</h1>
    <p className="text-sm text-slate-600">Địa chỉ này không có trong hệ thống. Kiểm tra lại đường dẫn hoặc quay về trang Tổng quan.</p>
    <Link href="/dashboard" className="inline-block rounded-lg bg-lime-700 px-4 py-2 text-sm font-semibold text-white hover:bg-lime-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Về Tổng quan</Link>
  </main>;
}

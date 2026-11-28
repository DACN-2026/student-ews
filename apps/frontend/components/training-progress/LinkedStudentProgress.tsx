"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import LoadingState from "@/components/ui/LoadingState";
import Modal from "@/components/ui/Modal";
import { linkedStudentId } from "@/lib/student-progress-context";

const StudentProgressDetail = dynamic(() => import("./StudentProgressDetail"), { loading: () => <LoadingState variant="detail" label="Đang tải chi tiết tiến độ…" /> });

/** The student named in the address, opened over the progress list. Must sit inside a Suspense boundary. */
export default function LinkedStudentProgress({ academicTermId }: { academicTermId?: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const studentId = linkedStudentId(`?${params.toString()}`);
  if (!studentId) return null;

  // Closing drops only the student, so the chosen term stays.
  const close = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("student");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  return (
    <Modal isOpen onClose={close} title="Tiến độ học tập" maxWidth="6xl">
      <StudentProgressDetail key={`${studentId}:${academicTermId ?? ""}`} studentId={studentId} academicTermId={academicTermId} showStudentHeader />
    </Modal>
  );
}

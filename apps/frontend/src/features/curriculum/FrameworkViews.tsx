import { useState } from "react";
import { Flex, Input, Select, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Document, Item } from "./api";
import { itemColumns } from "./CurriculumTables";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import { trackLabel } from "../progress/CurriculumProgressPage";

const common = "COMMON";
const specialization = (code: string) => (code === common ? "Chung" : trackLabel[code] ?? code);

// A column nobody filled in only takes room; non-accumulating courses are tagged by their name.
function courseColumns(items: Item[]) {
  const shown: Record<string, boolean> = {
    block_code: items.some((item) => item.block_code),
    track: items.some((item) => item.track),
    origin: items.some((item) => item.origin && item.origin !== "DIRECT"),
    is_non_accumulating: false,
  };
  return itemColumns
    .filter((column) => !("dataIndex" in column) || shown[String(column.dataIndex)] !== false)
    .map((column) =>
      "dataIndex" in column && column.dataIndex === "course_name"
        ? { ...column, render: (name: string, item: Item) => <>{name} {item.is_non_accumulating && <Tag>Không tích lũy</Tag>}</> }
        : column,
    );
}

export function CourseList({ items, extraColumns = [] }: { items: Item[]; extraColumns?: ColumnsType<Item> }) {
  const [search, setSearch] = useState("");
  const [semester, setSemester] = useState<number>();
  const [track, setTrack] = useState<string>();
  const [requirement, setRequirement] = useState<string>();
  const [page, setPage] = useState(1);
  // A new filter starts again from the first page.
  const choose = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const needle = search.trim().toLowerCase();
  const shown = items
    .filter(
      (item) =>
        (!needle || `${item.course_code} ${item.course_name}`.toLowerCase().includes(needle)) &&
        (semester === undefined || item.semester === semester) &&
        (track === undefined || (item.track || common) === track) &&
        (requirement === undefined || item.requirement === requirement),
    )
    // By semester; within one the document's own order is kept.
    .sort((a, b) => (a.semester ?? 0) - (b.semester ?? 0));
  const semesters = [...new Set(items.map((item) => item.semester ?? 0))].sort((a, b) => a - b);
  const tracks = [...new Set(items.map((item) => item.track || common))];
  return (
    <>
      <Flex wrap gap="small" style={{ marginBottom: 16 }}>
        <Input allowClear placeholder="Tìm mã hoặc tên môn" style={{ width: 260 }} value={search} onChange={(event) => choose(setSearch)(event.target.value)} />
        <Select allowClear placeholder="Kỳ" style={{ width: 110 }} value={semester} onChange={choose(setSemester)}
          options={semesters.map((value) => ({ value, label: value ? `Kỳ ${value}` : "Chưa xếp kỳ" }))} />
        {tracks.length > 1 && (
          <Select allowClear placeholder="Chuyên ngành" style={{ width: 200 }} value={track} onChange={choose(setTrack)}
            options={tracks.map((value) => ({ value, label: specialization(value) }))} />
        )}
        <Select allowClear placeholder="Yêu cầu" style={{ width: 140 }} value={requirement} onChange={choose(setRequirement)}
          options={[{ value: "REQUIRED", label: "Bắt buộc" }, { value: "ELECTIVE", label: "Tự chọn" }]} />
      </Flex>
      <Table
        rowKey="position"
        dataSource={shown}
        columns={[...courseColumns(items), ...extraColumns]}
        scroll={{ x: 720 }}
        pagination={{ current: page, pageSize: 15, showSizeChanger: false, onChange: setPage }}
      />
    </>
  );
}

type Group = Document["selection_groups"][number];

export function EligibleCourses({ document, group }: { document?: Document; group: Group }) {
  return (
    <Space orientation="vertical" size={4}>
      {(group.eligible_course_codes ?? []).map((code, index) => {
        const names = [
          ...new Set(
            (document?.items ?? [])
              .filter((item) => item.course_code === code && (!group.track || !item.track || item.track === group.track))
              .map((item) => item.course_name),
          ),
        ];
        return (
          <span key={`${code}-${index}`}>
            <Typography.Text code>{code}</Typography.Text> — {names.length ? names.join(" / ") : "Chưa có tên học phần"}
          </span>
        );
      })}
    </Space>
  );
}

type Block = Document["blocks"][number];
// A row of the block table: a block with its sub-blocks and courses, or one of those courses.
type BlockRow = { key: string; code: string; name: string; credits: number | null; course?: Item; children?: BlockRow[] };

function blockTree(blocks: Block[], items: Item[]) {
  const nodes = blocks.map((block) => ({ block, row: { key: block.code, code: block.code, name: block.name, credits: block.required_credits } as BlockRow }));
  const byCode = new Map(nodes.map(({ block, row }) => [block.code, row]));
  const roots = nodes.filter(({ block, row }) => {
    const parent = block.parent ? byCode.get(block.parent) : undefined;
    if (parent) (parent.children ??= []).push(row);
    return !parent;
  });
  // Courses follow the sub-blocks, by semester.
  for (const item of [...items].sort((a, b) => (a.semester ?? 0) - (b.semester ?? 0))) {
    const row = item.block_code ? byCode.get(item.block_code) : undefined;
    if (row) (row.children ??= []).push({ key: `course-${item.position}`, code: item.course_code, name: item.course_name, credits: item.credits, course: item });
  }
  return roots.map(({ row }) => row);
}

const blockColumns: ColumnsType<BlockRow> = [
  { title: "Khối / mã môn", dataIndex: "code", width: 200 },
  {
    title: "Tên", dataIndex: "name",
    render: (name: string, row) => {
      if (row.course) return <>{name} {row.course.is_non_accumulating && <Tag>Không tích lũy</Tag>} {row.course.track && <Tag>{specialization(row.course.track)}</Tag>}</>;
      const courses = row.children?.filter((child) => child.course).length;
      return <><Typography.Text strong>{name}</Typography.Text>{courses ? <Typography.Text type="secondary"> · {courses} học phần</Typography.Text> : null}</>;
    },
  },
  { ...centerColumn, title: "Kỳ", key: "semester", render: (_, row) => row.course?.semester },
  { ...centerColumn, title: "Yêu cầu", key: "requirement", render: (_, row) => row.course && (row.course.requirement === "REQUIRED" ? "Bắt buộc" : "Tự chọn") },
  { ...numberColumn, title: "Tín chỉ", dataIndex: "credits", render: (n: number | null, row) => (row.course ? n : <Typography.Text strong>Yêu cầu {n}</Typography.Text>) },
];

export function FrameworkRules({ document }: { document: Document }) {
  const blocks = document.blocks ?? [];
  const groupName = (group: Group) => {
    const name = group.name ?? blocks.find((block) => block.code === group.block_code)?.name;
    return name ? `${group.block_code} — ${name}` : group.code;
  };
  return (
    <>
      <Typography.Title level={5}>Khối kiến thức</Typography.Title>
      <Table
        rowKey="key"
        dataSource={blockTree(blocks, document.items ?? [])}
        pagination={false}
        scroll={{ x: 720 }}
        // The blocks that only hold other blocks start open; a block's courses open on demand.
        expandable={{ defaultExpandedRowKeys: blocks.map((block) => block.parent).filter((code): code is string => Boolean(code)), expandRowByClick: true }}
        columns={blockColumns}
      />
      <Typography.Title level={5} style={{ marginTop: 24 }}>Nhóm tự chọn</Typography.Title>
      <Table
        rowKey="code"
        dataSource={document.selection_groups ?? []}
        pagination={false}
        expandable={{ expandedRowRender: (group) => <EligibleCourses document={document} group={group} /> }}
        columns={[
          { title: "Nhóm", render: (_, group) => groupName(group) },
          { ...centerColumn, title: "Chuyên ngành", dataIndex: "track", render: (value: string | null) => (value ? specialization(value) : "") },
          { ...numberColumn, title: "TC tối thiểu", dataIndex: "minimum_credits", render: (n: number | null) => n ?? "Chưa xác minh" },
          { ...centerColumn, title: "Có thể chọn", render: (_, group) => `${group.eligible_course_codes?.length ?? 0} học phần` },
        ]}
      />
    </>
  );
}

export function FrameworkTerms({ document }: { document: Document }) {
  return (
    <Table
      rowKey={(row) => `${row.semester}-${row.specialization}`}
      dataSource={document.semester_summaries ?? []}
      pagination={false}
      scroll={{ x: 600 }}
      columns={[
        { ...numberColumn, title: "Kỳ", dataIndex: "semester" },
        { ...centerColumn, title: "Chuyên ngành", dataIndex: "specialization", render: (value: string) => specialization(value) },
        { ...wideNumberColumn, title: "TC cung cấp (theo văn bản)", dataIndex: "offered_credits_total" },
        { ...wideNumberColumn, title: "TC phải chọn", dataIndex: "elective_credits_to_register" },
        { ...wideNumberColumn, title: "TC đăng ký (theo văn bản)", dataIndex: "total_credits_to_register_excluding_non_accumulating" },
      ]}
    />
  );
}

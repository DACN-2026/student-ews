import { useState } from "react";
import { Card, Segmented, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Document, Item, Selection, Totals } from "./api";
import { numberColumn, wideNumberColumn } from "../../shared/ui/columns";

export const groupTypeLabels: Record<string, string> = {
  GENERAL: "Tự chọn",
  SUPPORT: "Tự chọn bổ trợ",
  CHOICE: "Chọn trong nhóm",
};
export const registrationRuleLabels: Record<string, string> = {
  MANDATORY: "Bắt buộc đăng ký",
  GROUP_CHOICE: "Chọn trong nhóm",
};
export const offeredCredits = (item: Item) =>
  item.row_type === "GROUP_PLACEHOLDER"
    ? item.credits * (item.member_codes?.length ?? 1)
    : item.credits;
export const groupOffered = (document: Document, code: string) =>
  document.items
    .filter((item) => item.selection_group === code)
    .reduce((sum, item) => sum + offeredCredits(item), 0);

export function RegistrationTag({ item }: { item: Item }) {
  if (item.registration_rule === "MANDATORY")
    return item.requirement === "ELECTIVE" ? (
      <Tag color="blue">Tự chọn · Bắt buộc đăng ký</Tag>
    ) : (
      <Tag>Bắt buộc đăng ký</Tag>
    );
  if (item.registration_rule === "GROUP_CHOICE")
    return <Tag color="default">Chọn trong nhóm</Tag>;
  return <Tag color="warning">Chưa xác định</Tag>;
}

const sum = (items: Item[]) =>
  items.reduce((total, item) => total + item.credits, 0);
const accumulating = (items: Item[]) =>
  sum(items.filter((item) => !item.is_non_accumulating));

/**
 * The obligations of a term (SPEC 20): required courses, electives that must be registered,
 * and the groups a student chooses from. TC phải đăng ký = required + designated + group minimums.
 */
export function planObligations(document: Document, totals: Totals) {
  const mandatory = document.items.filter(
    (item) =>
      item.registration_rule === "MANDATORY" && item.requirement === "REQUIRED",
  );
  const designated = document.items.filter(
    (item) =>
      item.registration_rule === "MANDATORY" && item.requirement === "ELECTIVE",
  );
  // A group fully covered by designated courses offers no further choice.
  const groups = (document.selection_groups ?? [])
    .map((group) => ({
      group,
      items: document.items.filter(
        (item) =>
          item.selection_group === group.code &&
          item.registration_rule === "GROUP_CHOICE",
      ),
    }))
    .filter((entry) => entry.items.length > 0);
  return {
    mandatory,
    designated,
    groups,
    credits: {
      mandatory: accumulating(mandatory),
      designated: accumulating(designated),
      groups: totals.required_to_select ?? 0,
    },
  };
}

export function groupTitle(document: Document, group: Selection) {
  const minimum = group.minimum_credits ?? "chưa xác định";
  const name =
    group.name || groupTypeLabels[group.group_type ?? ""] || group.code;
  const designated = document.items
    .filter(
      (item) =>
        item.selection_group === group.code &&
        item.registration_rule === "MANDATORY",
    )
    .reduce((total, item) => total + item.credits, 0);
  const remaining =
    designated > 0 && group.minimum_credits !== null
      ? ` (đã có ${designated} TC bắt buộc đăng ký, chọn thêm ${Math.max(0, group.minimum_credits - designated)} TC)`
      : "";
  return `${name}: chọn tối thiểu ${minimum}/${groupOffered(document, group.code)} TC${remaining}`;
}

// Why an elective must be registered: its note, or a group whose minimum equals what it offers.
function designatedReason(document: Document, item: Item) {
  if (item.registration_note) return item.registration_note;
  const group = document.selection_groups.find(
    (g) => g.code === item.selection_group,
  );
  return group
    ? `Nhóm ${group.name || group.code}: tối thiểu ${group.minimum_credits ?? "?"} TC bằng tổng TC cung cấp`
    : "";
}

const split = (item: Item) =>
  [item.theory_credits, item.exercise_credits, item.practice_credits]
    .map((value) => value ?? "–")
    .join(" / ");

function courseColumns(extra: ColumnsType<Item> = []): ColumnsType<Item> {
  return [
    {
      title: "Mã học phần",
      width: 150,
      render: (_, item) =>
        item.row_type === "GROUP_PLACEHOLDER" ? (
          <Space orientation="vertical" size={0}>
            <Typography.Text type="secondary">
              Chọn 1 trong {item.member_codes?.length ?? 0}:
            </Typography.Text>
            {item.member_codes?.map((code) => (
              <Typography.Text code key={code}>
                {code}
              </Typography.Text>
            ))}
          </Space>
        ) : (
          <Typography.Text code>{item.course_code}</Typography.Text>
        ),
    },
    {
      title: "Tên học phần",
      render: (_, item) =>
        item.is_non_accumulating || item.registration_note ? (
          <Space orientation="vertical" size={2}>
            <span>{item.course_name}</span>
            <Space size={4} wrap>
              {item.is_non_accumulating && <Tag>Không tích lũy</Tag>}
              {item.registration_note && (
                <Typography.Text type="secondary">
                  {item.registration_note}
                </Typography.Text>
              )}
            </Space>
          </Space>
        ) : (
          item.course_name
        ),
    },
    { ...numberColumn, title: "TC", dataIndex: "credits", width: 60 },
    { ...numberColumn, title: "LT / BT / TH", width: 110, render: (_, item) => split(item) },
    {
      ...wideNumberColumn, title: "Đánh giá QT / Thi",
      width: 130,
      render: (_, item) =>
        item.continuous_assessment_percent != null
          ? `${item.continuous_assessment_percent}% / ${item.final_exam_percent ?? "–"}%`
          : "—",
    },
    {
      title: "Hình thức thi",
      width: 110,
      render: (_, item) => item.exam_format || "—",
    },
    ...extra,
  ];
}

function Section({
  title,
  caption,
  items,
}: {
  title: string;
  caption?: string;
  items: Item[];
}) {
  return (
    <Card size="small" title={title}>
      {caption && (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          {caption}
        </Typography.Paragraph>
      )}
      <div className="catalog-table-scroll">
        <Table<Item>
          size="small"
          rowKey="position"
          pagination={false}
          scroll={{ x: 800 }}
          dataSource={items}
          columns={courseColumns()}
        />
      </div>
    </Card>
  );
}

const countLabel = (items: Item[]) =>
  `${items.length} học phần · ${sum(items)} TC`;

/** The term as students see it: what must be registered and what can be chosen. */
export default function PlanRegistration({
  document,
  totals,
}: {
  document: Document;
  totals: Totals;
}) {
  const [view, setView] = useState<"obligation" | "list">("obligation");
  const { mandatory, designated, groups, credits } = planObligations(
    document,
    totals,
  );
  return (
    <Space
      orientation="vertical"
      size="middle"
      className="w-full"
      aria-label="Nghĩa vụ đăng ký của học kỳ"
    >
      <div>
        <Typography.Text strong>
          Phải đăng ký: {totals.to_register} TC tích lũy
          {totals.to_register_non_accumulating > 0 &&
            ` và ${totals.to_register_non_accumulating} TC không tích lũy`}
        </Typography.Text>
        <div>
          <Typography.Text type="secondary">
            = Bắt buộc {credits.mandatory} + Tự chọn bắt buộc đăng ký{" "}
            {credits.designated} + Tối thiểu các nhóm tự chọn {credits.groups}
          </Typography.Text>
        </div>
      </div>
      <Segmented
        value={view}
        onChange={(value) => setView(value as "obligation" | "list")}
        options={[
          { value: "obligation", label: "Theo nghĩa vụ" },
          { value: "list", label: "Danh sách" },
        ]}
      />
      {view === "obligation" ? (
        <>
          {mandatory.length > 0 && (
            <Section
              title={`Bắt buộc — ${countLabel(mandatory)}`}
              items={mandatory}
            />
          )}
          {designated.length > 0 && (
            <Section
              title={`Tự chọn bắt buộc đăng ký — ${countLabel(designated)}`}
              caption={[
                ...new Set(
                  designated.map((item) => designatedReason(document, item)),
                ),
              ]
                .filter(Boolean)
                .join(" · ")}
              items={designated}
            />
          )}
          {groups.map(({ group, items }) => (
            <Section
              key={group.code}
              title={`Nhóm ${groupTitle(document, group)}`}
              caption={
                items.some((item) => item.is_non_accumulating)
                  ? "Học phần không tích lũy: không tính vào TC tích lũy."
                  : undefined
              }
              items={items}
            />
          ))}
          {!document.items.length && (
            <Typography.Text type="secondary">
              Kế hoạch chưa có học phần.
            </Typography.Text>
          )}
        </>
      ) : (
        <div className="catalog-table-scroll">
          <Table<Item>
            size="small"
            rowKey="position"
            pagination={false}
            scroll={{ x: 1100 }}
            dataSource={document.items}
            columns={courseColumns([
              {
                title: "Phân loại CTĐT",
                width: 120,
                render: (_, item) =>
                  item.requirement === "REQUIRED" ? "Bắt buộc" : "Tự chọn",
              },
              {
                title: "Nghĩa vụ đăng ký",
                width: 200,
                render: (_, item) => (
                  <Space orientation="vertical" size={2}>
                    <RegistrationTag item={item} />
                    {item.selection_group && (
                      <Typography.Text type="secondary">
                        Nhóm {item.selection_group}
                      </Typography.Text>
                    )}
                  </Space>
                ),
              },
            ])}
          />
        </div>
      )}
    </Space>
  );
}

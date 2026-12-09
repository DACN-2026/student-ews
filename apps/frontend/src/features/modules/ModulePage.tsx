import { Alert, Card, Flex, Table, Tag, Typography } from "antd";
import type { AcademicModule } from "./modules";

export default function ModulePage({ module }: { module: AcademicModule }) {
  return (
    <Flex vertical gap="large" className="admin-page">
      <div>
        <Tag>{module.group}</Tag>
        <Tag>{module.scope}</Tag>
        <Typography.Title level={1} className="admin-page-title">{module.title}</Typography.Title>
        <Typography.Paragraph>{module.description}</Typography.Paragraph>
      </div>
      <Alert
        type="info"
        showIcon
        title="Chức năng đang được xây dựng"
        description="Đây là giao diện khung để thống nhất phạm vi chức năng. Dữ liệu và các thao tác nghiệp vụ sẽ được bổ sung sau."
      />
      <Card title="Chức năng dự kiến">
        <ul>
          {module.features.map((feature) => <li key={feature}>{feature}</li>)}
        </ul>
      </Card>
      <Card title="Danh sách dự kiến">
        <Table
          rowKey="id"
          columns={module.columns.map((title, index) => ({ title, dataIndex: `column${index}` }))}
          dataSource={[]}
          pagination={false}
          scroll={{ x: 760 }}
          locale={{ emptyText: "Chưa có dữ liệu — chức năng đang được xây dựng" }}
        />
      </Card>
    </Flex>
  );
}

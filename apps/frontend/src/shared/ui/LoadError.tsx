import { Alert, Button, Result } from "antd";
import { ApiClientError } from "../api/client";

// A failed load: something that does not exist is said so, anything else can be tried again.
export default function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (error instanceof ApiClientError && error.status === 404) return <Result status="404" title={error.message} />;
  return <Alert type="error" showIcon title={error.message} action={<Button onClick={onRetry}>Thử lại</Button>} />;
}

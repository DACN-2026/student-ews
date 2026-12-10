import type { ReactNode } from "react";
import { ArrowLeftOutlined, UserOutlined } from "@ant-design/icons";
import { Button, Flex, type ButtonProps } from "antd";
import { useHref, useLinkClickHandler, useLocation } from "react-router";

export type Back = { to: string; label: string };

// A list that opens a page it does not own sends the way back along with the link, as {back}.
export function useBack(fallback: Back): Back {
  return (useLocation().state as { back?: Back } | null)?.back ?? fallback;
}

// A link that looks like a button: it stays a real link, so it opens in a new tab like any other.
function LinkButton({ to, children, ...props }: Omit<ButtonProps, "href" | "onClick"> & { to: string; children: ReactNode }) {
  const href = useHref(to);
  const onClick = useLinkClickHandler(to);
  return <Button {...props} href={href} onClick={onClick}>{children}</Button>;
}

// The top of a detail page. The way back sits on the left and the way to the student on the right, so
// the two are not read as one.
export default function DetailNav({ back, profile }: { back: Back; profile?: string }) {
  return <Flex justify="space-between" wrap gap="small">
    <LinkButton to={back.to} icon={<ArrowLeftOutlined aria-hidden />}>{back.label}</LinkButton>
    {profile && <LinkButton to={profile} icon={<UserOutlined aria-hidden />} color="primary" variant="outlined">Xem hồ sơ sinh viên</LinkButton>}
  </Flex>;
}

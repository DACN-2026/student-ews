import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { expect, it } from "vitest";
import DetailNav from "./DetailNav";

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}
const mount = (profile?: string) => render(<MemoryRouter initialEntries={["/chi-tiet"]}>
  <DetailNav back={{ to: "/danh-sach?page=2", label: "Danh sách kiểm tra" }} profile={profile} /><Location />
</MemoryRouter>);

it("names the way back and the way to the student as two separate links", () => {
  mount("/sinh-vien/001");
  expect(screen.getByRole("link", { name: "Danh sách kiểm tra" })).toHaveAttribute("href", "/danh-sach?page=2");
  expect(screen.getByRole("link", { name: "Xem hồ sơ sinh viên" })).toHaveAttribute("href", "/sinh-vien/001");
  fireEvent.click(screen.getByRole("link", { name: "Xem hồ sơ sinh viên" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/sinh-vien/001");
});

it("offers only the way back where the page is the student's own profile", () => {
  mount();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  fireEvent.click(screen.getByRole("link", { name: "Danh sách kiểm tra" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/danh-sach?page=2");
});

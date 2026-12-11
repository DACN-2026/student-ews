import { expect, it } from "vitest";
import { planCodeLabel } from "./frameworkNavigation";

// A semester plan's code is built by the system; screens say what it stands for.
it("reads a semester plan code in words and keeps any other code", () => {
  expect(planCodeLabel("DHCQ2022-2022-2023-HK02-COMMON")).toBe("DHCQ2022 · HK02 2022-2023 · Phần chung");
  expect(planCodeLabel("DHCQ2023-2024-2025-HK01-SOFTWARE")).toBe("DHCQ2023 · HK01 2024-2025 · Phần mềm");
  expect(planCodeLabel("CQ22CT-PM")).toBe("CQ22CT-PM");
});

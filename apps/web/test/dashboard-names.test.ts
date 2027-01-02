// Dec 29: a new dashboard was named after how many there were, so after deleting one of three the next was a second "Dashboard 3".
import { expect, it } from "vitest";
import { newDashboardName } from "@/components/dashboards/Dashboards";

it("a new dashboard never takes a name already in the list", () => {
  expect(newDashboardName([])).toBe("My dashboard");
  expect(newDashboardName(["My dashboard"])).toBe("Dashboard 2");
  expect(newDashboardName(["My dashboard", "Dashboard 3"])).toBe("Dashboard 4");
  expect(newDashboardName(["dashboard 4 ", "Dashboard 3", "NBA"])).toBe("Dashboard 5");
});

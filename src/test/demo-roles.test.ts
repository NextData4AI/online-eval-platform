import { describe, expect, it } from "vitest";
import { demoRoleView } from "@/lib/demo-roles";

describe("Demo 角色视角", () => {
  it("运营视角不展示评测运营总览", () => {
    expect(demoRoleView("user").canViewOverview).toBe(false);
  });
  it("运营 admin 视角展示评测运营总览", () => {
    expect(demoRoleView("admin").canViewOverview).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
import { requireRoleSwitch, resolveOperatorAccess } from "@/lib/operator-access";

describe("运营角色权限", () => {
  it("运营无法查看总览，即使伪造管理员视角", () => {
    expect(resolveOperatorAccess(false, "admin")).toEqual({ role: "user", canSwitch: false, canViewOverview: false });
  });
  it("运营 admin 默认可查看总览", () => {
    expect(resolveOperatorAccess(true, undefined).canViewOverview).toBe(true);
  });
  it("管理员切换运营视角后不能查看总览", () => {
    expect(resolveOperatorAccess(true, "user")).toEqual({ role: "user", canSwitch: true, canViewOverview: false });
  });
  it("普通运营不能切换角色获得管理员权限", () => {
    expect(() => requireRoleSwitch(false, "admin")).toThrow("无权切换角色");
  });
  it("管理员可切换两种视角", () => {
    expect(() => requireRoleSwitch(true, "user")).not.toThrow();
    expect(() => requireRoleSwitch(true, "admin")).not.toThrow();
  });
});
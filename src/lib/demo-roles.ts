export type DemoRole = "admin" | "user";

// Presentation only: never use this helper to authorize backend access.
export function demoRoleView(role: DemoRole) {
  return { role, canViewOverview: role === "admin" };
}
export type DemoRoleView = ReturnType<typeof demoRoleView>;
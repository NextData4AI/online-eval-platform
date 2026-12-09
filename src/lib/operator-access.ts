export type OperatorRole = "admin" | "user";
export function resolveOperatorAccess(isAdmin: boolean, selectedRole: unknown) {
  const role: OperatorRole = isAdmin && selectedRole !== "user" ? "admin" : "user";
  return { role, canSwitch: isAdmin, canViewOverview: role === "admin" };
}
export type OperatorAccess = ReturnType<typeof resolveOperatorAccess>;
export function requireRoleSwitch(isAdmin: boolean, role: OperatorRole) {
  if (!isAdmin || (role !== "admin" && role !== "user")) throw new Error("无权切换角色");
}
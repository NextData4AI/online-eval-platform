import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRoleSwitch, resolveOperatorAccess, type OperatorRole } from "./operator-access";

export const getOperatorAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error) throw new Error("无法验证角色，请重试");
    const { data: view, error: viewError } = await context.supabase.from("operator_views").select("selected_role").eq("user_id", context.userId).maybeSingle();
    if (viewError) throw new Error("无法读取角色，请重试");
    return resolveOperatorAccess(isAdmin === true, view?.selected_role);
  });

export const switchOperatorRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { role: OperatorRole }) => {
    if (input.role !== "admin" && input.role !== "user") throw new Error("无效角色");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error) throw new Error("无法验证角色，请重试");
    requireRoleSwitch(isAdmin === true, data.role);
    const { error: saveError } = await context.supabase.from("operator_views").upsert({ user_id: context.userId, selected_role: data.role });
    if (saveError) throw new Error("角色切换失败，请重试");
    return resolveOperatorAccess(true, data.role);
  });
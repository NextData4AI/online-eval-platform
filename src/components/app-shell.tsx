import { useState, type ReactNode } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { switchOperatorRole } from "@/lib/operator-access.functions";
import type { OperatorAccess } from "@/lib/operator-access";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  LayoutDashboard,
  ClipboardCheck,
  Database,
  Sparkles,
  LogOut,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";

const NAV_ITEMS = [
  { title: "评测运营总览", url: "/" as const, icon: LayoutDashboard },
  { title: "人工标注队列", url: "/review" as const, icon: ClipboardCheck },
  { title: "评测数据集", url: "/cases" as const, icon: Database },
];

function AppSidebar({ access }: { access: OperatorAccess }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const switchRole = useServerFn(switchOperatorRole);
  const [switching, setSwitching] = useState(false);
  const items = NAV_ITEMS.filter((item) => item.url !== "/" || access.canViewOverview);
  async function changeRole(value: string) {
    if (value !== "admin" && value !== "user") return;
    setSwitching(true);
    try {
      await switchRole({ data: { role: value } });
      await router.invalidate();
      if (value === "user") await router.navigate({ to: "/review", replace: true });
    } catch {
      toast.error("角色切换失败，请重试");
    } finally { setSwitching(false); }
  }
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await router.navigate({ to: "/auth", replace: true });
  }
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const currentPath = useRouterState({
    select: (router) => router.location.pathname,
  });

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="h-14 flex-row items-center gap-2.5 border-b border-sidebar-border px-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Sparkles className="h-4 w-4" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-foreground">Maimai 评测运营</div>
            <div className="truncate text-[11px] text-muted-foreground">自动评测 · 人工标注 · 数据集</div>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>运营闭环</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const active = currentPath === item.url;
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <Link to={item.url} className="flex items-center gap-2.5">
                        <item.icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {!collapsed && (
        <SidebarFooter className="border-t border-sidebar-border p-3">
          <div className="rounded-md bg-muted/60 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-medium text-foreground">
              <span>当前角色</span>
              {access.canSwitch ? <Select value={access.role} onValueChange={(value) => void changeRole(value)} disabled={switching}>
                <SelectTrigger aria-label="切换角色" className="h-8 w-32 border-0 bg-background text-xs text-primary"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="admin">运营 admin</SelectItem><SelectItem value="user">运营</SelectItem></SelectContent>
              </Select> : <span className="text-primary">运营</span>}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {access.canViewOverview ? "可查看自动评测结果、完成会话标注并管理评测数据集" : "可完成会话标注并管理评测数据集"}
            </p>
          </div>
          <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-muted-foreground" onClick={() => void signOut()}><LogOut />退出登录</Button>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

export function AppShell({ children, access }: { children: ReactNode; access: OperatorAccess }) {
  const currentPath = useRouterState({
    select: (router) => router.location.pathname,
  });
  const currentTitle =
    NAV_ITEMS.find((i) => i.url === currentPath)?.title ?? "Maimai 评测运营平台";

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar access={access} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <h1 className="text-sm font-semibold text-foreground">{currentTitle}</h1>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}
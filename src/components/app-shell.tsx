import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { demoRoleView, type DemoRole, type DemoRoleView } from "@/lib/demo-roles";
import { DemoSessionContext, useDemoSession } from "@/components/demo-session";
import { DEMO_OPERATORS } from "@/lib/eval-assignment";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  LayoutDashboard,
  ClipboardCheck,
  Database,
  Sparkles,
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

function AppSidebar({ access, onRoleChange }: { access: DemoRoleView; onRoleChange: (role: DemoRole) => void }) {
  const { operatorId, setOperatorId } = useDemoSession();
  const items = NAV_ITEMS.filter((item) => item.url !== "/" || access.canViewOverview);
  function changeRole(value: string) {
    if (value !== "admin" && value !== "user") return;
    onRoleChange(value);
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
              <Select value={access.role} onValueChange={changeRole}>
                <SelectTrigger aria-label="切换角色" className="h-8 w-32 border-0 bg-background text-xs text-primary"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="admin">运营 admin</SelectItem><SelectItem value="user">运营</SelectItem></SelectContent>
              </Select>
            </div>
            {access.role === "user" && <div className="mt-2"><Select value={operatorId} onValueChange={setOperatorId}><SelectTrigger aria-label="当前运营成员" className="h-8 bg-background text-xs"><SelectValue /></SelectTrigger><SelectContent>{DEMO_OPERATORS.map((operator) => <SelectItem key={operator.id} value={operator.id}>{operator.name}</SelectItem>)}</SelectContent></Select></div>}
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {access.canViewOverview ? "可查看自动评测结果、完成会话标注并管理评测数据集" : "可完成会话标注并管理评测数据集"}
            </p>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<DemoRole>("admin");
  const [operatorId, setOperatorId] = useState("operator-1");
  const access = demoRoleView(role);
  const router = useRouter();
  const currentPath = useRouterState({
    select: (router) => router.location.pathname,
  });
  const currentTitle =
    NAV_ITEMS.find((i) => i.url === currentPath)?.title ?? "Maimai 评测运营平台";
  const overviewHidden = currentPath === "/" && !access.canViewOverview;
  useEffect(() => {
    if (overviewHidden) void router.navigate({ to: "/review", replace: true });
  }, [overviewHidden, router]);

  return (
    <DemoSessionContext.Provider value={{ role, operatorId, setOperatorId }}><SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar access={access} onRoleChange={setRole} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <h1 className="text-sm font-semibold text-foreground">{overviewHidden ? "人工标注队列" : currentTitle}</h1>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">{overviewHidden ? null : children}</main>
        </div>
      </div>
    </SidebarProvider></DemoSessionContext.Provider>
  );
}
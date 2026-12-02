import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ClipboardCheck,
  GitCompareArrows,
  BookMarked,
  ListChecks,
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
import { Badge } from "@/components/ui/badge";

const NAV_ITEMS = [
  { title: "评测运营总览", url: "/" as const, icon: LayoutDashboard },
  { title: "人工复核工作台", url: "/review" as const, icon: ClipboardCheck },
  { title: "人机分歧处理", url: "/divergence" as const, icon: GitCompareArrows },
  { title: "好坏案例集", url: "/cases" as const, icon: BookMarked },
  { title: "问题记录总表", url: "/issues" as const, icon: ListChecks },
];

function AppSidebar() {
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
            <div className="truncate text-[11px] text-muted-foreground">FoxESS 线上质量工作台</div>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>运营闭环</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => {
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
            <div className="flex items-center justify-between font-medium text-foreground">
              <span>全量机评准入线</span>
              <span className="font-mono text-primary">≥ 80%</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              人工/机评一致率达标后推进全量机评
            </p>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const currentPath = useRouterState({
    select: (router) => router.location.pathname,
  });
  const currentTitle =
    NAV_ITEMS.find((i) => i.url === currentPath)?.title ?? "Maimai 评测运营工作台";

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <h1 className="text-sm font-semibold text-foreground">{currentTitle}</h1>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="hidden font-mono text-xs sm:inline-flex">
                日抽样配额 60 条/人
              </Badge>
              <Badge variant="secondary" className="font-mono text-xs">
                统计周期 2026-11-30
              </Badge>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}
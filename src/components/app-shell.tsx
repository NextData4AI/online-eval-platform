import { useState, type ReactNode } from "react";
import { Link, Navigate, useRouterState } from "@tanstack/react-router";
import { Activity, BookOpen, ChevronDown, ChevronRight, ClipboardCheck, Database, FileText, FlaskConical, Globe, LayoutDashboard, Settings, SlidersHorizontal, Wrench, Bell } from "lucide-react";
import { DemoSessionProvider, useDemoSession } from "@/components/demo-session";
import { DEMO_OPERATORS } from "@/lib/eval-operator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sidebar, SidebarContent, SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

const NAV_ITEMS = [
  { title: "评测运营总览", url: "/" as const, icon: LayoutDashboard },
  { title: "人工标注队列", url: "/review" as const, icon: ClipboardCheck },
  { title: "评测数据集", url: "/cases" as const, icon: Database },
];

function AppSidebar() {
  const { state, setOpen, setOpenMobile, isMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const [observabilityOpen, setObservabilityOpen] = useState(true);
  const closeMobile = () => { if (isMobile) setOpenMobile(false); };
  return <Sidebar collapsible="icon" className="admin-sidebar border-r border-sidebar-border">
    <SidebarContent className="gap-0 pt-3">
      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem><SidebarMenuButton disabled tooltip="知识管理" className="h-10 disabled:opacity-70"><BookOpen /><span>知识管理</span>{!collapsed && <ChevronDown className="ml-auto" />}</SidebarMenuButton></SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton className="h-10 font-medium text-primary" tooltip="观测与运维" aria-expanded={observabilityOpen} onClick={() => { if (collapsed) setOpen(true); setObservabilityOpen(collapsed || !observabilityOpen); }}>
              <Activity /><span>观测与运维</span>{!collapsed && (observabilityOpen ? <ChevronDown className="ml-auto" /> : <ChevronRight className="ml-auto" />)}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {(observabilityOpen || collapsed) && <SidebarMenu className="mt-1">
          {!collapsed && <>
            <SidebarMenuItem><SidebarMenuButton disabled className="h-9 pl-10 disabled:opacity-60"><FileText /><span>问答观测中心</span></SidebarMenuButton></SidebarMenuItem>
            <SidebarMenuItem><SidebarMenuButton disabled className="h-9 pl-10 disabled:opacity-60"><ClipboardCheck /><span>回答质量日报</span></SidebarMenuButton></SidebarMenuItem>
            <SidebarMenuItem><SidebarMenuButton disabled className="h-9 pl-10 disabled:opacity-60"><BookOpen /><span>文档检索</span></SidebarMenuButton></SidebarMenuItem>
            <SidebarMenuItem><SidebarMenuButton disabled className="h-9 pl-10 disabled:opacity-60"><Bell /><span>告警管理</span></SidebarMenuButton></SidebarMenuItem>
            <SidebarMenuItem><SidebarMenuButton disabled className="h-9 pl-10 disabled:opacity-60"><SlidersHorizontal /><span>调试链路配置</span></SidebarMenuButton></SidebarMenuItem>
          </>}
          <SidebarMenuItem><SidebarMenuButton asChild isActive tooltip="评测运营中心" className="h-10 border-l-2 border-primary pl-10 group-data-[collapsible=icon]:pl-2">
            <Link to="/" onClick={closeMobile}><FlaskConical /><span>评测运营中心</span></Link>
          </SidebarMenuButton></SidebarMenuItem>
        </SidebarMenu>}
        <SidebarMenu className="mt-3 border-t border-sidebar-border pt-2">
          {[{ label: "模型与问答", icon: FlaskConical }, { label: "工具与 Agent", icon: Wrench }, { label: "系统配置", icon: Settings }].map((item) => <SidebarMenuItem key={item.label}><SidebarMenuButton disabled tooltip={item.label} className="h-10 disabled:opacity-70"><item.icon /><span>{item.label}</span>{!collapsed && <ChevronDown className="ml-auto" />}</SidebarMenuButton></SidebarMenuItem>)}
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
  </Sidebar>;
}

function AdminWorkspace({ children }: { children: ReactNode }) {
  const currentPath = useRouterState({ select: (router) => router.location.pathname });
  const { setOpenMobile } = useSidebar();
  const { operator, selectOperator } = useDemoSession();
  const isAdmin = operator.role === "admin";
  const currentTitle = NAV_ITEMS.find((item) => item.url === currentPath)?.title ?? "评测运营总览";
  return <>
    <header className="fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between border-b border-border bg-card px-3 md:px-4">
      <div className="flex min-w-0 items-center gap-2">{isAdmin && <SidebarTrigger aria-label="展开或收起导航" />}<span className="truncate text-sm font-semibold">Maimai - AI助手后台</span></div>
      <div className="flex shrink-0 items-center gap-4 text-xs">
        <div className="hidden items-center gap-1.5 text-muted-foreground sm:flex"><Globe className="size-3.5" /><span>简体中文</span></div>
        <span className="hidden text-muted-foreground sm:inline">演示角色</span>
        <Select value={operator.id} onValueChange={selectOperator}>
          <SelectTrigger aria-label="演示角色" className="h-8 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {DEMO_OPERATORS.map((item) => <SelectItem key={item.id} value={item.id}>{item.role === "admin" ? `标注管理员 · ${item.displayName}` : item.displayName}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </header>
    <div className="flex min-h-svh w-full pt-12">
      {isAdmin && <AppSidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        <section className="border-b border-border bg-card px-4 pt-4 md:px-6">
          <nav aria-label="当前位置" className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span>观测与运维</span><ChevronRight className="size-3" /><span>评测运营中心</span><ChevronRight className="size-3" /><span className="text-foreground">{currentTitle}</span></nav>
          <h1 className="mb-3 flex items-center gap-2 text-xl font-semibold"><FlaskConical className="size-5 text-primary" />评测运营中心</h1>
          <nav aria-label="评测运营页面" className="flex gap-4 overflow-x-auto md:gap-7">
            {NAV_ITEMS.filter((item) => isAdmin || item.url !== "/").map((item) => (
              <Link key={item.url} to={item.url} activeOptions={{ exact: true }} aria-current={currentPath === item.url ? "page" : undefined}
                className="inline-flex h-11 shrink-0 items-center gap-2 border-b border-transparent text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:text-primary focus-visible:underline focus-visible:underline-offset-4 focus-visible:outline-none aria-[current=page]:border-primary aria-[current=page]:text-primary"
                onClick={() => setOpenMobile(false)}>
                <item.icon className="size-4" />{item.title}
              </Link>
            ))}
          </nav>
        </section>
        <main key={operator.id} className="min-w-0 flex-1 p-4 md:p-6">
          {!isAdmin && currentPath === "/" ? <Navigate to="/review" replace /> : children}
        </main>
      </div>
    </div>
  </>;
}

export function AppShell({ children }: { children: ReactNode }) {
  return <DemoSessionProvider><SidebarProvider className="admin-shell bg-background"><AdminWorkspace>{children}</AdminWorkspace></SidebarProvider></DemoSessionProvider>;
}

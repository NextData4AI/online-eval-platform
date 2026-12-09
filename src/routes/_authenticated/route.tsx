import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getOperatorAccess } from "@/lib/operator-access.functions";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const access = await getOperatorAccess();
    return { access };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { access } = Route.useRouteContext();
  return <AppShell access={access}><Outlet /></AppShell>;
}
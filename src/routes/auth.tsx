import { useEffect, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { getOperatorAccess } from "@/lib/operator-access.functions";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [
    { title: "登录 | Maimai 评测运营平台" },
    { name: "description", content: "登录 Maimai 评测运营平台，进入会话人工标注与评测数据集。" },
    { property: "og:title", content: "登录 | Maimai 评测运营平台" },
    { property: "og:description", content: "登录 Maimai 评测运营平台，进入会话人工标注与评测数据集。" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: AuthPage,
});

function AuthPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function enter() {
    const access = await getOperatorAccess();
    await router.navigate({ to: access.canViewOverview ? "/" : "/review", replace: true });
  }
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      if (data.user && active) await enter();
    }).catch(() => { if (active) setError("无法验证登录身份，请重试。"); });
    return () => { active = false; };
  }, []);
  async function signIn(provider: "google" | "lovable") {
    setBusy(true); setError("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: `${window.location.origin}/auth` });
      if (result.error) throw result.error;
      if (!result.redirected) await enter();
    } catch { setError("登录未完成，请重试。"); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-background px-6">
    <div className="w-full max-w-sm space-y-6">
      <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground"><Sparkles /></div><h1 className="text-xl font-semibold">Maimai 评测运营</h1></div>
      <h2 className="text-sm text-muted-foreground">登录工作台</h2>
      <div className="space-y-3">
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => void signIn("google")}>
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="size-[18px]"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>使用 Google 继续
        </Button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => void signIn("lovable")}><LovableMark />使用 Lovable 继续</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  </main>;
}
import { useState, type FormEvent } from 'react';
import { LovableMark } from '@lovable.dev/cloud-auth-js/react';
import { lovable } from '@/integrations/lovable/index';
import { supabase } from '@/integrations/supabase/client';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { toast } from 'sonner';
export function OperatorLogin() {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true);
    try {
      const { error } = signup ? await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin } }) : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      if (signup) toast.success('请查看邮箱并完成验证后登录');
    } catch { toast.error(signup ? '注册失败，请检查邮箱和密码或稍后重试' : '登录失败，请检查邮箱、密码及邮箱验证状态'); }
    finally { setBusy(false); }
  }
  async function oauth(provider: 'google' | 'lovable') {
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) toast.error('登录失败，请稍后重试');
  }
  return <div className="flex min-h-screen items-center justify-center bg-background p-6"><div className="w-full max-w-sm space-y-6">
    <div><h1 className="text-2xl font-semibold">Maimai 评测运营平台</h1><p className="mt-2 text-sm text-muted-foreground">{signup ? '注册产品运营账号' : '登录评测运营工作台'}</p></div>
    <form className="space-y-4" onSubmit={event => void submit(event)}><div className="space-y-2"><Label htmlFor="login-email">邮箱</Label><Input id="login-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></div><div className="space-y-2"><Label htmlFor="login-password">密码</Label><Input id="login-password" type="password" minLength={8} autoComplete={signup ? 'new-password' : 'current-password'} required value={password} onChange={e => setPassword(e.target.value)} /></div><Button className="w-full" disabled={busy} type="submit">{busy ? '请稍候…' : signup ? '注册' : '登录'}</Button></form>
    <div className="space-y-2"><Button variant="outline" className="google-sign-in w-full gap-2.5" onClick={() => void oauth('google')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>使用 Google 继续</Button><Button variant="outline" className="w-full" onClick={() => void oauth('lovable')}><LovableMark />使用 Lovable 继续</Button></div>
    <Button variant="link" className="w-full" onClick={() => setSignup(!signup)}>{signup ? '已有账号？登录' : '没有账号？注册产品运营'}</Button>
  </div></div>;
}

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { getEvalTeam } from '@/lib/eval-team.functions';
import { toast } from 'sonner';
import type { EvalRecord } from '@/lib/eval-types';

type Team = Awaited<ReturnType<typeof getEvalTeam>> & { records: EvalRecord[] };
function decodeTeam(result: Awaited<ReturnType<typeof getEvalTeam>>): Team {
  return { ...result, records: JSON.parse(result.recordsJson) as EvalRecord[] };
}
const TeamContext = createContext<{ team: Team | null; session: Session | null; loading: boolean; refresh: () => Promise<Team | null> }>({ team: null, session: null, loading: true, refresh: async () => null });
export function EvalTeamProvider({ children }: { children: ReactNode }) {
  const getTeam = useServerFn(getEvalTeam);
  const [session, setSession] = useState<Session | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setTeam(null); return null; }
    const next = decodeTeam(await getTeam()); setTeam(next); return next;
  }
  useEffect(() => {
    let active = true;
    async function sync(next: Session | null) {
      if (!active) return;
      setSession(next); setTeam(null); setLoading(true);
      try { if (next) { const result = decodeTeam(await getTeam()); if (active) setTeam(result); } }
      catch { toast.error('账号权限读取失败，请重新登录'); }
      finally { if (active) setLoading(false); }
    }
    void supabase.auth.getSession().then(({ data }) => sync(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => { setTimeout(() => void sync(next), 0); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [getTeam]);
  return <TeamContext.Provider value={{ team, session, loading, refresh }}>{children}</TeamContext.Provider>;
}
export function useEvalTeam() { return useContext(TeamContext); }

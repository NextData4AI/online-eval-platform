import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { CURRENT_OPERATOR, DEMO_REVIEWERS, type DemoOperator } from "@/lib/eval-operator";

const SESSION_KEY = "maimai_eval_demo_operator";
export const DEMO_OPERATORS = [CURRENT_OPERATOR, ...DEMO_REVIEWERS];

const DemoSession = createContext<{ operator: DemoOperator; selectOperator: (id: string) => void }>({
  operator: CURRENT_OPERATOR,
  selectOperator: () => {},
});

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [operator, setOperator] = useState<DemoOperator>();
  useEffect(() => {
    const saved = window.sessionStorage.getItem(SESSION_KEY);
    setOperator(DEMO_OPERATORS.find((item) => item.id === saved) ?? CURRENT_OPERATOR);
  }, []);

  function selectOperator(id: string) {
    const next = DEMO_OPERATORS.find((item) => item.id === id);
    if (!next) return;
    window.sessionStorage.setItem(SESSION_KEY, id);
    setOperator(next);
  }

  if (!operator) return null;
  return <DemoSession.Provider value={{ operator, selectOperator }}>{children}</DemoSession.Provider>;
}

export function useDemoSession() {
  return useContext(DemoSession);
}

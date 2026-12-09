import { createContext, useContext } from "react";
import type { DemoRole } from "@/lib/demo-roles";

export const DemoSessionContext = createContext<{ role: DemoRole; operatorId: string; setOperatorId: (id: string) => void }>({
  role: "admin", operatorId: "operator-1", setOperatorId: () => {},
});
export const useDemoSession = () => useContext(DemoSessionContext);
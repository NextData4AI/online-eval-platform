import { useState } from "react";
import { toast } from "sonner";
import { UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QUEUE_RECIPIENTS, assignmentPatches, type AssignmentPick } from "@/lib/eval-assignment";
import { useEvalStore } from "@/lib/eval-store";
import { useDemoSession } from "./demo-session";

export function AssignQueueDialog({ picks, onClose, onAssigned }: { picks: AssignmentPick[]; onClose: () => void; onAssigned?: () => void }) {
  const [operatorId, setOperatorId] = useState("");
  const { records, patchRecords } = useEvalStore();
  const { role } = useDemoSession();
  function confirm() {
    if (role !== "admin" || !operatorId) return;
    const patches = assignmentPatches(records, picks, operatorId);
    if (!patches.size) { toast.error("所选会话已入队，请重新选择"); onClose(); return; }
    patchRecords(patches);
    toast.success(`已派 ${patches.size} 条至${QUEUE_RECIPIENTS.find((operator) => operator.id === operatorId)?.name}的人工标注队列`);
    onAssigned?.(); onClose();
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>派发人工标注</DialogTitle><DialogDescription>已选 {picks.length} 条会话</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label>接收运营</Label><Select value={operatorId} onValueChange={setOperatorId}><SelectTrigger aria-label="接收运营"><SelectValue placeholder="选择运营" /></SelectTrigger><SelectContent>{QUEUE_RECIPIENTS.map((operator) => <SelectItem key={operator.id} value={operator.id}>{operator.name}</SelectItem>)}</SelectContent></Select></div>
      <DialogFooter><Button variant="outline" onClick={onClose}>取消</Button><Button disabled={!operatorId || role !== "admin"} onClick={confirm}><UserRoundPlus />确认派发</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEMO_OPERATORS } from "@/lib/eval-operator";
import type { QueuePick } from "@/lib/eval-queue";
import { useEvalStore } from "@/lib/eval-store";

export function AssignQueueDialog({ picks, onClose, onAssigned, returnFocusTo }: {
  picks: QueuePick[];
  onClose: () => void;
  onAssigned?: () => void;
  returnFocusTo?: HTMLElement | null;
}) {
  const [recipientId, setRecipientId] = useState("");
  const { assignRecords } = useEvalStore();

  function confirm() {
    const recipient = DEMO_OPERATORS.find((reviewer) => reviewer.id === recipientId);
    if (!recipient) return;
    const count = assignRecords(picks, recipient.id);
    if (count) {
      toast.success(`已向 ${recipient.displayName} 分发 ${count} 条标注任务`);
      onAssigned?.();
    } else {
      toast.error("所选问答已分配或已完成，请重新选择");
    }
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-lg" onCloseAutoFocus={(event) => {
        if (!returnFocusTo?.isConnected) return;
        event.preventDefault();
        returnFocusTo.focus({ preventScroll: true });
      }}>
        <DialogHeader>
          <DialogTitle>分发标注任务</DialogTitle>
          <DialogDescription>将选中的 {picks.length} 条问答分发给指定标注人员。</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="assignment-recipient">接收标注人员</Label>
          <Select value={recipientId} onValueChange={setRecipientId}>
            <SelectTrigger id="assignment-recipient" className="w-full"><SelectValue placeholder="请选择标注人员" /></SelectTrigger>
            <SelectContent>
              {DEMO_OPERATORS.map((reviewer) => (
                <SelectItem key={reviewer.id} value={reviewer.id}>
                  {reviewer.role === "admin" ? "标注管理员（自己）" : reviewer.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter className="gap-y-2">
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button disabled={!recipientId} onClick={confirm}>确认分发</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

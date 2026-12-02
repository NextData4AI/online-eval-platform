import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useEvalStore } from "@/lib/eval-store";
import type { IssueStatus, IssueTicket } from "@/lib/eval-types";

export const Route = createFileRoute("/issues")({
  head: () => ({
    meta: [
      { title: "问题记录总表 | Maimai 线上问题人工评测运营工作台" },
      { name: "description", content: "跟踪资料缺失、工具能力缺口与算法修复的处理进度及复测闭环。" },
      { property: "og:title", content: "问题记录总表 | Maimai 线上问题人工评测运营工作台" },
      { property: "og:description", content: "跟踪资料缺失、工具能力缺口与算法修复的处理进度及复测闭环。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IssuesPage,
});

const STATUS_BADGE: Record<IssueStatus, "default" | "secondary" | "destructive" | "outline"> = {
  待处理: "destructive",
  处理中: "default",
  待复测: "secondary",
  已闭环: "outline",
};

function IssuesPage() {
  const { issues, updateIssue } = useEvalStore();
  const [statusFilter, setStatusFilter] = useState<"全部" | IssueStatus>("全部");
  const [editing, setEditing] = useState<IssueTicket | null>(null);

  const filtered = issues.filter((i) =>
    statusFilter === "全部" ? true : i.status === statusFilter,
  );

  function handleSaveEdit() {
    if (!editing) return;
    updateIssue(editing.id, editing);
    toast.success(`已更新问题工单 ${editing.id}`);
    setEditing(null);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["全部", "待处理", "处理中", "待复测", "已闭环"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </Button>
          ))}
        </div>
        <span className="font-mono text-xs text-muted-foreground">共 {filtered.length} 条问题记录</span>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">问题记录总表（资料补齐 / 能力增强 / 回归复测）</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">记录编号</TableHead>
                  <TableHead className="w-24">处理进度</TableHead>
                  <TableHead className="w-28">责任角色</TableHead>
                  <TableHead className="w-24">负责人</TableHead>
                  <TableHead>问题与原不通过原因</TableHead>
                  <TableHead className="w-28">计划完成日</TableHead>
                  <TableHead className="w-24">复测结论</TableHead>
                  <TableHead className="w-20 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((issue) => (
                  <TableRow key={issue.id}>
                    <TableCell className="font-mono text-xs">
                      <div>{issue.id}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {issue.country} · {issue.scenario}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[issue.status]}>{issue.status}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {issue.ownerRole}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{issue.owner}</TableCell>
                    <TableCell className="max-w-md">
                      <div className="line-clamp-1 text-xs font-medium text-foreground">
                        {issue.question}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                        {issue.failReason}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{issue.plannedDate}</TableCell>
                    <TableCell className="text-xs">
                      {issue.retestConclusion === "通过" ? (
                        <span className="font-medium text-success">通过</span>
                      ) : (
                        <span className="text-muted-foreground">{issue.retestConclusion ?? "待复测"}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(issue)}>
                        更新
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">更新问题闭环进度 · {editing?.id}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">处理进度</Label>
                  <Select
                    value={editing.status}
                    onValueChange={(v) => setEditing({ ...editing, status: v as IssueStatus })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="待处理">待处理</SelectItem>
                      <SelectItem value="处理中">处理中</SelectItem>
                      <SelectItem value="待复测">待复测</SelectItem>
                      <SelectItem value="已闭环">已闭环</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">负责人</Label>
                  <Input
                    value={editing.owner}
                    onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">处理措施</Label>
                <Textarea
                  value={editing.actionPlan}
                  onChange={(e) => setEditing({ ...editing, actionPlan: e.target.value })}
                  rows={2}
                  className="text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">计划完成日期</Label>
                  <Input
                    type="date"
                    value={editing.plannedDate}
                    onChange={(e) => setEditing({ ...editing, plannedDate: e.target.value })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">复测结论</Label>
                  <Select
                    value={editing.retestConclusion ?? "待复测"}
                    onValueChange={(v) =>
                      setEditing({
                        ...editing,
                        retestConclusion: v as "通过" | "未通过" | "待复测",
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="待复测">待复测</SelectItem>
                      <SelectItem value="通过">通过</SelectItem>
                      <SelectItem value="未通过">未通过</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">复测记录或证据</Label>
                <Textarea
                  value={editing.retestEvidence ?? ""}
                  onChange={(e) => setEditing({ ...editing, retestEvidence: e.target.value })}
                  placeholder="记录复测日期、回归通过率或线上验证结果..."
                  rows={2}
                  className="text-xs"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button size="sm" onClick={handleSaveEdit}>
              保存更新
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
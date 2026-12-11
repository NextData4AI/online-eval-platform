import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { annotationStatus } from "@/lib/eval-sampling";

export type AnnotationStatusFilterValue = "全部" | ReturnType<typeof annotationStatus>;

export function AnnotationStatusFilter({ value, onChange, includeUnqueued = false }: {
  value: AnnotationStatusFilterValue;
  onChange: (value: AnnotationStatusFilterValue) => void;
  includeUnqueued?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-32" aria-label="标注状态筛选">
        <SelectValue>{value === "全部" ? "标注状态" : value}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="全部">全部状态</SelectItem>
        <SelectItem value="已标注">已标注</SelectItem>
        <SelectItem value="待标注">待标注</SelectItem>
        {includeUnqueued && <SelectItem value="未标注">未标注</SelectItem>}
      </SelectContent>
    </Select>
  );
}

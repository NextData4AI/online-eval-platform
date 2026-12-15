import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { useEvalStore } from "@/lib/eval-store";

interface UploadReviewButtonProps {
  count: number;
  importRecords: ReturnType<typeof useEvalStore>["importRecords"];
  onAdded?: () => void;
}

export function UploadReviewButton({ count, importRecords, onAdded }: UploadReviewButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const label = count ? "追加机评数据" : "上传全量机评明细数据";

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImporting(true);
    try {
      const { parseReviewFile } = await import("@/lib/eval-import");
      const parsed = await parseReviewFile(file, count + 1);
      if (!inputRef.current) return;
      const result = importRecords(parsed);
      if (!result) return;
      const { added, skipped } = result;
      if (!added) {
        toast.info(`没有新增数据，已跳过 ${skipped} 条重复记录`);
        return;
      }
      onAdded?.();
      toast.success(`新增 ${added} 条机评记录${skipped ? `，跳过 ${skipped} 条重复记录` : ""}`, {
        description: "可在「评测运营总览」查看明细并分发标注任务。",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "QuotaExceededError") {
        toast.error("浏览器存储空间不足，本次导入未保存，已有数据已保留。");
        return;
      }
      const message = err instanceof Error ? err.message : "表格解析失败，请检查文件格式";
      toast.error(message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        aria-label={label}
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleFileChange}
      />
      <Button
        type="button"
        size="sm"
        disabled={importing}
        onClick={() => inputRef.current?.click()}
      >
        <Upload aria-hidden="true" />
        {importing ? "正在解析..." : label}
      </Button>
    </>
  );
}

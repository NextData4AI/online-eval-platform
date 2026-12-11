import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useEvalStore } from "@/lib/eval-store";

interface UploadReviewButtonProps {
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm";
  label?: string;
}

export function UploadReviewButton({
  variant = "default",
  size = "sm",
  label = "上传全量机评明细数据",
}: UploadReviewButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const { records, importRecords } = useEvalStore();

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImporting(true);
    try {
      const { parseReviewFile } = await import("@/lib/eval-import");
      const parsed = await parseReviewFile(file, records.length + 1);
      importRecords(parsed);
      toast.success(`已导入 ${parsed.length} 条评测记录`);
    } catch (err) {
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
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleFileChange}
      />
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={importing}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="mr-1.5 h-4 w-4" />
        {importing ? "正在解析..." : label}
      </Button>
    </>
  );
}

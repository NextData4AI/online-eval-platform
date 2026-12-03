import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ScoreFieldsProps<K extends string> {
  title: string;
  dimensions: Array<{ key: K; label: string; weight: number; description?: string }>;
  scores: Partial<Record<K, number | "不适用" | "待核验">>;
  scale: 4 | 5;
  total: number | undefined;
  execution?: boolean;
  onChange: (key: K, value: number | "不适用" | "待核验" | undefined) => void;
}

export function ReviewScoreFields<K extends string>({ title, dimensions, scores, scale, total, execution = false, onChange }: ScoreFieldsProps<K>) {
  return (
    <section className="space-y-3 border-t border-border pt-4" aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="font-mono text-xs text-muted-foreground">{total ?? "—"} / 100 · 0—{scale}分</span>
      </div>
      {dimensions.map((dim) => (
        <div key={dim.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`human-${dim.key}`} className="min-w-0 text-xs leading-relaxed">
              {dim.label} <span className="text-muted-foreground">{Math.round(dim.weight * 100)}%</span>
            </Label>
            <Input id={`human-${dim.key}`} aria-label={`人工${dim.label}`} type="number" min={0} max={scale} step={0.5}
              value={typeof scores[dim.key] === "number" ? scores[dim.key] : ""} placeholder="—"
              className="h-8 w-16 shrink-0 text-center font-mono text-xs"
              onChange={(event) => onChange(dim.key, event.target.value === "" ? undefined : Number(event.target.value))} />
          </div>
          <div className="flex gap-1">
            {Array.from({ length: scale + 1 }, (_, value) => (
              <Button key={value} type="button" variant={scores[dim.key] === value ? "default" : "outline"} size="sm"
                aria-label={`人工${dim.label} ${value}分`} aria-pressed={scores[dim.key] === value}
                onClick={() => onChange(dim.key, value)} className="h-7 min-w-0 flex-1 px-0 font-mono text-xs">{value}</Button>
            ))}
          </div>
          {execution && (
            <div className="flex gap-1">
              {(["不适用", "待核验"] as const).map((value) => (
                <Button key={value} type="button" variant={scores[dim.key] === value ? "secondary" : "ghost"} size="sm"
                  aria-label={`人工${dim.label}${value}`} aria-pressed={scores[dim.key] === value}
                  onClick={() => onChange(dim.key, value)} className="h-7 flex-1 text-xs">{value}</Button>
              ))}
            </div>
          )}
          {dim.description && <p className="text-[11px] leading-relaxed text-muted-foreground">{dim.description}</p>}
        </div>
      ))}
    </section>
  );
}
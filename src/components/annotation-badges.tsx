import { DATASET_LABELS, datasetPlacement, recordCalibrationStatus, type RegressionStatus } from "@/lib/eval-dataset";
import { annotationStatus } from "@/lib/eval-sampling";
import type { EvalConclusion, EvalRecord, MachineRelation } from "@/lib/eval-types";

type StatusTone = "neutral" | "success" | "danger" | "warning" | "info" | "violet";

const RELATION_TONE: Record<MachineRelation, StatusTone> = {
  正确放行: "success",
  正确识别: "info",
  漏判: "danger",
  误判: "warning",
};

const REGRESSION_TONE: Record<RegressionStatus, StatusTone> = {
  待补充标准答案: "warning",
  待离线验证: "info",
  验证通过: "success",
  验证未通过: "danger",
};

const ANNOTATION_TONE: Record<ReturnType<typeof annotationStatus>, StatusTone> = {
  未标注: "neutral",
  待标注: "info",
  已标注: "success",
};

const CALIBRATION_TONE: Record<NonNullable<EvalRecord["calibrationStatus"]>, StatusTone> = {
  待校准: "warning",
  校准中: "info",
  已校准: "success",
};

const SIGNAL_TONE: Partial<Record<string, StatusTone>> = {
  点赞: "success",
  点踩: "danger",
  高分: "info",
  低分: "warning",
};

export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: StatusTone | undefined }) {
  return <span className="eval-status" data-eval-tone={tone}>{label}</span>;
}

export function ConclusionBadge({ conclusion }: { conclusion?: EvalConclusion | undefined }) {
  if (!conclusion) return <StatusBadge label="未填写" />;
  return <StatusBadge label={conclusion} tone={conclusion === "通过" ? "success" : "danger"} />;
}

export function AnnotationStatusBadge({ record }: { record: EvalRecord }) {
  const status = annotationStatus(record);
  return <StatusBadge label={status} tone={ANNOTATION_TONE[status]} />;
}

export function SamplingBadge({ label }: { label: string }) {
  return <StatusBadge label={label} tone={SIGNAL_TONE[label]} />;
}

export function RegressionStatusBadge({ status, onClick }: {
  status?: RegressionStatus | undefined;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}) {
  if (!status) return <StatusBadge label="未加入" />;
  const tone = REGRESSION_TONE[status];
  if (!onClick) return <StatusBadge label={status} tone={tone} />;
  return <button type="button" aria-haspopup="dialog" className="eval-status" data-eval-tone={tone} onClick={onClick}>{status}</button>;
}

export function RelationBadge({ relation }: { relation: MachineRelation | undefined }) {
  if (!relation) return <span className="text-muted-foreground">—</span>;
  return <StatusBadge label={relation} tone={RELATION_TONE[relation]} />;
}

export function PlacementChips({ record }: { record: EvalRecord }) {
  const placement = datasetPlacement(record);
  if (!placement) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="数据集去向">
      <StatusBadge label={DATASET_LABELS[placement.pool]} tone={placement.pool === "Goodcase" ? "success" : "danger"} />
      {placement.candidate && <StatusBadge label={DATASET_LABELS.回归} tone="violet" />}
      {placement.calibration && <StatusBadge label={DATASET_LABELS.校准} tone="info" />}
    </div>
  );
}

export function CalibrationStatusBadge({ record }: { record: EvalRecord }) {
  const status = recordCalibrationStatus(record) ?? "待校准";
  return <StatusBadge label={status} tone={CALIBRATION_TONE[status]} />;
}

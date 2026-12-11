import { CALIBRATION_STATUSES, datasetPlacement, inDataset, recordCalibrationStatus, REGRESSION_STATUSES, regressionWorkflow, type DatasetView, type RegressionStatus } from "./eval-dataset";
import { reviewerName } from "./eval-operator";
import { filterOverview } from "./eval-overview";
import type { EvalRecord, MachineRelation } from "./eval-types";

type CalibrationStatus = NonNullable<EvalRecord["calibrationStatus"]>;
type StatusFilter<T extends string> = T | "全部" | "未加入";

export interface DatasetResultOptions {
  regression?: StatusFilter<RegressionStatus>;
  calibration?: StatusFilter<CalibrationStatus>;
  sort?: { column: DatasetColumn; direction: "ascending" | "descending" } | undefined;
}

interface DatasetRow {
  record: EvalRecord;
  question: string;
  relation: MachineRelation | undefined;
  reviewer: string;
  regression: RegressionStatus | undefined;
  calibration: CalibrationStatus | undefined;
  latest: number;
}

const sortValues = {
  date: ({ record }: DatasetRow) => record.date || undefined,
  scenario: ({ record }: DatasetRow) => record.scenario,
  question: ({ question }: DatasetRow) => question || undefined,
  machineConclusion: ({ record }: DatasetRow) => record.machineConclusion,
  machineScore: ({ record }: DatasetRow) => record.machineTotal,
  humanConclusion: ({ record }: DatasetRow) => record.humanConclusion,
  humanScore: ({ record }: DatasetRow) => record.humanTotal,
  relation: ({ relation }: DatasetRow) => relation,
  reviewer: ({ reviewer }: DatasetRow) => reviewer === "—" ? undefined : reviewer,
  regression: ({ regression }: DatasetRow) => regression && REGRESSION_STATUSES.indexOf(regression),
  calibration: ({ calibration }: DatasetRow) => calibration && CALIBRATION_STATUSES.indexOf(calibration),
};

export type DatasetColumn = keyof typeof sortValues;

const collator = new Intl.Collator("zh-CN", { numeric: true });

function compareValues(a: string | number | undefined, b: string | number | undefined, direction: 1 | -1) {
  if (a === b) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  const difference = typeof a === "number" && typeof b === "number"
    ? a - b : collator.compare(String(a), String(b));
  return difference * direction;
}

export function datasetResultRows(records: EvalRecord[], view: DatasetView, query: string, scenario: string, relation: MachineRelation | undefined, options: DatasetResultOptions) {
  const rows = filterOverview(records, query, scenario, "全部")
    .filter((record) => inDataset(record, view))
    .map((record): DatasetRow => {
      const placement = datasetPlacement(record);
      const updated = Date.parse(record.resultUpdatedAt ?? "");
      return {
        record,
        question: record.translatedQuestion || record.question,
        relation: placement?.relation,
        reviewer: reviewerName(record),
        regression: regressionWorkflow(record)?.status,
        calibration: placement?.calibration ? recordCalibrationStatus(record) ?? "待校准" : undefined,
        latest: Number.isFinite(updated) ? updated : Date.parse(record.date) || 0,
      };
    })
    .filter((row) => {
      const { regression = "全部", calibration = "全部" } = options;
      return (!relation || row.relation === relation)
        && (view === "校准" || regression === "全部" || regression === (row.regression ?? "未加入"))
        && (view === "回归" || calibration === "全部" || calibration === (row.calibration ?? "未加入"));
    });

  const sort = options.sort;
  if (sort) {
    const value = sortValues[sort.column];
    const direction = sort.direction === "ascending" ? 1 : -1;
    return rows.sort((a, b) => compareValues(value(a), value(b), direction) || b.latest - a.latest);
  }
  return rows.sort((a, b) => b.latest - a.latest);
}

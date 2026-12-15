// The machine-only detail template leaves the accuracy and failure headers unprefixed.
// In mixed review sheets those same headers belong to the human reviewer.
export function machineColumnMatcher(headers: string[]) {
  const machineOnly =
    headers.some((header) => header.includes("机器评分")) &&
    !headers.some((header) => header.includes("人工评分"));
  return (header: string) =>
    /AI|机评|机器/i.test(header) ||
    (machineOnly && /^(回答-准确度|不通过原因|不通过理由)/.test(header));
}

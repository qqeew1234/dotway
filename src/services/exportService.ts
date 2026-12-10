export interface AllocationReportRow {
  name: string;
  weightPct: number;
  amountUsd: number;
}

export interface BondReportRow {
  label: string;
  sellPct: number;
  value2YUsd: number;
  netPct: number;
}

export interface CopyReportInput {
  title: string;
  buyPlanHeading: string;
  bondPlanHeading: string;
  scenarioLine: string;
  allocationRows: AllocationReportRow[];
  bondRows: BondReportRow[];
  formatUsd: (value: number) => string;
}

export function buildCopyReport(input: CopyReportInput): string {
  const lines: string[] = [input.title, input.scenarioLine, '', input.buyPlanHeading];
  for (const row of input.allocationRows) {
    lines.push(`${row.name}: ${row.weightPct}% · ${input.formatUsd(row.amountUsd)}`);
  }
  lines.push('', input.bondPlanHeading);
  for (const row of input.bondRows) {
    lines.push(`${row.label} (${row.sellPct}%): ${input.formatUsd(row.value2YUsd)} (${row.netPct.toFixed(1)}%)`);
  }
  return lines.join('\n');
}

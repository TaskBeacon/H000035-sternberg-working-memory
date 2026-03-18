interface SternbergRow {
  block_id?: unknown;
  is_correct?: unknown;
  probe_timed_out?: unknown;
  score_after?: unknown;
  trial_index?: unknown;
}

function toBool(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  return ["1", "true", "yes", "y"].includes(String(value ?? "").trim().toLowerCase());
}

function toNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function summarizeRows(rows: SternbergRow[]): {
  answered: number;
  correct: number;
  accuracy: number;
  accuracy_pct: string;
  score_after: number;
  total_trials: number;
} {
  let answered = 0;
  let correct = 0;
  let scoreAfter = 0;
  let latestTrialIndex = Number.NEGATIVE_INFINITY;

  for (const row of rows) {
    const timedOut = toBool(row.probe_timed_out);
    if (!timedOut) {
      answered += 1;
      if (toBool(row.is_correct)) {
        correct += 1;
      }
    }

    const score = toNumber(row.score_after);
    const trialIndex = toNumber(row.trial_index);
    if (score != null) {
      const order = trialIndex ?? Number.POSITIVE_INFINITY;
      if (order >= latestTrialIndex) {
        latestTrialIndex = order;
        scoreAfter = Math.trunc(score);
      }
    }
  }

  const accuracy = answered > 0 ? correct / answered : 0;
  return {
    answered,
    correct,
    accuracy,
    accuracy_pct: `${(accuracy * 100).toFixed(1)}%`,
    score_after: scoreAfter,
    total_trials: rows.length
  };
}

export function summarizeBlock(
  reducedRows: Record<string, unknown>[],
  blockId: string
): {
  answered: number;
  correct: number;
  accuracy: number;
  accuracy_pct: string;
  score_after: number;
  total_trials: number;
} {
  const rows = reducedRows.filter((row) => String(row.block_id ?? "") === blockId) as SternbergRow[];
  return summarizeRows(rows);
}

export function summarizeOverall(
  reducedRows: Record<string, unknown>[]
): {
  answered: number;
  correct: number;
  accuracy: number;
  accuracy_pct: string;
  score_after: number;
  total_trials: number;
} {
  return summarizeRows(reducedRows as SternbergRow[]);
}


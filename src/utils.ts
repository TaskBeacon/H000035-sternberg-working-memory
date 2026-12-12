import { PythonRandom } from "psyflow-web";

interface SternbergRow {
  block_id?: unknown;
  is_correct?: unknown;
  probe_timed_out?: unknown;
  score_after?: unknown;
  trial_index?: unknown;
}

export interface TrialSpec {
  set_size: number;
  memory_items: string[];
  probe_item: string;
  probe_type: "old" | "new";
}

export function schedule(labels: string[], seed: number, letters: unknown, oldProbability: number): TrialSpec[] {
  if (!Array.isArray(letters) || !letters.length || !(oldProbability >= 0 && oldProbability <= 1)) {
    throw new Error("Invalid letter pool or probe probability");
  }
  const pool = letters.map(item => String(item).trim().toUpperCase());
  if (new Set(pool).size !== pool.length || pool.some(item => !/^[A-Z]$/.test(item))) {
    throw new Error("Provide distinct single letters A-Z");
  }
  const rng = new PythonRandom(seed);
  return labels.map(label => {
    const size = Number(label.slice(3));
    if (!/^set[357]$/.test(label) || size >= pool.length) throw new Error("Invalid set size");
    const memory = rng.shuffle([...pool]).slice(0, size);
    const old = rng.random() < oldProbability;
    const options = old ? memory : pool.filter(item => !memory.includes(item));
    return {
      set_size: size, memory_items: memory, probe_type: old ? "old" : "new",
      probe_item: options[rng.randBelow(options.length)]
    };
  });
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
  accuracy: number | null;
  accuracy_pct: string;
  score_after: number;
  total_trials: number;
} {
  let answered = 0;
  let correct = 0;
  let scoreAfter = 0;


  for (const row of rows) {
    const timedOut = toBool(row.probe_timed_out);
    if (!timedOut) {
      answered += 1;
      if (toBool(row.is_correct)) {
        correct += 1;
      }
    }

    const score = toNumber(row.score_after);

    if (score != null) {
      scoreAfter = Math.trunc(score);
    }
  }

  const accuracy = answered > 0 ? correct / answered : null;
  return {
    answered,
    correct,
    accuracy,
    accuracy_pct: accuracy == null ? "—" : `${(accuracy * 100).toFixed(1)}%`,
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
  accuracy: number | null;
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
  accuracy: number | null;
  accuracy_pct: string;
  score_after: number;
  total_trials: number;
} {
  return summarizeRows(reducedRows as SternbergRow[]);
}

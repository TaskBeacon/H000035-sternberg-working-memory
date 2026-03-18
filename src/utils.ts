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

export function make_seeded_random(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function toInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function normalizeLetters(values: unknown, fallback: string[]): string[] {
  if (!Array.isArray(values)) {
    return [...fallback];
  }
  const letters = values
    .map((value) => String(value ?? "").trim().toUpperCase())
    .filter((value) => value.length > 0);
  return letters.length > 0 ? letters : [...fallback];
}

function sampleWithoutReplacement(pool: string[], k: number, random: () => number): string[] {
  const copied = [...pool];
  for (let i = copied.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copied[i], copied[j]] = [copied[j], copied[i]];
  }
  return copied.slice(0, k);
}

function chooseOne<T>(values: T[], random: () => number): T {
  const index = Math.floor(random() * values.length);
  return values[index];
}

export function parse_set_size(condition_label: unknown, default_size = 3): number {
  const text = String(condition_label ?? "").trim().toLowerCase();
  const match = text.match(/(\d+)/);
  if (!match) {
    return Math.max(1, Math.trunc(default_size));
  }
  return Math.max(1, Math.trunc(Number(match[1])));
}

export function sample_trial_spec(args: {
  random: () => number;
  set_size: number;
  letter_pool: unknown;
  probe_old_prob: unknown;
}): TrialSpec {
  const pool = normalizeLetters(args.letter_pool, ["B", "D", "F", "G", "H", "K", "L", "M"]);
  const setSize = Math.max(1, toInt(args.set_size, 3));
  if (setSize > pool.length) {
    throw new Error("set_size cannot exceed letter_pool length");
  }

  const oldProb = Math.max(0, Math.min(1, Number(args.probe_old_prob ?? 0.5)));
  const memoryItems = sampleWithoutReplacement(pool, setSize, args.random);
  const probeOld = args.random() < oldProb;

  if (probeOld) {
    return {
      set_size: setSize,
      memory_items: [...memoryItems],
      probe_item: chooseOne(memoryItems, args.random),
      probe_type: "old"
    };
  }

  const nonMembers = pool.filter((item) => !memoryItems.includes(item));
  if (nonMembers.length === 0) {
    throw new Error("letter_pool must include at least one non-member item for new probes");
  }
  return {
    set_size: setSize,
    memory_items: [...memoryItems],
    probe_item: chooseOne(nonMembers, args.random),
    probe_type: "new"
  };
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

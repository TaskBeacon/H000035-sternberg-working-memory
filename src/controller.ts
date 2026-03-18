export interface TrialSpec {
  set_size: number;
  memory_items: string[];
  probe_item: string;
  probe_type: "old" | "new";
}

function makeSeededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
    const temp = copied[i];
    copied[i] = copied[j];
    copied[j] = temp;
  }
  return copied.slice(0, k);
}

function chooseOne<T>(values: T[], random: () => number): T {
  const index = Math.floor(random() * values.length);
  return values[index];
}

function toInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parse_set_size(condition_label: unknown, default_size = 3): number {
  const text = String(condition_label ?? "").trim().toLowerCase();
  const match = text.match(/(\d+)/);
  if (!match) {
    return Math.max(1, Math.trunc(default_size));
  }
  return Math.max(1, Math.trunc(Number(match[1])));
}

export class SternbergController {
  readonly letter_pool: string[];
  readonly probe_old_prob: number;
  readonly random_seed: number;
  readonly score_correct: number;
  readonly score_incorrect: number;
  readonly score_timeout: number;
  private readonly random: () => number;
  private trial_id_counter: number;
  total_score: number;
  total_trials: number;
  total_answered: number;
  total_correct: number;

  constructor(args: {
    letter_pool: unknown;
    probe_old_prob: unknown;
    random_seed: unknown;
    score_correct?: unknown;
    score_incorrect?: unknown;
    score_timeout?: unknown;
  }) {
    this.letter_pool = normalizeLetters(args.letter_pool, [
      "B",
      "D",
      "F",
      "G",
      "H",
      "K",
      "L",
      "M"
    ]);
    this.probe_old_prob = Math.max(0, Math.min(1, toNumber(args.probe_old_prob, 0.5)));
    this.random_seed = toInt(args.random_seed, 2026);
    this.score_correct = toInt(args.score_correct, 1);
    this.score_incorrect = toInt(args.score_incorrect, 0);
    this.score_timeout = toInt(args.score_timeout, 0);
    this.random = makeSeededRandom(this.random_seed);

    this.trial_id_counter = 0;
    this.total_score = 0;
    this.total_trials = 0;
    this.total_answered = 0;
    this.total_correct = 0;
  }

  static from_dict(config: Record<string, unknown>, settings?: Record<string, unknown>): SternbergController {
    const cfg = config ?? {};
    const task = settings ?? {};
    return new SternbergController({
      letter_pool: task.letter_pool ?? ["B", "D", "F", "G", "H", "K", "L", "M"],
      probe_old_prob: task.probe_old_prob ?? 0.5,
      random_seed: cfg.random_seed ?? task.overall_seed ?? 2026,
      score_correct: task.feedback_score_correct ?? 1,
      score_incorrect: task.feedback_score_incorrect ?? 0,
      score_timeout: task.feedback_score_timeout ?? 0
    });
  }

  next_trial_id(): number {
    this.trial_id_counter += 1;
    return this.trial_id_counter;
  }

  build_trial(set_size: number): TrialSpec {
    const size = Math.max(1, Math.trunc(set_size));
    if (size > this.letter_pool.length) {
      throw new Error("set_size cannot exceed letter_pool length");
    }

    const memoryItems = sampleWithoutReplacement(this.letter_pool, size, this.random);
    const probeOld = this.random() < this.probe_old_prob;

    if (probeOld) {
      return {
        set_size: size,
        memory_items: [...memoryItems],
        probe_item: chooseOne(memoryItems, this.random),
        probe_type: "old"
      };
    }

    const nonMembers = this.letter_pool.filter((item) => !memoryItems.includes(item));
    return {
      set_size: size,
      memory_items: [...memoryItems],
      probe_item: chooseOne(nonMembers, this.random),
      probe_type: "new"
    };
  }

  apply_score(args: { is_correct: boolean | null; timed_out: boolean }): {
    score_before: number;
    score_delta: number;
    score_after: number;
  } {
    const score_before = this.total_score;
    let score_delta = this.score_incorrect;
    if (args.timed_out) {
      score_delta = this.score_timeout;
    } else if (args.is_correct === true) {
      score_delta = this.score_correct;
    }
    this.total_score = score_before + score_delta;
    return {
      score_before,
      score_delta,
      score_after: this.total_score
    };
  }

  record_trial(args: { is_correct: boolean | null; timed_out: boolean }): void {
    this.total_trials += 1;
    if (args.timed_out) {
      return;
    }
    this.total_answered += 1;
    if (args.is_correct === true) {
      this.total_correct += 1;
    }
  }

  accuracy(): number {
    if (this.total_answered <= 0) {
      return 0;
    }
    return this.total_correct / this.total_answered;
  }
}


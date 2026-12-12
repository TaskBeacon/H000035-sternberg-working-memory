import {
  set_trial_context,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import type { TrialSpec } from "./utils";

interface TrialOutcome {
  response_key: string;
  probe_timed_out: boolean;
  probe_rt_s: number | null;
  is_correct: boolean | null;
  score_before: number;
  score_after: number;
  score_delta: number;
  feedback_id: string;
}

function normalizeKey(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function resolveMemorySetTrigger(triggerMap: Record<string, unknown>, setSize: number): number | undefined {
  const exact = Number(triggerMap[`memory_set_${setSize}_onset`]);
  if (Number.isFinite(exact)) {
    return exact;
  }
  const generic = Number(triggerMap.memory_set_onset);
  if (Number.isFinite(generic)) {
    return generic;
  }
  return undefined;
}

function getOutcome(snapshot: TrialSnapshot): TrialOutcome | null {
  const value = snapshot.units.trial_outcome?.outcome_payload;
  if (!value || typeof value !== "object") {
    return null;
  }
  return value as TrialOutcome;
}

export function run_trial(
  trial: TrialBuilder,
  condition: string,
  context: {
    settings: TaskSettings;
    stimBank: StimBank;
    trialSpec: TrialSpec;
    task_state: { total_score: number };
    block_id: string;
    block_idx: number;
  }
): TrialBuilder {
  const { settings, stimBank, trialSpec, task_state, block_id, block_idx } = context;
  const conditionLabel = String(condition ?? "").trim().toLowerCase();
  const oldKey = normalizeKey(settings.old_key ?? "f");
  const newKey = normalizeKey(settings.new_key ?? "j");
  const responseKeys = [oldKey, newKey];
  const correctKey = trialSpec.probe_type === "old" ? oldKey : newKey;
  const expectedClass = trialSpec.probe_type === "old" ? "old" : "new";
  const memorySetDisplay = trialSpec.memory_items.join("  ");
  const triggerMap = (settings.triggers ?? {}) as Record<string, unknown>;

  const memorySetDuration = Math.max(0, Number(settings.memory_set_duration ?? 1.5));
  const retentionDuration = Math.max(0, Number(settings.retention_duration ?? 2.5));
  const probeDuration = Math.max(0.1, Number(settings.probe_duration ?? 3.0));
  const feedbackDuration = Math.max(0, Number(settings.feedback_duration ?? 0.8));
  const itiDuration = Math.max(0, Number(settings.iti_duration ?? 1.0));

  const memorySet = trial.unit("memory_set").addStim(
    stimBank.get_and_format("memory_set_text", { memory_set_display: memorySetDisplay })
  );
  set_trial_context(memorySet, {
    trial_id: trial.trial_id,
    phase: "memory_set",
    deadline_s: memorySetDuration,
    valid_keys: [],
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "memory_set",
      set_size: trialSpec.set_size,
      memory_items: trialSpec.memory_items,
      block_idx
    },
    stim_id: "memory_set_text"
  });
  memorySet
    .show({ duration: memorySetDuration, onset_trigger: resolveMemorySetTrigger(triggerMap, trialSpec.set_size) })
    .set_state({
      memory_set_trigger: () => resolveMemorySetTrigger(triggerMap, trialSpec.set_size)
    })
    .to_dict();

  const retention = trial.unit("retention").addStim(stimBank.get("fixation"));
  set_trial_context(retention, {
    trial_id: trial.trial_id,
    phase: "retention",
    deadline_s: retentionDuration,
    valid_keys: [],
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "retention",
      set_size: trialSpec.set_size,
      probe_type: trialSpec.probe_type,
      block_idx
    },
    stim_id: "fixation"
  });
  retention.show({ duration: retentionDuration, onset_trigger: Number(triggerMap.retention_onset) }).to_dict();

  const probeResponse = trial
    .unit("probe_response")
    .addStim(stimBank.get_and_format("probe_text", { probe_item: trialSpec.probe_item }))
    .addStim(
      stimBank.get_and_format("probe_hint", {
        old_key: oldKey.toUpperCase(),
        new_key: newKey.toUpperCase()
      })
    );
  set_trial_context(probeResponse, {
    trial_id: trial.trial_id,
    phase: "probe_response",
    deadline_s: probeDuration,
    valid_keys: responseKeys,
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "probe_response",
      set_size: trialSpec.set_size,
      probe_type: trialSpec.probe_type,
      probe_item: trialSpec.probe_item,
      expected_response_key: correctKey,
      expected_probe_class: expectedClass,
      old_key: oldKey,
      new_key: newKey,
      block_idx
    },
    stim_id: "probe_text+probe_hint"
  });
  probeResponse
    .captureResponse({
      keys: responseKeys,
      duration: probeDuration,
      onset_trigger: Number(triggerMap.probe_onset),
      correct_keys: [correctKey],
      response_trigger: {
        [oldKey]: Number(triggerMap.probe_old_response ?? 41),
        [newKey]: Number(triggerMap.probe_new_response ?? 42)
      },
      timeout_trigger: Number(triggerMap.probe_timeout ?? 43)
    })
    .set_state({
      response_key: (snapshot: TrialSnapshot) => normalizeKey(snapshot.units.probe_response?.response),
      probe_rt_s: (snapshot: TrialSnapshot) => {
        const rt = snapshot.units.probe_response?.rt;
        return typeof rt === "number" && Number.isFinite(rt) ? rt : null;
      }
    })
    .to_dict();

  const trialOutcome = trial.unit("trial_outcome");
  set_trial_context(trialOutcome, {
    trial_id: trial.trial_id,
    phase: "trial_outcome",
    deadline_s: 0,
    valid_keys: [],
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "trial_outcome",
      set_size: trialSpec.set_size,
      probe_type: trialSpec.probe_type,
      block_idx
    },
    stim_id: "trial_outcome"
  });
  trialOutcome
    .show({ duration: 0 })
    .set_state({
      outcome_payload: (snapshot: TrialSnapshot) => {
        const responseKey = normalizeKey(snapshot.units.probe_response?.response_key);
        const timedOut = responseKey !== oldKey && responseKey !== newKey;
        const isCorrect = timedOut ? null : responseKey === correctKey;
        const scoreBefore = Math.trunc(Number(task_state.total_score ?? 0));
        let scoreDelta = Number(settings.feedback_score_incorrect ?? 0);
        if (timedOut) {
          scoreDelta = Number(settings.feedback_score_timeout ?? 0);
        } else if (isCorrect === true) {
          scoreDelta = Number(settings.feedback_score_correct ?? 1);
        }
        const scoreAfter = scoreBefore + Math.trunc(scoreDelta);


        let feedbackId = "feedback_incorrect";
        if (timedOut) {
          feedbackId = "feedback_timeout";
        } else if (isCorrect === true) {
          feedbackId = "feedback_correct";
        }

        return {
          response_key: timedOut ? "" : responseKey,
          probe_timed_out: timedOut,
          probe_rt_s: timedOut ? null : snapshot.units.probe_response?.probe_rt_s as number | null,
          is_correct: isCorrect,
          score_before: scoreBefore,
          score_after: scoreAfter,
          score_delta: Math.trunc(scoreDelta),
          feedback_id: feedbackId
        } satisfies TrialOutcome;
      }
    });

  const feedback = trial.unit("feedback").addStim((snapshot: TrialSnapshot) => {
    const outcome = getOutcome(snapshot);
    const feedbackId = outcome?.feedback_id ?? "feedback_incorrect";
    return stimBank.get_and_format(feedbackId, {
      score_delta: outcome?.score_delta ?? 0,
      score_after: outcome?.score_after ?? task_state.total_score,
      correct_key: correctKey.toUpperCase()
    });
  });
  set_trial_context(feedback, {
    trial_id: trial.trial_id,
    phase: "feedback",
    deadline_s: feedbackDuration,
    valid_keys: [],
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "feedback",
      set_size: trialSpec.set_size,
      probe_type: trialSpec.probe_type,
      block_idx
    },
    stim_id: "feedback"
  });
  feedback.show({
    duration: feedbackDuration,
    onset_trigger: (snapshot: TrialSnapshot) => Number(triggerMap[getOutcome(snapshot)!.feedback_id + "_onset"])
  }).to_dict();

  const iti = trial.unit("iti").addStim(stimBank.get("fixation"));
  set_trial_context(iti, {
    trial_id: trial.trial_id,
    phase: "inter_trial_interval",
    deadline_s: itiDuration,
    valid_keys: [],
    block_id,
    condition_id: conditionLabel,
    task_factors: {
      stage: "inter_trial_interval",
      block_idx
    },
    stim_id: "fixation"
  });
  iti.show({ duration: itiDuration, onset_trigger: Number(triggerMap.iti_onset) }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const outcome = getOutcome(snapshot);
    if (!outcome) {
      return;
    }
    task_state.total_score = outcome.score_after;
    helpers.setTrialState("condition", conditionLabel);
    helpers.setTrialState("block_idx", block_idx);
    helpers.setTrialState("set_size", trialSpec.set_size);
    helpers.setTrialState("memory_items", trialSpec.memory_items.join("|"));
    helpers.setTrialState("probe_item", trialSpec.probe_item);
    helpers.setTrialState("probe_type", trialSpec.probe_type);
    helpers.setTrialState("old_key", oldKey);
    helpers.setTrialState("new_key", newKey);
    helpers.setTrialState("correct_key", correctKey);
    helpers.setTrialState("expected_probe_class", expectedClass);
    helpers.setTrialState("response_key", outcome.response_key);
    helpers.setTrialState("probe_timed_out", outcome.probe_timed_out);
    helpers.setTrialState("probe_rt", outcome.probe_rt_s);
    helpers.setTrialState("probe_rt_s", outcome.probe_rt_s);
    helpers.setTrialState("is_correct", outcome.is_correct);
    helpers.setTrialState("score_before", outcome.score_before);
    helpers.setTrialState("score_after", outcome.score_after);
    helpers.setTrialState("score_delta", outcome.score_delta);
  });

  return trial;
}

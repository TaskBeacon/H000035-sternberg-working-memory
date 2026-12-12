import {
  BlockUnit,
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  type CompiledTrial,
  type Resolvable,
  type RuntimeView,
  type StimRef,
  type StimSpec,
  type TrialSnapshot
} from "psyflow-web";

import configText from "./config/config.yaml?raw";
import { run_trial } from "./src/run_trial";
import { schedule, summarizeBlock, summarizeOverall } from "./src/utils";

function buildWaitTrial(
  meta: { trial_id: string; condition: string; trial_index: number },
  blockId: string | null,
  unitLabel: string,
  stimInputs: Array<Resolvable<StimRef | StimSpec | null>>
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: meta.trial_id,
    block_id: blockId,
    trial_index: meta.trial_index,
    condition: meta.condition
  });
  trial.excludeFromReduced().unit(unitLabel).addStim(...stimInputs).waitAndContinue();
  return trial.build();
}

export async function run(root: HTMLElement): Promise<void> {
  const parsed = parsePsyflowConfig(configText, import.meta.url);
  const settings = TaskSettings.from_dict(parsed.task_config);
  const subInfo = new SubInfo(parsed.subform_config);
  const stimBank = new StimBank(parsed.stim_config);

  settings.triggers = parsed.trigger_config;

  if (settings.voice_enabled) {
    stimBank.convert_to_voice("instruction_text", {
      voice: String(settings.voice_name ?? "en-US-AriaNeural"),
      rate: 1
    });
  }

  await mountTaskApp({
    root,
    task_id: "H000035-sternberg-working-memory",
    task_name: "Sternberg Working Memory Task",
    task_description:
      "HTML preview aligned to local psyflow Sternberg working-memory procedure and parameters.",
    settings,
    subInfo,
    stimBank,
    buildTrials: (): CompiledTrial[] => {
      reset_trial_counter();
      const compiledTrials: CompiledTrial[] = [];
      const totalBlocks = Math.max(1, Number(settings.total_blocks ?? 1));
      const conditionWeights = settings.resolve_condition_weights();
      const task_state = { total_score: 0 };

      const instructionInputs: Array<Resolvable<StimRef | StimSpec | null>> = [
        () =>
          stimBank.get_and_format("instruction_text", {
            old_key: String(settings.old_key ?? "F").toUpperCase(),
            new_key: String(settings.new_key ?? "J").toUpperCase()
          })
      ];
      if (settings.voice_enabled) {
        instructionInputs.push(stimBank.get("instruction_text_voice"));
      }
      compiledTrials.push(
        buildWaitTrial(
          { trial_id: "instruction", condition: "instruction", trial_index: -1 },
          null,
          "instruction_text",
          instructionInputs
        )
      );

      for (let blockIndex = 0; blockIndex < totalBlocks; blockIndex += 1) {
        const blockId = `block_${blockIndex}`;
        const blockSeeds = Array.isArray(settings.block_seed) ? settings.block_seed : [];
        const blockSeed = Number(blockSeeds[blockIndex] ?? settings.overall_seed ?? 2025);

        const block = new BlockUnit({
          block_id: blockId,
          block_idx: blockIndex,
          settings
        }).generate_conditions({
          weights: conditionWeights
        });

        if (settings.old_key === settings.new_key || !Array.isArray(settings.set_sizes) ||
            settings.set_sizes.map(n => "set" + n).join() !== settings.conditions.join()) {
          throw new Error("Check load labels and distinct response keys");
        }
        const specs = schedule(block.conditions, blockSeed, settings.letter_pool, Number(settings.probe_old_prob));
        block.conditions.forEach((condition, trialIndex) => {
          const trial = new TrialBuilder({
            trial_id: next_trial_id(),
            block_id: blockId,
            trial_index: trialIndex,
            condition: String(condition)
          });
          trial.setTrialState("subject_id", settings.subject_id);
          trial.setTrialState("run_mode", settings.preview_mode === "demo" ? "demo" : "human");
          trial.setTrialState("schedule_seed", blockSeed);
          run_trial(trial, String(condition), {
            settings,
            stimBank,
            trialSpec: specs[trialIndex],
            task_state,
            block_id: blockId,
            block_idx: blockIndex
          });
          compiledTrials.push(trial.build());
        });

        if (blockIndex < totalBlocks - 1) {
          compiledTrials.push(
            buildWaitTrial(
              {
                trial_id: `block_break_${blockIndex}`,
                condition: "block_break",
                trial_index: block.conditions.length + blockIndex
              },
              blockId,
              "block_break",
              [
                (_snapshot: TrialSnapshot, runtime: RuntimeView) => {
                  const summary = summarizeBlock(runtime.getReducedRows(), blockId);
                  return stimBank.get_and_format("block_break", {
                    block_num: blockIndex + 1,
                    total_blocks: totalBlocks,
                    block_acc_pct: summary.accuracy_pct,
                    score_after: summary.score_after
                  });
                }
              ]
            )
          );
        }
      }

      compiledTrials.push(
        buildWaitTrial(
          {
            trial_id: "goodbye",
            condition: "goodbye",
            trial_index: Number(settings.total_trials ?? 0)
          },
          null,
          "goodbye",
          [
            (_snapshot: TrialSnapshot, runtime: RuntimeView) => {
              const summary = summarizeOverall(runtime.getReducedRows());
              return stimBank.get_and_format("good_bye", {
                final_acc_pct: summary.accuracy_pct,
                total_score: summary.score_after,
                total_trials: summary.total_trials
              });
            }
          ]
        )
      );

      return compiledTrials;
    }
  });
}

export async function main(root: HTMLElement): Promise<void> {
  await run(root);
}

export default main;

import { setTimeout as delay } from 'node:timers/promises';
import { processControlRunsOnce } from '../../../packages/adapters/src/control-worker';
import { processWorkTasksOnce } from '../../../packages/adapters/src/task-agent';
import { processAgentTurnsOnce } from '../../../packages/adapters/src/agent-turn';
import { processSimulatorOnce } from '../../../packages/adapters/src/simulator-worker';
import { randomUUID } from 'node:crypto';
import { readConfig, validateConfig, type AppConfig } from '../../../packages/adapters/src/config';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';

const instanceId = `worker-${randomUUID()}`;
/** How often the conversation and task lanes look for new work when idle. */
const LANE_IDLE_MS = 1_000;
const SIMULATOR_TICK_MS = 3_000;

async function openRepository(config: AppConfig): Promise<JsonRepository> {
  const errors = validateConfig(config);
  if (errors.length) throw new Error(`invalid_configuration:${errors.join(',')}`);
  const repository = new JsonRepository(config.dataFile, config.mode);
  await repository.ensure();
  await repository.migrate();
  return repository;
}

/** Heartbeat, job recovery and control runs: the slow housekeeping lane. */
async function housekeeping(repository: JsonRepository, config: AppConfig) {
  const leaseSeconds = Math.max(config.workerHeartbeatSeconds * 3, 30);
  await repository.heartbeat(instanceId);
  const recoveredJobs = await repository.recoverInterruptedJobs();
  const job = await repository.claimNextJob(instanceId, leaseSeconds);
  if (job) await repository.finishJob(job.id, job.type === 'maintenance' ? 'succeeded' : 'failed', job.type === 'maintenance' ? null : 'worker_handler_unimplemented', instanceId, job.leaseToken || undefined);
  const controlCheckpoints = await processControlRunsOnce(repository);
  return { recoveredJobs, processedJobId: job?.id || null, controlCheckpoints };
}

/** One pass of every lane, in order; used by `--once` and tests. */
export async function runWorkerOnce(): Promise<{ instanceId: string; heartbeatAt: string }> {
  const config = readConfig();
  const repository = await openRepository(config);
  const house = await housekeeping(repository, config);
  await processAgentTurnsOnce(repository, config);
  await processWorkTasksOnce(repository, config);
  await processSimulatorOnce(repository, config);
  const heartbeatAt = nowIso();
  console.log(JSON.stringify({ service: 'adda-worker', event: 'heartbeat', instance_id: instanceId, heartbeat_at: heartbeatAt, mode: config.mode, recovered_jobs: house.recoveredJobs, processed_job_id: house.processedJobId, control_checkpoints: house.controlCheckpoints }));
  return { instanceId, heartbeatAt };
}

/** Runs `step` until aborted; sleeps only when it found nothing to do, so queued work starts within a second. */
async function lane(name: string, signal: AbortSignal, idleMs: number, step: () => Promise<number>) {
  while (!signal.aborted) {
    let worked = 0;
    try { worked = await step(); }
    catch (error) { console.error(JSON.stringify({ service: 'adda-worker', lane: name, error: error instanceof Error ? error.message : 'lane_failed' })); }
    if (!worked) { try { await delay(idleMs, undefined, { signal }); } catch { return; } }
  }
}

async function main(): Promise<void> {
  if (process.argv.includes('--once')) { await runWorkerOnce(); return; }
  const config = readConfig();
  const repository = await openRepository(config);
  const abort = new AbortController();
  process.once('SIGINT', () => abort.abort());
  process.once('SIGTERM', () => abort.abort());
  // Each lane is independent: a long Agent call never delays the heartbeat, the simulator or another lane.
  await Promise.all([
    lane('housekeeping', abort.signal, config.workerHeartbeatSeconds * 1000, async () => { const house = await housekeeping(repository, config); console.log(JSON.stringify({ service: 'adda-worker', event: 'heartbeat', instance_id: instanceId, heartbeat_at: nowIso(), mode: config.mode, recovered_jobs: house.recoveredJobs, control_checkpoints: house.controlCheckpoints })); return 0; }),
    lane('agent_turns', abort.signal, LANE_IDLE_MS, () => processAgentTurnsOnce(repository, config)),
    lane('work_tasks', abort.signal, LANE_IDLE_MS, () => processWorkTasksOnce(repository, config)),
    lane('simulator', abort.signal, SIMULATOR_TICK_MS, async () => { await processSimulatorOnce(repository, config); return 0; })
  ]);
}

if (require.main === module) main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });

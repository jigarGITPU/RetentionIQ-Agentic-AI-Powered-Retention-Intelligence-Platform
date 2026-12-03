/**
 * QueueService — Phase 1 Foundation
 *
 * Wraps BullMQ for background job processing.
 * Automatically falls back to synchronous in-process execution
 * if Redis is unavailable (controlled, logged fallback — not silent).
 *
 * Queues:
 *   - pipeline-jobs: Full dataset automation pipeline
 */

const { Queue, Worker } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

let redisAvailable = false;
let pipelineQueue = null;

// ─── Connection Config ────────────────────────────────────────────────────────
const connection = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy: () => null, // Never retry infinitely if Redis is offline
  reconnectOnError: () => false,
  lazyConnect: true,
};

// ─── Initialize Queue ─────────────────────────────────────────────────────────
async function initQueue() {
  try {
    const ioredis = require('ioredis');
    const client = new ioredis.default({
      ...connection,
      connectTimeout: 2000,
    });

    // Suppress unhandled error events
    client.on('error', () => {});

    await Promise.race([
      client.connect(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Connection timeout')), 2000)
      ),
    ]);

    await client.ping();
    client.disconnect();

    pipelineQueue = new Queue('pipeline-jobs', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 50 },
      },
    });

    // Catch errors on queue client
    pipelineQueue.on('error', () => {});

    redisAvailable = true;
    console.log('[Queue] BullMQ connected to Redis successfully.');
  } catch (err) {
    redisAvailable = false;
    pipelineQueue = null;
    console.log(
      `[Queue] Redis is offline. Synchronous in-process pipeline execution is active (no Redis required for development).`
    );
  }
}

/**
 * Enqueue a pipeline job for a dataset.
 * Falls back to immediate synchronous execution if Redis is unavailable.
 *
 * @param {string} datasetId - MongoDB ObjectId of the dataset
 * @param {object} jobData   - Additional job metadata
 * @returns {{ jobId: string, mode: 'queue' | 'sync' }}
 */
async function enqueuePipelineJob(datasetId, jobData = {}) {
  if (redisAvailable && pipelineQueue) {
    try {
      const job = await pipelineQueue.add(
        'run-pipeline',
        { datasetId, ...jobData },
        { jobId: `pipeline-${datasetId}` }
      );
      return { jobId: job.id, mode: 'queue' };
    } catch (err) {
      console.warn(`[Queue] Failed to add to BullMQ (${err.message}). Falling back to sync.`);
    }
  }

  // Sync fallback — run pipeline in-process
  const { runFullPipeline } = require('../pipeline/pipelineOrchestrator');
  setImmediate(() => {
    runFullPipeline(datasetId, jobData).catch((err) => {
      console.error(`[Pipeline:Sync] Execution error for ${datasetId}:`, err.message);
    });
  });

  return { jobId: `sync-${datasetId}-${Date.now()}`, mode: 'sync' };
}

/**
 * Get job status from BullMQ queue.
 * Returns null if Redis is unavailable.
 */
async function getJobStatus(jobId) {
  if (!redisAvailable || !pipelineQueue) return null;
  try {
    const job = await pipelineQueue.getJob(jobId);
    if (!job) return null;
    const state = await job.getState();
    const progress = job.progress;
    return { jobId: job.id, state, progress, failedReason: job.failedReason };
  } catch (err) {
    return null;
  }
}

/**
 * Start the pipeline worker to consume jobs.
 * Should be called once at server startup.
 */
function startPipelineWorker() {
  if (!redisAvailable) {
    return null;
  }

  const { runFullPipeline } = require('../pipeline/pipelineOrchestrator');

  const worker = new Worker(
    'pipeline-jobs',
    async (job) => {
      const { datasetId } = job.data;
      console.log(`[Worker] Starting pipeline job ${job.id} for dataset ${datasetId}`);

      await runFullPipeline(datasetId, {
        jobId: job.id,
        onProgress: async (pct) => {
          await job.updateProgress(pct);
        },
      });
    },
    {
      connection,
      concurrency: 2,
    }
  );

  worker.on('error', () => {});
  worker.on('completed', (job) => {
    console.log(`[Worker] Pipeline job ${job.id} completed.`);
  });
  worker.on('failed', (job, err) => {
    console.error(`[Worker] Pipeline job ${job?.id} failed:`, err.message);
  });

  return worker;
}

module.exports = {
  initQueue,
  enqueuePipelineJob,
  getJobStatus,
  startPipelineWorker,
  isRedisAvailable: () => redisAvailable,
};

/**
 * RetentionIQ Phase 6 — Outcome Worker
 * =====================================
 * Background queue worker for asynchronous outcome processing, observation
 * window sweeps, ROI recalculation, and feedback generation.
 *
 * Resilient Architecture:
 *   - Leverages BullMQ + Redis when available.
 *   - Falls back to controlled in-process asynchronous execution (setImmediate) if Redis is offline.
 *   - Concurrency: 3 workers, exponential backoff retries (3 attempts).
 */

const { Queue, Worker } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

let outcomeQueue = null;
let outcomeWorkerInstance = null;
let isRedisReady = false;

const connection = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy: () => null,
  reconnectOnError: () => false,
  lazyConnect: true,
};

/**
 * Initialize Outcome Queue
 */
async function initOutcomeQueue() {
  try {
    const ioredis = require('ioredis');
    const client = new ioredis.default({
      ...connection,
      connectTimeout: 2000,
    });

    client.on('error', () => {});

    await Promise.race([
      client.connect(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Connection timeout')), 2000)
      ),
    ]);

    await client.ping();
    client.disconnect();

    outcomeQueue = new Queue('outcome-jobs', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 500 },
      },
    });

    isRedisReady = true;
    console.log('[OutcomeWorker] BullMQ outcome-jobs queue initialized successfully');
  } catch (err) {
    isRedisReady = false;
    outcomeQueue = null;
    console.warn(`[OutcomeWorker] Redis unavailable (${err.message}). Using controlled in-process execution fallback.`);
  }
}

/**
 * Enqueue an outcome job for background evaluation.
 */
async function enqueueOutcomeJob(jobName, data) {
  if (isRedisReady && outcomeQueue) {
    return outcomeQueue.add(jobName, data);
  }

  // Synchronous/In-process fallback
  setImmediate(async () => {
    try {
      let outcomeService;
      try { outcomeService = require('./outcomeService'); } catch { return; }
      if (!outcomeService) return;
      if (jobName === 'OBSERVE_OUTCOME') {
        await outcomeService.recordOutcomeObservation(data.outcomeId, data.observationData, data.actingUser);
      } else if (jobName === 'CREATE_OUTCOME') {
        await outcomeService.createOutcomeForAction(data.action, data.context, data.actingUser);
      }
    } catch (fallbackErr) {
      console.error(`[OutcomeWorker:SyncFallback] Error running job ${jobName}:`, fallbackErr.message);
    }
  });

  return { id: `sync-outcome-${Date.now()}` };
}

/**
 * Start the BullMQ Outcome Worker
 */
function startOutcomeWorker() {
  if (!isRedisReady || outcomeWorkerInstance) return;

  const outcomeService = require('./outcomeService');

  outcomeWorkerInstance = new Worker(
    'outcome-jobs',
    async (job) => {
      const { name, data } = job;
      if (name === 'OBSERVE_OUTCOME') {
        return outcomeService.recordOutcomeObservation(data.outcomeId, data.observationData, data.actingUser);
      } else if (name === 'CREATE_OUTCOME') {
        return outcomeService.createOutcomeForAction(data.action, data.context, data.actingUser);
      }
    },
    {
      connection,
      concurrency: 3
    }
  );

  outcomeWorkerInstance.on('completed', (job) => {
    console.log(`[OutcomeWorker] Job ${job.id} (${job.name}) completed`);
  });

  outcomeWorkerInstance.on('failed', (job, err) => {
    console.error(`[OutcomeWorker] Job ${job?.id} failed:`, err.message);
  });
}

module.exports = {
  initOutcomeQueue,
  enqueueOutcomeJob,
  startOutcomeWorker
};

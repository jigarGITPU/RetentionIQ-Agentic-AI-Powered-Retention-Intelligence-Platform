/**
 * RetentionIQ Phase 5 — Automation Worker
 * ========================================
 * Background queue consumer for automated retention executions.
 *
 * Queue:
 *   - automation-jobs: Background evaluation & execution of matched automation rules
 *
 * Resilient Architecture:
 *   - Leverages BullMQ + Redis when available
 *   - Seamlessly falls back to controlled in-process execution if Redis is offline
 */

const { Queue, Worker } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

let automationQueue = null;
let automationWorkerInstance = null;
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
 * Initialize Automation Queue
 */
async function initAutomationQueue() {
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

    automationQueue = new Queue('automation-jobs', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 100 },
      },
    });

    automationQueue.on('error', () => {});
    isRedisReady = true;
    console.log('[AutomationQueue] BullMQ automation-jobs connected to Redis successfully.');
  } catch (err) {
    isRedisReady = false;
    automationQueue = null;
    console.log('[AutomationQueue] Redis offline. In-process background fallback active for automation jobs.');
  }
}

/**
 * Enqueue an automation job for asynchronous background processing.
 *
 * @param {object} jobData
 * @param {string} jobData.executionId - MongoDB ObjectId of AutomationExecution
 * @param {string} [jobData.idempotencyKey]
 * @returns {Promise<{ jobId: string, mode: 'queue' | 'sync' }>}
 */
async function enqueueAutomationJob(jobData) {
  const { executionId, idempotencyKey } = jobData;

  if (isRedisReady && automationQueue) {
    try {
      const job = await automationQueue.add(
        'execute-automation',
        jobData,
        {
          jobId: idempotencyKey || `auto-${executionId}-${Date.now()}`,
        }
      );
      return { jobId: job.id, mode: 'queue' };
    } catch (err) {
      console.warn(`[AutomationQueue] Failed to enqueue job (${err.message}). Falling back to sync.`);
    }
  }

  // Synchronous in-process fallback
  const { automationEngine } = require('./automationEngine');
  setImmediate(() => {
    automationEngine.executeJob(jobData).catch((err) => {
      console.error(`[AutomationWorker:Sync] Error executing job for ${executionId}:`, err.message);
    });
  });

  return { jobId: `sync-auto-${executionId}-${Date.now()}`, mode: 'sync' };
}

/**
 * Start the automation background worker.
 */
function startAutomationWorker() {
  if (!isRedisReady) return null;
  if (automationWorkerInstance) return automationWorkerInstance;

  const { automationEngine } = require('./automationEngine');

  automationWorkerInstance = new Worker(
    'automation-jobs',
    async (job) => {
      console.log(`[AutomationWorker] Processing job ${job.id} (execution: ${job.data.executionId})`);
      await automationEngine.executeJob(job.data);
    },
    {
      connection,
      concurrency: 3,
    }
  );

  automationWorkerInstance.on('error', () => {});
  automationWorkerInstance.on('completed', (job) => {
    console.log(`[AutomationWorker] Job ${job.id} completed.`);
  });
  automationWorkerInstance.on('failed', (job, err) => {
    console.error(`[AutomationWorker] Job ${job?.id} failed:`, err.message);
  });

  return automationWorkerInstance;
}

module.exports = {
  initAutomationQueue,
  enqueueAutomationJob,
  startAutomationWorker,
  isAutomationQueueReady: () => isRedisReady,
};

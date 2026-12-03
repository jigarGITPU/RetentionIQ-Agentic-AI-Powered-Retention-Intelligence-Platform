const { PIPELINE_STAGES, computeProgress } = require('../services/pipeline/pipelineOrchestrator');
const { enqueuePipelineJob } = require('../services/queue/queueService');

describe('Pipeline Orchestrator & Queue', () => {
  it('should define all 16 automated pipeline stages in correct sequence', () => {
    expect(PIPELINE_STAGES).toHaveLength(16);
    expect(PIPELINE_STAGES[0].key).toBe('ingestion');
    expect(PIPELINE_STAGES[1].key).toBe('schemaMapping');
    expect(PIPELINE_STAGES[2].key).toBe('validation');
    expect(PIPELINE_STAGES[3].key).toBe('cleaning');
    expect(PIPELINE_STAGES[13].key).toBe('training');
    expect(PIPELINE_STAGES[14].key).toBe('prediction');
    expect(PIPELINE_STAGES[15].key).toBe('riskScoring');
  });

  it('should accurately calculate progress percentage as stages complete', () => {
    expect(computeProgress([])).toBe(0);
    const allStageKeys = PIPELINE_STAGES.map(s => s.key);
    expect(computeProgress(allStageKeys)).toBe(100);
    expect(computeProgress(['ingestion', 'schemaMapping', 'validation'])).toBeGreaterThan(10);
  });

  it('should enqueue a job and support fallback execution when Redis is offline', async () => {
    const mockDatasetId = '65fa1234567890abcdef1234';
    const jobInfo = await enqueuePipelineJob(mockDatasetId, { userId: 'mock-user' });
    
    expect(jobInfo).toBeDefined();
    expect(jobInfo.jobId).toBeDefined();
    expect(['queue', 'sync']).toContain(jobInfo.mode);
  });
});

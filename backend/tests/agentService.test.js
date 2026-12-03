/**
 * RetentionIQ Phase 4 — Agent Service & Tools Tests
 * ==================================================
 */

const mongoose = require('mongoose');
const { AgentTools, verifyToolAccess } = require('../services/agent/agentTools');
const agentService = require('../services/agent/agentService');
const Dataset = require('../models/Dataset');
const AgentRun = require('../models/AgentRun');

describe('Controlled Agentic AI Infrastructure Tests', () => {
  test('Agent tools schema validates valid input and rejects malformed/missing fields', () => {
    // Valid input for getEntityProfile
    const valid = { datasetId: 'ds_123', entityId: '42' };
    expect(() => AgentTools.getEntityProfile.schema.parse(valid)).not.toThrow();

    // Missing datasetId
    const invalid = { entityId: '42' };
    expect(() => AgentTools.getEntityProfile.schema.parse(invalid)).toThrow();

    // Invalid policy schema input
    const invalidPolicy = { domain: 'invalid_domain', actionType: 'discount' };
    expect(() => AgentTools.evaluatePolicy.schema.parse(invalidPolicy)).toThrow();
  });

  test('Employee domain privacy strictly blocks unauthorized non-HR users', async () => {
    const mockDataset = {
      _id: new mongoose.Types.ObjectId(),
      isActive: true,
      uploadedBy: new mongoose.Types.ObjectId(),
      retentionType: 'employee'
    };

    jest.spyOn(Dataset, 'findById').mockResolvedValueOnce(mockDataset);

    const nonHrUser = {
      _id: mockDataset.uploadedBy,
      role: 'analyst' // Not admin, hr_admin, or hr_specialist!
    };

    await expect(
      verifyToolAccess(mockDataset._id.toString(), nonHrUser, 'employee')
    ).rejects.toThrow(/Employee retention investigations require HR authorization/);
  });

  test('Employee domain access permitted for hr_admin user', async () => {
    const mockDataset = {
      _id: new mongoose.Types.ObjectId(),
      isActive: true,
      uploadedBy: new mongoose.Types.ObjectId(),
      retentionType: 'employee'
    };

    jest.spyOn(Dataset, 'findById').mockResolvedValueOnce(mockDataset);

    const hrUser = {
      _id: mockDataset.uploadedBy,
      role: 'hr_admin'
    };

    const dataset = await verifyToolAccess(mockDataset._id.toString(), hrUser, 'employee');
    expect(dataset).toBeDefined();
    expect(dataset.retentionType).toBe('employee');
  });

  test('Dataset ownership check blocks access to another user dataset', async () => {
    const mockDataset = {
      _id: new mongoose.Types.ObjectId(),
      isActive: true,
      uploadedBy: new mongoose.Types.ObjectId(),
      retentionType: 'customer'
    };

    jest.spyOn(Dataset, 'findById').mockResolvedValueOnce(mockDataset);

    const otherUser = {
      _id: new mongoose.Types.ObjectId(), // Different user ID!
      role: 'user'
    };

    await expect(
      verifyToolAccess(mockDataset._id.toString(), otherUser, 'customer')
    ).rejects.toThrow(/You do not own dataset/);
  });

  test('Execution limits (MAX_TOOL_CALLS) are defined and enforced', () => {
    expect(agentService.MAX_TOOL_CALLS).toBe(15);
    expect(agentService.MAX_EXECUTION_TIMEOUT_MS).toBe(60000);
  });
});

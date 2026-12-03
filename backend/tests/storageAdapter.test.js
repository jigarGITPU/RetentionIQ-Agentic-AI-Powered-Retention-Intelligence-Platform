const storageAdapter = require('../services/storage/storageAdapter');
const fs = require('fs');
const path = require('path');

describe('StorageAdapter', () => {
  const testFileName = `test_${Date.now()}.txt`;
  const tempFilePath = path.join(__dirname, testFileName);

  beforeAll(() => {
    fs.writeFileSync(tempFilePath, 'Sample dataset payload for storage test');
  });

  afterAll(() => {
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
  });

  it('should identify as local storage in development', () => {
    expect(storageAdapter.getType()).toBe('local');
  });

  it('should save and verify existence of a file', async () => {
    const savedPath = await storageAdapter.saveFile(tempFilePath, `stored_${testFileName}`);
    expect(fs.existsSync(savedPath)).toBe(true);

    const exists = await storageAdapter.fileExists(`stored_${testFileName}`);
    expect(exists).toBe(true);

    await storageAdapter.deleteFile(`stored_${testFileName}`);
  });
});

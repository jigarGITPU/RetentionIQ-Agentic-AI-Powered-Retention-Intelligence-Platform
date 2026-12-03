/**
 * StorageAdapter — Phase 1 Foundation
 * Abstracts file storage operations between local disk (development)
 * and cloud object storage (production-ready interface).
 *
 * Usage:
 *   const storage = require('./storageAdapter');
 *   await storage.saveFile(sourcePath, destKey);
 *   await storage.getFilePath(key);
 *   await storage.deleteFile(key);
 */

const fs = require('fs');
const path = require('path');

const STORAGE_BACKEND = process.env.STORAGE_BACKEND || 'local'; // 'local' | 's3'
const LOCAL_UPLOAD_PATH = process.env.UPLOAD_PATH || './uploads';

// ─── Local Filesystem Implementation ────────────────────────────────────────
class LocalStorage {
  constructor() {
    this.baseDir = path.resolve(LOCAL_UPLOAD_PATH);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  /**
   * Returns the absolute local path for a stored key.
   * For local storage, key IS the absolute path (files are placed by Multer).
   */
  async getFilePath(key) {
    if (path.isAbsolute(key) && fs.existsSync(key)) {
      return key;
    }
    const resolved = path.join(this.baseDir, key);
    if (fs.existsSync(resolved)) return resolved;
    throw new Error(`File not found in local storage: ${key}`);
  }

  /**
   * Copies a file to a new destination key inside the storage base directory.
   */
  async saveFile(sourcePath, destKey) {
    const destPath = path.join(this.baseDir, destKey);
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    fs.copyFileSync(sourcePath, destPath);
    return destPath;
  }

  async deleteFile(key) {
    try {
      const filePath = await this.getFilePath(key).catch(() => null);
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (err) {
      console.warn(`[Storage] Could not delete file ${key}:`, err.message);
    }
  }

  async fileExists(key) {
    try {
      await this.getFilePath(key);
      return true;
    } catch {
      return false;
    }
  }

  getType() { return 'local'; }
}

// ─── S3-Compatible Cloud Storage (Interface Placeholder) ────────────────────
class S3Storage {
  constructor() {
    // In production: configure AWS SDK here
    // const { S3Client } = require('@aws-sdk/client-s3');
    // this.client = new S3Client({ region: process.env.AWS_REGION });
    // this.bucket = process.env.AWS_S3_BUCKET;
    throw new Error(
      '[Storage] S3 storage selected but AWS SDK integration is not yet implemented. ' +
      'Set STORAGE_BACKEND=local for development or implement S3 credentials.'
    );
  }

  async getFilePath(key) {
    // In production: generate pre-signed URL or download to temp
    throw new Error('S3Storage.getFilePath not implemented');
  }

  async saveFile(sourcePath, destKey) {
    throw new Error('S3Storage.saveFile not implemented');
  }

  async deleteFile(key) {
    throw new Error('S3Storage.deleteFile not implemented');
  }

  async fileExists(key) {
    throw new Error('S3Storage.fileExists not implemented');
  }

  getType() { return 's3'; }
}

// ─── Factory ─────────────────────────────────────────────────────────────────
function createStorageAdapter() {
  if (STORAGE_BACKEND === 's3') {
    return new S3Storage();
  }
  return new LocalStorage();
}

const storageAdapter = createStorageAdapter();

module.exports = storageAdapter;

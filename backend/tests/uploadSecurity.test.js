/**
 * Upload Security Unit Tests — Phase 8 Production Hardening
 * ===========================================================
 * Tests the filename sanitization and file filter logic directly,
 * without requiring a running server or database.
 *
 * Run: npm test -- --testPathPattern=uploadSecurity --forceExit
 */
const { sanitizeFilename } = require('../middleware/upload');

describe('sanitizeFilename — Path Traversal Prevention', () => {
  // ── Null/empty inputs ──────────────────────────────────────────
  it('should return null for null input', () => {
    expect(sanitizeFilename(null)).toBeNull();
  });

  it('should return null for empty string', () => {
    expect(sanitizeFilename('')).toBeNull();
  });

  it('should return null for non-string input', () => {
    expect(sanitizeFilename(123)).toBeNull();
    expect(sanitizeFilename({})).toBeNull();
    expect(sanitizeFilename([])).toBeNull();
  });

  // ── Null bytes ────────────────────────────────────────────────
  it('should return null for filenames containing null bytes', () => {
    expect(sanitizeFilename('file\0name.csv')).toBeNull();
    expect(sanitizeFilename('\0.csv')).toBeNull();
  });

  // ── Path traversal ────────────────────────────────────────────
  it('should return null for filenames that are only dots (..)', () => {
    expect(sanitizeFilename('..')).toBeNull();
    expect(sanitizeFilename('.')).toBeNull();
    expect(sanitizeFilename('...')).toBeNull();
  });

  it('should strip directory components from path-containing filenames', () => {
    // path.basename behaviour
    const result = sanitizeFilename('../../../etc/passwd.csv');
    // After basename stripping it becomes 'passwd.csv' which is safe
    expect(result).toBe('passwd.csv');
  });

  it('should strip Windows path separators from filenames', () => {
    const result = sanitizeFilename('C:\\Windows\\System32\\evil.csv');
    // After basename stripping: 'evil.csv'
    expect(result).toBe('evil.csv');
  });

  // ── Dangerous extensions ───────────────────────────────────────
  it('should return null for .exe files', () => {
    expect(sanitizeFilename('malware.exe')).toBeNull();
  });

  it('should return null for .bat files', () => {
    expect(sanitizeFilename('script.bat')).toBeNull();
  });

  it('should return null for .sh files', () => {
    expect(sanitizeFilename('hack.sh')).toBeNull();
  });

  it('should return null for .ps1 files', () => {
    expect(sanitizeFilename('exploit.ps1')).toBeNull();
  });

  it('should return null for .php files', () => {
    expect(sanitizeFilename('webshell.php')).toBeNull();
  });

  it('should return null for .py files', () => {
    expect(sanitizeFilename('script.py')).toBeNull();
  });

  it('should return null for .js files', () => {
    expect(sanitizeFilename('malicious.js')).toBeNull();
  });

  it('should return null for .jar files', () => {
    expect(sanitizeFilename('exploit.jar')).toBeNull();
  });

  it('should return null for .dll files', () => {
    expect(sanitizeFilename('inject.dll')).toBeNull();
  });

  // ── Overly long filenames ─────────────────────────────────────
  it('should return null for filenames longer than 255 characters', () => {
    const longName = 'a'.repeat(260) + '.csv';
    expect(sanitizeFilename(longName)).toBeNull();
  });

  // ── Valid filenames ────────────────────────────────────────────
  it('should accept valid .csv filenames', () => {
    expect(sanitizeFilename('employees_2024.csv')).toBe('employees_2024.csv');
  });

  it('should accept valid .xlsx filenames', () => {
    expect(sanitizeFilename('customer_data.xlsx')).toBe('customer_data.xlsx');
  });

  it('should accept valid .xls filenames', () => {
    expect(sanitizeFilename('report_q1.xls')).toBe('report_q1.xls');
  });

  it('should accept filenames with spaces', () => {
    expect(sanitizeFilename('my dataset file.csv')).toBe('my dataset file.csv');
  });

  it('should accept filenames with underscores and hyphens', () => {
    expect(sanitizeFilename('retention_data-2024_Q4.csv')).toBe('retention_data-2024_Q4.csv');
  });

  it('should accept filenames with numbers', () => {
    expect(sanitizeFilename('data123.csv')).toBe('data123.csv');
  });

  // ── Case sensitivity ───────────────────────────────────────────
  it('should reject .EXE (uppercase) as dangerous extension', () => {
    expect(sanitizeFilename('virus.EXE')).toBeNull();
  });

  it('should reject .Bat (mixed case) as dangerous extension', () => {
    expect(sanitizeFilename('script.Bat')).toBeNull();
  });
});

describe('sanitizeFilename — Edge Cases', () => {
  it('should handle filenames with unicode characters', () => {
    // Should either accept or return null — must not crash
    const result = sanitizeFilename('données_rétention.csv');
    expect(typeof result === 'string' || result === null).toBe(true);
  });

  it('should handle filenames starting with a dot (hidden files)', () => {
    const result = sanitizeFilename('.hiddenfile.csv');
    // '.hiddenfile.csv' has basename '.hiddenfile.csv', ext '.csv' — should be accepted
    expect(result).toBeTruthy();
  });

  it('should handle a filename that is exactly 255 characters (boundary)', () => {
    // 251 a's + '.csv' = 255 — should be accepted
    const boundary = 'a'.repeat(251) + '.csv';
    expect(boundary).toHaveLength(255);
    const result = sanitizeFilename(boundary);
    expect(result).toBeTruthy();
  });

  it('should handle a filename that is exactly 256 characters (over boundary)', () => {
    // 252 a's + '.csv' = 256 — should be rejected
    const overBoundary = 'a'.repeat(252) + '.csv';
    expect(overBoundary).toHaveLength(256);
    const result = sanitizeFilename(overBoundary);
    expect(result).toBeNull();
  });
});

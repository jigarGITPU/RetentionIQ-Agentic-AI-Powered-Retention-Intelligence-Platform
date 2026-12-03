/**
 * API Integration Tests — Phase 8 Production Hardening
 * =====================================================
 * Tests API endpoints using supertest against a real Express app instance.
 * Uses MONGODB_URI_TEST env var or the default retentioniq_test database.
 *
 * Run: npm test -- --testPathPattern=apiIntegration --forceExit
 */
const request = require('supertest');
const mongoose = require('mongoose');

// Point tests at an isolated test database
const TEST_DB = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/retentioniq_test';
process.env.MONGODB_URI = TEST_DB;
process.env.JWT_SECRET = 'test_secret_phase8_integration_jwt_key_64chars_xxxxxxxxxxxxxx';
process.env.JWT_EXPIRE = '1d';
process.env.NODE_ENV = 'test';
process.env.PORT = '5099';

// Test user credentials (use realistic but test-only values)
const TEST_USER = {
  fullName: 'Phase8 Test User',
  username: 'phase8testuser',
  email: 'phase8test@retentioniq.test',
  phone: '+1234567890',
  password: 'SecurePass123!',
  confirmPassword: 'SecurePass123!'
};

const TEST_ADMIN = {
  fullName: 'Phase8 Admin User',
  username: 'phase8adminuser',
  email: 'phase8admin@retentioniq.test',
  phone: '+1234567891',
  password: 'AdminPass123!',
  confirmPassword: 'AdminPass123!',
  role: 'admin'
};

const SECOND_USER = {
  fullName: 'Phase8 Second User',
  username: 'phase8seconduser',
  email: 'phase8second@retentioniq.test',
  phone: '+1234567892',
  password: 'SecondPass456!',
  confirmPassword: 'SecondPass456!'
};

let app;
let testToken;
let adminToken;
let secondUserToken;

// ── App bootstrap ─────────────────────────────────────────────────────────────
beforeAll(async () => {
  await mongoose.connect(TEST_DB);
  // Clear all test data
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
  app = require('../server');
}, 30000);

afterAll(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
  await mongoose.connection.close();
}, 15000);

// ── Auth: Registration ────────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  it('should reject registration with missing fields', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'test@test.com' })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toBeTruthy();
  });

  it('should register a new user successfully', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(TEST_USER)
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toBeTruthy();
    testToken = res.body.token;
  });

  it('should reject duplicate email registration', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(TEST_USER);

    // Either 400 (email already exists) or 409 (duplicate key)
    expect([400, 409]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  it('should register an admin user', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(TEST_ADMIN)
      .expect(201);

    expect(res.body.success).toBe(true);
    adminToken = res.body.token;
  });

  it('should register a second user for isolation tests', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(SECOND_USER)
      .expect(201);

    expect(res.body.success).toBe(true);
    secondUserToken = res.body.token;
  });
});

// ── Auth: Login ───────────────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  it('should reject login with wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: TEST_USER.email, password: 'WrongPassword!' })
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should reject login with non-existent email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nonexistent@retentioniq.test', password: 'SomePass123!' })
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should login successfully via email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: TEST_USER.email, password: TEST_USER.password })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeTruthy();
    testToken = res.body.token; // Refresh
  });

  it('should login successfully via username', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: TEST_USER.username, password: TEST_USER.password })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeTruthy();
  });
});

// ── Auth: Protected routes ────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  it('should reject unauthenticated request', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should return current user when authenticated', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${testToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('email', TEST_USER.email);
    // Verify password hash is NEVER returned
    expect(res.body.data).not.toHaveProperty('password');
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[ab]\$/); // bcrypt hash pattern
  });

  it('should reject invalid JWT token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalidtoken.xyz.abc')
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should reject malformed Authorization header', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'NotBearer sometokenvalue')
      .expect(401);

    expect(res.body.success).toBe(false);
  });
});

// ── Dataset: Authentication required ─────────────────────────────────────────
describe('GET /api/datasets', () => {
  it('should reject unauthenticated access', async () => {
    const res = await request(app)
      .get('/api/datasets')
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should return empty list when no datasets exist', async () => {
    const res = await request(app)
      .get('/api/datasets')
      .set('Authorization', `Bearer ${testToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(0);
  });
});

// ── Dataset Upload: Security validation ──────────────────────────────────────
describe('POST /api/datasets/upload (security)', () => {
  it('should reject upload without authentication', async () => {
    const res = await request(app)
      .post('/api/datasets/upload')
      .expect(401);

    expect(res.body.success).toBe(false);
  });

  it('should reject upload of .exe file (dangerous extension)', async () => {
    const res = await request(app)
      .post('/api/datasets/upload')
      .set('Authorization', `Bearer ${testToken}`)
      .attach('file', Buffer.from('MZ fake exe content'), {
        filename: 'malware.exe',
        contentType: 'application/octet-stream'
      })
      .field('name', 'Dangerous Upload')
      .field('domain', 'customer')
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('should reject upload of .sh file (shell script)', async () => {
    const res = await request(app)
      .post('/api/datasets/upload')
      .set('Authorization', `Bearer ${testToken}`)
      .attach('file', Buffer.from('#!/bin/bash\nrm -rf /'), {
        filename: 'hack.sh',
        contentType: 'application/x-sh'
      })
      .field('name', 'Shell Script Upload')
      .field('domain', 'customer')
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('should handle path-traversal filename safely (not store with traversal path)', async () => {
    const res = await request(app)
      .post('/api/datasets/upload')
      .set('Authorization', `Bearer ${testToken}`)
      .attach('file', Buffer.from('id,name\n1,test'), {
        filename: '../../../etc/passwd.csv',
        contentType: 'text/csv'
      })
      .field('name', 'Traversal Attempt')
      .field('domain', 'customer');

    // If accepted: stored filename must NOT contain '..' or separators
    if (res.status === 200 || res.status === 201) {
      const storedName = res.body.data?.fileName || '';
      expect(storedName).not.toContain('..');
      expect(storedName).not.toContain('/');
      expect(storedName).not.toContain('\\');
    }
    // If rejected (400), that is also acceptable
  });

  it('should reject upload without required name field', async () => {
    const res = await request(app)
      .post('/api/datasets/upload')
      .set('Authorization', `Bearer ${testToken}`)
      .attach('file', Buffer.from('id,name\n1,test'), {
        filename: 'test.csv',
        contentType: 'text/csv'
      })
      .field('domain', 'customer')
      .expect(400);

    expect(res.body.success).toBe(false);
  });
});

// ── Cross-user isolation ──────────────────────────────────────────────────────
describe('Cross-user dataset isolation', () => {
  it('second user should not see first user datasets', async () => {
    const firstUserRes = await request(app)
      .get('/api/datasets')
      .set('Authorization', `Bearer ${testToken}`)
      .expect(200);

    const secondUserRes = await request(app)
      .get('/api/datasets')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .expect(200);

    const firstIds = new Set((firstUserRes.body.data || []).map(d => d._id));
    const overlap = (secondUserRes.body.data || []).filter(d => firstIds.has(d._id));
    expect(overlap).toHaveLength(0);
  });
});

// ── Health endpoints ──────────────────────────────────────────────────────────
describe('Health Endpoints', () => {
  it('GET /api/health should return healthy', async () => {
    const res = await request(app)
      .get('/api/health')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('healthy');
    expect(res.body.timestamp).toBeTruthy();
  });

  it('GET /api/health/live should return alive', async () => {
    const res = await request(app)
      .get('/api/health/live')
      .expect(200);

    expect(res.body.status).toBe('alive');
  });

  it('GET /api/health/ready should return checks object', async () => {
    const res = await request(app).get('/api/health/ready');

    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('checks');
    expect(res.body.checks).toHaveProperty('database');
    expect(res.body.checks).toHaveProperty('mlService');
  });
});

// ── Security response headers ─────────────────────────────────────────────────
describe('Security Headers', () => {
  it('should include Helmet security headers on all responses', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeTruthy();
  });

  it('should include X-Request-ID on all responses', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('should propagate client-provided X-Request-ID', async () => {
    const clientId = 'client-request-id-test-phase8-12345';
    const res = await request(app)
      .get('/api/health')
      .set('X-Request-ID', clientId)
      .expect(200);

    expect(res.headers['x-request-id']).toBe(clientId);
  });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
describe('404 Handler', () => {
  it('should return 404 for unknown routes', async () => {
    const res = await request(app)
      .get('/api/totally/unknown/route/xyz')
      .expect(404);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/not found/i);
  });
});

// ── Error response shape: no stack traces ─────────────────────────────────────
describe('Error Response Shape', () => {
  it('should NEVER include stack traces in error responses', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalidjwt123');

    const body = JSON.stringify(res.body);
    expect(body).not.toContain('at Object.');
    expect(body).not.toContain('node_modules');
    expect(body).not.toContain(' at ');
    // Also check no internal file paths leak
    expect(body).not.toContain('D:\\project');
    expect(body).not.toContain('d:\\project');
  });

  it('should include requestId in error responses', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalidjwt123')
      .expect(401);

    expect(res.body.requestId).toBeTruthy();
  });

  it('should return consistent error shape for 401', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .expect(401);

    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('requestId');
  });
});

// ── Phase 6 & 7 endpoint auth requirements ────────────────────────────────────
describe('Phase 6 & 7 Endpoints — Auth Required', () => {
  const protectedEndpoints = [
    ['GET', '/api/outcomes'],
    ['GET', '/api/outcomes/roi-summary'],
    ['GET', '/api/intelligence/effectiveness'],
    ['GET', '/api/intelligence/experiments'],
    ['GET', '/api/intelligence/optimization'],
    ['GET', '/api/approvals'],
    ['GET', '/api/xai/cached/65fa1234567890abcdef1234/1'],
    ['GET', '/api/retention/recommendations'],
    ['GET', '/api/agent/runs'],
    ['GET', '/api/automation/executions']
  ];

  test.each(protectedEndpoints)('%s %s requires authentication', async (method, path) => {
    const res = await request(app)[method.toLowerCase()](path);
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.DB_TYPE = 'sqlite';
process.env.SQLITE_PATH = ':memory:';
process.env.JWT_SECRET = 'test_jwt_secret_taskflow_2026';

const { startServer } = require('../backend/server');
const { closeDB } = require('../backend/config/db');

let server;
let baseUrl;
let authToken;
let secondUserToken;
let createdTaskId;

describe('TaskFlow API Integration Tests', () => {
  before(async () => {
    server = await startServer(0);
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeDB();
  });

  it('GET /api/health returns healthy status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.status, 'healthy');
  });

  it('POST /api/auth/register creates a new user and returns JWT', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jordan Lee',
        email: 'jordan@taskflow.test',
        password: 'Password123!',
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.ok(body.data.token);
    assert.equal(body.data.user.email, 'jordan@taskflow.test');
    assert.equal(body.data.user.password, undefined);

    authToken = body.data.token;
  });

  it('POST /api/auth/login authenticates existing user', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'jordan@taskflow.test',
        password: 'Password123!',
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.ok(body.data.token);
  });

  it('GET /api/tasks rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/tasks`);
    assert.equal(res.status, 401);
  });

  it('POST /api/tasks creates a task with subtasks and smartScore', async () => {
    const res = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        title: 'Launch API Monitoring',
        description: 'Configure uptime alerts and dashboards',
        status: 'in_progress',
        priority: 'urgent',
        category: 'Engineering',
        estimatedMinutes: 45,
        tags: ['devops', 'alerts'],
        subtasks: [
          { id: 's1', title: 'Add health check endpoint', completed: true },
          { id: 's2', title: 'Connect alerting webhook', completed: false },
        ],
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.data.title, 'Launch API Monitoring');
    assert.equal(body.data.priority, 'urgent');
    assert.equal(body.data.subtasks.length, 2);
    assert.ok(body.data.smartScore > 100);

    createdTaskId = body.data.id;
  });

  it('GET /api/tasks lists and filters user tasks', async () => {
    const res = await fetch(`${baseUrl}/api/tasks?priority=urgent&search=Monitoring`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.count, 1);
    assert.equal(body.data[0].id, createdTaskId);
  });

  it('PUT /api/tasks/:id updates task status to done and sets completedAt', async () => {
    const res = await fetch(`${baseUrl}/api/tasks/${createdTaskId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        status: 'done',
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.data.status, 'done');
    assert.equal(body.data.smartScore, 0);
    assert.ok(body.data.completedAt);
  });

  it('Isolates tasks between different users', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Taylor Kim',
        email: 'taylor@taskflow.test',
        password: 'Password123!',
      }),
    });
    const regBody = await regRes.json();
    secondUserToken = regBody.data.token;

    const getRes = await fetch(`${baseUrl}/api/tasks/${createdTaskId}`, {
      headers: { Authorization: `Bearer ${secondUserToken}` },
    });
    assert.equal(getRes.status, 404);
  });

  it('GET /api/tasks/stats and /api/tasks/smart-focus return aggregated metrics', async () => {
    const statsRes = await fetch(`${baseUrl}/api/tasks/stats`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const statsBody = await statsRes.json();

    assert.equal(statsRes.status, 200);
    assert.equal(statsBody.data.total, 1);
    assert.equal(statsBody.data.completed, 1);
    assert.equal(statsBody.data.completionRate, 100);

    const focusRes = await fetch(`${baseUrl}/api/tasks/smart-focus`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const focusBody = await focusRes.json();
    assert.equal(focusRes.status, 200);
    assert.ok(Array.isArray(focusBody.data.insights));
  });

  it('DELETE /api/tasks/:id deletes task', async () => {
    const res = await fetch(`${baseUrl}/api/tasks/${createdTaskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);

    const verifyRes = await fetch(`${baseUrl}/api/tasks/${createdTaskId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(verifyRes.status, 404);
  });
});

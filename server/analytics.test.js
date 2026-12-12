const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const {
  addDays,
  createAnalyticsRouter,
  isValidDate,
  manilaMidnight,
  summarizeAnalytics,
} = require('./analytics');

test('analytics date helpers validate dates and use Philippine midnight boundaries', () => {
  assert.equal(isValidDate('2026-02-28'), true);
  assert.equal(isValidDate('2026-02-29'), false);
  assert.equal(isValidDate('2026-2-01'), false);
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(manilaMidnight('2026-01-01'), '2025-12-31T16:00:00.000Z');
});

test('analytics aggregate sales, Manila hour, sellers, and low-stock severity', () => {
  const report = summarizeAnalytics([
    {
      status: 'completed',
      total: '150.00',
      created_at: '2026-01-01T16:15:00.000Z',
      order_items: [{ product_name: 'Latte', quantity: 2, is_promo: false }],
    },
    {
      status: 'new',
      total: '80.00',
      created_at: '2026-01-01T16:45:00.000Z',
      order_items: [{ product_name: 'Latte', quantity: 1, is_promo: false }],
    },
    {
      status: 'cancelled',
      total: '90.00',
      created_at: '2026-01-01T16:50:00.000Z',
      order_items: [{ product_name: 'Mocha', quantity: 4, is_promo: false }],
    },
  ], [
    { id: 'critical', name: 'Beans', quantity: 4, low_stock_threshold: 10, unit: 'kg' },
    { id: 'low', name: 'Milk', quantity: 8, low_stock_threshold: 10, unit: 'L' },
    { id: 'healthy', name: 'Cups', quantity: 20, low_stock_threshold: 10, unit: 'pcs' },
  ], '2026-01-02', '2026-01-02');

  assert.equal(report.sales, 230);
  assert.equal(report.orders, 2);
  assert.equal(report.averageOrder, 115);
  assert.deepEqual(report.peakHour, { hour: 0, label: '12 AM', orders: 2 });
  assert.deepEqual(report.bestSellers, [{ name: 'Latte', units: 3 }]);
  assert.equal(report.dailySales[0].sales, 230);
  assert.deepEqual(report.lowStock.map(({ name, severity }) => [name, severity]), [
    ['Beans', 'critical'],
    ['Milk', 'low'],
  ]);
});

test('empty analytics keep zero-filled dates and no peak hour', () => {
  const report = summarizeAnalytics([], [], '2026-01-01', '2026-01-02');
  assert.equal(report.hasData, false);
  assert.equal(report.sales, 0);
  assert.equal(report.peakHour, null);
  assert.deepEqual(report.dailySales, [
    { date: '2026-01-01', sales: 0 },
    { date: '2026-01-02', sales: 0 },
  ]);
});

test('analytics route restricts access to admin roles', async () => {
  const app = express();
  let databaseRequested = false;
  app.use('/api/admin/analytics', createAnalyticsRouter(async (_req, res, roles) => {
    assert.deepEqual(roles, ['admin', 'head_admin']);
    res.status(403).json({ error: 'You do not have permission for this action.' });
    return null;
  }, () => {
    databaseRequested = true;
    throw new Error('Database should not be queried for a denied request.');
  }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/analytics?startDate=2026-01-01&endDate=2026-01-31`);
    assert.equal(response.status, 403);
    assert.equal(databaseRequested, false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('analytics route validates date ranges before querying data', async () => {
  const app = express();
  let databaseRequested = false;
  app.use('/api/admin/analytics', createAnalyticsRouter(async () => ({ profile: { role: 'head_admin' } }), () => {
    databaseRequested = true;
    throw new Error('Database should not be queried for an invalid date range.');
  }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/analytics?startDate=2026-02-31&endDate=2026-03-01`);
    assert.equal(response.status, 400);
    assert.equal(databaseRequested, false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

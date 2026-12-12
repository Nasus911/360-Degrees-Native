const express = require('express');

const TIME_ZONE = 'Asia/Manila';
const PAGE_SIZE = 1000;
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  hour12: false,
});

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value;
}

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function manilaMidnight(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) - 8 * 60 * 60 * 1000).toISOString();
}

function dateInManila(value) {
  return dateFormatter.format(new Date(value));
}

function hourInManila(value) {
  return Number(hourFormatter.format(new Date(value))) % 24;
}

function summarizeAnalytics(orders, inventory, startDate, endDate) {
  const hourlyOrders = Array(24).fill(0);
  const hourlySales = Array(24).fill(0);
  const dailySales = new Map();
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    dailySales.set(date, 0);
  }

  const salesOrders = orders.filter((order) => order.status !== 'cancelled');
  let sales = 0;
  const bestSellers = new Map();
  for (const order of salesOrders) {
    const total = Number(order.total) || 0;
    const hour = hourInManila(order.created_at);
    const day = dateInManila(order.created_at);
    sales += total;
    hourlyOrders[hour] += 1;
    hourlySales[hour] += total;
    if (dailySales.has(day)) dailySales.set(day, dailySales.get(day) + total);
    for (const item of order.order_items || []) {
      if (item.is_promo) continue;
      const product = bestSellers.get(item.product_name) || { name: item.product_name, units: 0 };
      product.units += Number(item.quantity) || 0;
      bestSellers.set(item.product_name, product);
    }
  }

  const peakOrderCount = Math.max(0, ...hourlyOrders);
  const peakHourIndex = peakOrderCount
    ? hourlyOrders.findIndex((count) => count === peakOrderCount)
    : -1;
  const lowStock = inventory
    .filter((item) => Number(item.quantity) <= Number(item.low_stock_threshold))
    .map((item) => {
      const quantity = Number(item.quantity);
      const reorderLevel = Number(item.low_stock_threshold);
      return {
        id: item.id,
        name: item.name,
        quantity,
        unit: item.unit,
        reorderLevel,
        branchId: item.branch_id,
        severity: quantity === 0 || quantity <= reorderLevel / 2 ? 'critical' : 'low',
      };
    })
    .sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));

  return {
    startDate,
    endDate,
    hasData: salesOrders.length > 0,
    sales,
    orders: salesOrders.length,
    averageOrder: salesOrders.length ? sales / salesOrders.length : 0,
    peakHour: peakHourIndex < 0 ? null : {
      hour: peakHourIndex,
      label: `${peakHourIndex % 12 || 12} ${peakHourIndex < 12 ? 'AM' : 'PM'}`,
      orders: peakOrderCount,
    },
    ordersByHour: hourlyOrders.map((count, hour) => ({
      hour,
      label: `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`,
      orders: count,
      sales: hourlySales[hour],
    })),
    bestSellers: [...bestSellers.values()]
      .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
      .slice(0, 5),
    dailySales: [...dailySales].map(([date, amount]) => ({ date, sales: amount })),
    lowStock,
  };
}

function createAnalyticsRouter(requireUser, database) {
  const router = express.Router();
  router.get('/', async (req, res) => {
    try {
      const result = await requireUser(req, res, ['admin', 'head_admin']);
      if (!result) return;
      const { startDate, endDate } = req.query;
      if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
        return res.status(400).json({ error: 'Provide a valid startDate and endDate in YYYY-MM-DD format.' });
      }

      const databaseClient = database();
      const start = manilaMidnight(startDate);
      const endExclusive = manilaMidnight(addDays(endDate, 1));
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : '';
      const orders = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        let query = databaseClient.from('orders')
          .select('id,total,status,created_at,order_items(quantity,product_name,is_promo)')
          .neq('status', 'cancelled')
          .gte('created_at', start)
          .lt('created_at', endExclusive)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        if (branchId) query = query.eq('branch_id', branchId);
        const { data, error } = await query;
        if (error) throw error;
        orders.push(...data);
        if (data.length < PAGE_SIZE) break;
      }

      let inventoryQuery = databaseClient.from('inventory')
        .select('id,name,quantity,low_stock_threshold,unit,branch_id');
      if (branchId) inventoryQuery = inventoryQuery.eq('branch_id', branchId);
      const { data: inventory, error: inventoryError } = await inventoryQuery;
      if (inventoryError) throw inventoryError;
      res.json(summarizeAnalytics(orders, inventory, startDate, endDate));
    } catch (error) {
      console.error('Analytics report failure:', error.message);
      res.status(500).json({ error: 'Unable to load analytics.' });
    }
  });
  return router;
}

module.exports = {
  addDays,
  createAnalyticsRouter,
  isValidDate,
  manilaMidnight,
  summarizeAnalytics,
};

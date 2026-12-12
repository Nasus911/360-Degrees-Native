import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { requestApi } from './lib/api';

const money = (value) => `₱${Number(value || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function todayInManila() {
  return dateFormatter.format(new Date());
}

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { startDate: `${month}-01`, endDate: `${month}-${String(lastDay).padStart(2, '0')}` };
}

function getRange(filter, startDate, endDate) {
  const today = todayInManila();
  if (filter === 'today') return { startDate: today, endDate: today };
  if (filter === 'week') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
    return { startDate: addDays(today, mondayOffset), endDate: today };
  }
  if (filter === 'month') {
    const month = today.slice(0, 7);
    return { ...monthRange(month), endDate: today };
  }
  return { startDate, endDate };
}

function previousRange(range) {
  const days = Math.round((Date.parse(`${range.endDate}T00:00:00Z`) - Date.parse(`${range.startDate}T00:00:00Z`)) / 86400000) + 1;
  return { startDate: addDays(range.startDate, -days), endDate: addDays(range.startDate, -1) };
}

function reportUrl(range, branchId) {
  const params = new URLSearchParams({ startDate: range.startDate, endDate: range.endDate });
  if (branchId) params.set('branchId', branchId);
  return `/api/admin/analytics?${params.toString()}`;
}

function change(current, previous) {
  const amount = Number(current || 0) - Number(previous || 0);
  return {
    amount,
    percentage: Number(previous || 0) === 0
      ? amount === 0 ? 0 : null
      : amount / Number(previous) * 100,
  };
}

function formatChange(value) {
  if (value.percentage === null) return value.amount > 0 ? 'New' : '—';
  return `${value.percentage > 0 ? '+' : ''}${value.percentage.toFixed(1)}%`;
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvRow(values) {
  return values.map(csvCell).join(',');
}

function reportCsv(report, range, compareReports, monthA, monthB) {
  const rows = [
    ['Sales analytics report'],
    ['Period', `${range.startDate} to ${range.endDate}`],
    ['Total sales', report.sales],
    ['Orders', report.orders],
    ['Average order value', report.averageOrder],
    ['Peak hour', report.peakHour?.label || 'No orders'],
    ['Peak hour orders', report.peakHour?.orders || 0],
    [],
    ['Orders by hour'],
    ['Hour', 'Orders', 'Sales'],
    ...report.ordersByHour.map((item) => [item.label, item.orders, item.sales]),
    [],
    ['Best sellers'],
    ['Product', 'Units sold'],
    ...report.bestSellers.map((item) => [item.name, item.units]),
    [],
    ['Low stock'],
    ['Item', 'Quantity', 'Unit', 'Reorder level', 'Severity'],
    ...report.lowStock.map((item) => [item.name, item.quantity, item.unit, item.reorderLevel, item.severity]),
  ];
  if (compareReports) {
    rows.push([], ['Month comparison'], ['Metric', monthA, monthB]);
    for (const [label, key] of [['Total sales', 'sales'], ['Orders', 'orders'], ['Average order value', 'averageOrder']]) {
      rows.push([label, compareReports.a[key], compareReports.b[key]]);
    }
    rows.push(
      ['Peak hour', compareReports.a.peakHour?.label || 'No orders', compareReports.b.peakHour?.label || 'No orders'],
      ['Peak hour order count', compareReports.a.peakHour?.orders || 0, compareReports.b.peakHour?.orders || 0],
    );
    const sellerUnitsA = new Map(compareReports.a.bestSellers.map((item) => [item.name, item.units]));
    const sellerUnitsB = new Map(compareReports.b.bestSellers.map((item) => [item.name, item.units]));
    rows.push([], ['Best seller unit differences'], ['Product', monthA, monthB, 'Difference', 'Percentage']);
    for (const name of new Set([...sellerUnitsA.keys(), ...sellerUnitsB.keys()])) {
      const unitsA = sellerUnitsA.get(name) || 0;
      const unitsB = sellerUnitsB.get(name) || 0;
      const delta = change(unitsA, unitsB);
      rows.push([name, unitsA, unitsB, delta.amount, delta.percentage === null ? 'New' : `${delta.percentage.toFixed(1)}%`]);
    }
    rows.push([], [`Top sellers ${monthA}`], ['Product', 'Units sold'], ...compareReports.a.bestSellers.map((item) => [item.name, item.units]));
    rows.push([], [`Top sellers ${monthB}`], ['Product', 'Units sold'], ...compareReports.b.bestSellers.map((item) => [item.name, item.units]));
  }
  return `\uFEFF${rows.map(csvRow).join('\r\n')}`;
}

function Analytics({ branches, selectedBranchId, onSelectBranch }) {
  const today = todayInManila();
  const [filter, setFilter] = useState('month');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [monthA, setMonthA] = useState(today.slice(0, 7));
  const [monthB, setMonthB] = useState(addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7));
  const [report, setReport] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [compareReports, setCompareReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const range = useMemo(() => getRange(filter, customStart, customEnd), [filter, customStart, customEnd]);
  const prior = useMemo(() => range.startDate && range.endDate && range.startDate <= range.endDate ? previousRange(range) : null, [range.startDate, range.endDate]);
  const validMonthA = useMemo(() => monthRange(monthA), [monthA]);
  const validMonthB = useMemo(() => monthRange(monthB), [monthB]);

  useEffect(() => {
    let active = true;
    if (!range.startDate || !range.endDate || range.startDate > range.endDate) {
      setLoading(false);
      setError('Enter a valid date range. Use YYYY-MM-DD.');
      setReport(null);
      return () => { active = false; };
    }
    if (compareEnabled && (!validMonthA || !validMonthB)) {
      setLoading(false);
      setError('Enter valid months in YYYY-MM format.');
      setReport(null);
      return () => { active = false; };
    }

    setLoading(true);
    setError('');
    setExportError('');
    setReport(null);
    const requests = [
      requestApi(reportUrl(range, selectedBranchId)),
      requestApi(reportUrl(prior, selectedBranchId)),
    ];
    if (compareEnabled) {
      requests.push(
        requestApi(reportUrl(validMonthA, selectedBranchId)),
        requestApi(reportUrl(validMonthB, selectedBranchId)),
      );
    }
    Promise.all(requests).then(([currentReport, previousReport, monthReportA, monthReportB]) => {
      if (!active) return;
      setReport(currentReport);
      setPrevious(previousReport);
      setCompareReports(compareEnabled ? { a: monthReportA, b: monthReportB } : null);
    }).catch((requestError) => {
      if (!active) return;
      setError(requestError.message || 'Unable to load analytics.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [range.startDate, range.endDate, prior?.startDate, prior?.endDate, selectedBranchId, compareEnabled, validMonthA?.startDate, validMonthA?.endDate, validMonthB?.startDate, validMonthB?.endDate, retryCount]);

  const exportReport = async () => {
    if (!report) return;
    try {
      setExportError('');
      const csv = reportCsv(report, range, compareReports, monthA, monthB);
      const filename = `sales-analytics-${range.startDate}-to-${range.endDate}.csv`;
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: filename, message: csv });
      }
    } catch (shareError) {
      setExportError(shareError.message || 'Unable to export the report.');
    }
  };

  const branchOptions = [{ id: '', name: 'All branches' }, ...branches];
  return <View style={screenStyles.page}>
    <View style={screenStyles.header}>
      <Text style={screenStyles.eyebrow}>Performance analytics</Text>
      <Text style={screenStyles.title}>Analytics</Text>
      <Text style={screenStyles.subtitle}>Sales, order patterns, best sellers, and low stock · Philippine pesos (₱)</Text>
    </View>

    <View style={screenStyles.card}>
      <Text style={screenStyles.cardTitle}>Date range</Text>
      <View style={screenStyles.options}>
        {[['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom range']].map(([value, label]) => (
          <Pressable key={value} onPress={() => setFilter(value)} style={[screenStyles.option, filter === value && screenStyles.optionSelected]}>
            <Text style={[screenStyles.optionText, filter === value && screenStyles.optionTextSelected]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {filter === 'custom' && <View style={screenStyles.inputRow}>
        <TextInput value={customStart} onChangeText={setCustomStart} placeholder="Start · YYYY-MM-DD" accessibilityLabel="Custom start date" style={screenStyles.input} />
        <TextInput value={customEnd} onChangeText={setCustomEnd} placeholder="End · YYYY-MM-DD" accessibilityLabel="Custom end date" style={screenStyles.input} />
      </View>}
      <Text style={screenStyles.muted}>Showing {range.startDate || '—'} to {range.endDate || '—'}</Text>
      <Text style={screenStyles.fieldLabel}>Branch</Text>
      <View style={screenStyles.options}>
        {branchOptions.map((branch) => (
          <Pressable key={branch.id || 'all'} onPress={() => onSelectBranch(branch.id)} style={[screenStyles.option, (selectedBranchId || '') === branch.id && screenStyles.optionSelected]}>
            <Text style={[screenStyles.optionText, (selectedBranchId || '') === branch.id && screenStyles.optionTextSelected]}>{branch.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>

    <View style={screenStyles.actionRow}>
      <Pressable onPress={() => setCompareEnabled((enabled) => !enabled)} style={[screenStyles.actionButton, compareEnabled && screenStyles.actionButtonActive]}>
        <Text style={[screenStyles.actionText, compareEnabled && screenStyles.actionTextActive]}>{compareEnabled ? 'Hide comparison' : 'Compare months'}</Text>
      </Pressable>
      <Pressable disabled={!report} onPress={exportReport} style={[screenStyles.actionButton, !report && screenStyles.disabled]}>
        <Text style={screenStyles.actionText}>Export Excel CSV</Text>
      </Pressable>
    </View>
    {compareEnabled && <View style={screenStyles.card}>
      <Text style={screenStyles.cardTitle}>Month comparison</Text>
      <View style={screenStyles.inputRow}>
        <View style={screenStyles.inputGroup}><Text style={screenStyles.fieldLabel}>Month A · current month</Text><TextInput value={monthA} onChangeText={setMonthA} placeholder="YYYY-MM" accessibilityLabel="Comparison month A" style={screenStyles.input} /></View>
        <View style={screenStyles.inputGroup}><Text style={screenStyles.fieldLabel}>Month B · previous month</Text><TextInput value={monthB} onChangeText={setMonthB} placeholder="YYYY-MM" accessibilityLabel="Comparison month B" style={screenStyles.input} /></View>
      </View>
    </View>}

    {error ? <View accessibilityRole="alert" style={screenStyles.errorBox}>
      <Text style={screenStyles.errorText}>{error}</Text>
      <Pressable onPress={() => setRetryCount((count) => count + 1)} style={screenStyles.retryButton}><Text style={screenStyles.retryText}>Try again</Text></Pressable>
    </View> : null}
    {exportError ? <Text accessibilityRole="alert" style={screenStyles.errorText}>{exportError}</Text> : null}
    {loading && <View style={screenStyles.loading}><ActivityIndicator color="#b4501f" /><Text style={screenStyles.muted}>Loading analytics…</Text></View>}

    {report && <>
      <View style={screenStyles.metrics}>
        <MetricCard title="Total sales" value={money(report.sales)} note={`${formatChange(change(report.sales, previous?.sales))} vs previous period`} />
        <MetricCard title="Orders" value={String(report.orders)} note={`${formatChange(change(report.orders, previous?.orders))} vs previous period`} />
        <MetricCard title="Average order value" value={money(report.averageOrder)} note="For the selected period" />
        <MetricCard title="Peak hour" value={report.peakHour?.label || '—'} note={report.peakHour ? `${report.peakHour.orders} orders` : 'No orders in this period'} />
      </View>
      {!report.hasData && <View style={screenStyles.empty}><Text style={screenStyles.emptyText}>No sales data for this period.</Text></View>}
      <View style={screenStyles.card}>
        <Text style={screenStyles.cardTitle}>Orders by hour</Text>
        <Text style={screenStyles.muted}>Order count by hour in Philippine time</Text>
        <HourlyChart data={report.ordersByHour} />
      </View>
      <View style={screenStyles.card}>
        <Text style={screenStyles.cardTitle}>Best sellers</Text>
        {report.bestSellers.length ? report.bestSellers.map((item, index) => <View key={item.name} style={screenStyles.listRow}>
          <Text style={screenStyles.rank}>{index + 1}</Text><Text style={screenStyles.itemName}>{item.name}</Text><Text style={screenStyles.itemValue}>{item.units} units</Text>
        </View>) : <Text style={screenStyles.muted}>No items sold in this period.</Text>}
      </View>
      <View style={screenStyles.card}>
        <Text style={screenStyles.cardTitle}>Low stock</Text>
        {report.lowStock.length ? report.lowStock.map((item) => <View key={item.id} style={screenStyles.listRow}>
          <View style={[screenStyles.stockDot, item.severity === 'critical' ? screenStyles.criticalDot : screenStyles.lowDot]} />
          <Text style={screenStyles.itemName}>{item.name}{item.branchId ? ` · ${branches.find((branch) => branch.id === item.branchId)?.name || 'Branch'}` : ''}</Text>
          <Text style={[screenStyles.itemValue, item.severity === 'critical' ? screenStyles.criticalText : screenStyles.lowText]}>{item.quantity} {item.unit || 'units'} / {item.reorderLevel}</Text>
        </View>) : <Text style={screenStyles.muted}>No items are at or below their reorder level.</Text>}
        {report.lowStock.length > 0 && <Text style={screenStyles.legend}>Red: critical · Amber: low</Text>}
      </View>
      {compareEnabled && compareReports && <MonthComparison monthA={monthA} monthB={monthB} reportA={compareReports.a} reportB={compareReports.b} />}
    </>}
  </View>;
}

function MetricCard({ title, value, note }) {
  return <View style={screenStyles.metricCard}>
    <Text style={screenStyles.metricLabel}>{title}</Text>
    <Text style={screenStyles.metricValue}>{value}</Text>
    <Text style={screenStyles.metricNote}>{note}</Text>
  </View>;
}

function HourlyChart({ data }) {
  const maximum = Math.max(1, ...data.map((item) => item.orders));
  return <View style={screenStyles.chart}>
    <Svg width="100%" height={190} viewBox="0 0 720 190" preserveAspectRatio="none">
      {data.map((item) => {
        const x = 10 + item.hour * 29;
        const height = item.orders / maximum * 128;
        return <React.Fragment key={item.hour}>
          <Rect x={x} y={148 - height} width={19} height={height} rx={4} fill="#d2693a" />
          {item.hour % 3 === 0 && <SvgText x={x + 9} y={170} textAnchor="middle" fill="#6f6259" fontSize="10">{String(item.hour).padStart(2, '0')}</SvgText>}
        </React.Fragment>;
      })}
    </Svg>
  </View>;
}

function MonthComparison({ monthA, monthB, reportA, reportB }) {
  const metrics = [
    ['Total sales', 'sales', money],
    ['Orders', 'orders', (value) => String(value)],
    ['Average order value', 'averageOrder', money],
    ['Peak hour orders', 'peakHour', (value) => value?.label ? `${value.label} · ${value.orders}` : '—'],
  ];
  const comparable = [
    ['Total sales', 'sales'],
    ['Orders', 'orders'],
    ['Average order value', 'averageOrder'],
    ['Peak hour orders', 'peakHour.orders'],
  ];
  const valueAt = (report, path) => path.split('.').reduce((value, part) => value?.[part], report) || 0;
  const weekSales = (report) => {
    const weeks = Array(5).fill(0);
    for (const day of report.dailySales) {
      const dayNumber = Number(day.date.slice(-2));
      weeks[Math.min(4, Math.floor((dayNumber - 1) / 7))] += day.sales;
    }
    return weeks;
  };
  const weeksA = weekSales(reportA);
  const weeksB = weekSales(reportB);
  const sellerUnitsA = new Map(reportA.bestSellers.map((item) => [item.name, item.units]));
  const sellerUnitsB = new Map(reportB.bestSellers.map((item) => [item.name, item.units]));
  const sellerDifferences = [...new Set([...sellerUnitsA.keys(), ...sellerUnitsB.keys()])]
    .map((name) => ({ name, ...change(sellerUnitsA.get(name) || 0, sellerUnitsB.get(name) || 0) }));
  const maxSales = Math.max(1, ...weeksA, ...weeksB);
  return <View style={screenStyles.card}>
    <Text style={screenStyles.cardTitle}>Month comparison</Text>
    <View style={screenStyles.comparisonColumns}>
      {[[monthA, reportA], [monthB, reportB]].map(([month, report]) => <View key={month} style={screenStyles.monthColumn}>
        <Text style={screenStyles.monthHeading}>{month}</Text>
        {!report.hasData && <Text style={screenStyles.emptyMonth}>No data for this month</Text>}
        {metrics.map(([label, key, format]) => <View key={label} style={screenStyles.monthMetric}>
          <Text style={screenStyles.muted}>{label}</Text>
          <Text style={screenStyles.monthValue}>{format(key === 'peakHour' ? report.peakHour : report[key])}</Text>
        </View>)}
        <Text style={screenStyles.fieldLabel}>Top 5 best sellers</Text>
        {report.bestSellers.length ? report.bestSellers.map((item, index) => <Text key={item.name} style={screenStyles.sellerLine}>{index + 1}. {item.name} · {item.units} units</Text>) : <Text style={screenStyles.muted}>No items sold</Text>}
      </View>)}
    </View>
    <Text style={screenStyles.cardTitle}>Difference · {monthA} vs {monthB}</Text>
    {comparable.map(([label, path]) => {
      const delta = change(valueAt(reportA, path), valueAt(reportB, path));
      const directionStyle = delta.amount >= 0 ? screenStyles.increase : screenStyles.decrease;
      const amount = path === 'sales' || path === 'averageOrder' ? money(Math.abs(delta.amount)) : String(Math.abs(delta.amount));
      return <View key={label} style={screenStyles.deltaRow}>
        <Text style={screenStyles.itemName}>{label}</Text>
        <Text style={[screenStyles.deltaValue, directionStyle]}>{delta.amount > 0 ? '+' : delta.amount < 0 ? '−' : ''}{amount} · {formatChange(delta)}</Text>
      </View>;
    })}
    {sellerDifferences.length > 0 && <>
      <Text style={screenStyles.cardTitle}>Best seller unit differences</Text>
      {sellerDifferences.map((seller) => <View key={seller.name} style={screenStyles.deltaRow}>
        <Text style={screenStyles.itemName}>{seller.name}</Text>
        <Text style={[screenStyles.deltaValue, seller.amount >= 0 ? screenStyles.increase : screenStyles.decrease]}>
          {seller.amount > 0 ? '+' : seller.amount < 0 ? '−' : ''}{Math.abs(seller.amount)} units · {formatChange(seller)}
        </Text>
      </View>)}
    </>}
    <Text style={screenStyles.cardTitle}>Weekly sales</Text>
    <Text style={screenStyles.muted}>Grouped daily sales for both selected months</Text>
    <View style={screenStyles.chart}>
      <Svg width="100%" height={190} viewBox="0 0 720 190" preserveAspectRatio="none">
        {Array.from({ length: 5 }, (_, week) => {
          const x = 45 + week * 132;
          const heightA = weeksA[week] / maxSales * 126;
          const heightB = weeksB[week] / maxSales * 126;
          return <React.Fragment key={week}>
            <Rect x={x} y={148 - heightA} width={42} height={heightA} rx={4} fill="#d2693a" />
            <Rect x={x + 48} y={148 - heightB} width={42} height={heightB} rx={4} fill="#5f7350" />
            <SvgText x={x + 45} y={170} textAnchor="middle" fill="#6f6259" fontSize="11">{`Week ${week + 1}`}</SvgText>
          </React.Fragment>;
        })}
      </Svg>
      <View style={screenStyles.chartLegend}><Text style={screenStyles.legend}>■ {monthA}</Text><Text style={screenStyles.legend}>■ {monthB}</Text></View>
    </View>
  </View>;
}

const screenStyles = StyleSheet.create({
  page: { width: '100%', maxWidth: 1440 },
  header: { marginBottom: 20 },
  eyebrow: { color: '#b4501f', fontSize: 10.5, fontWeight: '700', letterSpacing: 1.8, textTransform: 'uppercase' },
  title: { color: '#2a1c16', fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }), fontSize: 34, lineHeight: 40, marginTop: 8, marginBottom: 6 },
  subtitle: { color: '#6f6259', fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: 'rgba(255,255,255,0.76)', borderColor: '#ece2d6', borderWidth: 1, borderRadius: 20, padding: 18, marginBottom: 14, shadowColor: '#3b2a22', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  cardTitle: { color: '#2a1c16', fontSize: 14.5, fontWeight: '700', marginBottom: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  option: { borderWidth: 1, borderColor: '#ece2d6', backgroundColor: '#fff', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 999 },
  optionSelected: { backgroundColor: '#fbece3', borderColor: '#d2693a' },
  optionText: { color: '#6f6259', fontSize: 12 },
  optionTextSelected: { color: '#b4501f', fontWeight: '700' },
  inputRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  inputGroup: { flexGrow: 1, flexBasis: 180 },
  input: { flexGrow: 1, minWidth: 130, minHeight: 46, borderWidth: 1, borderColor: '#dccfbf', borderRadius: 12, paddingHorizontal: 12, color: '#2a1c16', backgroundColor: '#fff', fontSize: 13 },
  muted: { color: '#82766e', fontSize: 12, lineHeight: 18, marginTop: 3 },
  fieldLabel: { color: '#6f6259', fontSize: 11, fontWeight: '700', marginTop: 12 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  actionButton: { borderWidth: 1, borderColor: '#dccfbf', backgroundColor: '#fff', paddingVertical: 11, paddingHorizontal: 16, borderRadius: 999 },
  actionButtonActive: { backgroundColor: '#2a1c16', borderColor: '#2a1c16' },
  actionText: { color: '#2a1c16', fontSize: 12, fontWeight: '700' },
  actionTextActive: { color: '#fff' },
  disabled: { opacity: 0.45 },
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 18 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 14 },
  metricCard: { flexGrow: 1, flexBasis: 190, minHeight: 120, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.76)', borderColor: '#ece2d6', borderWidth: 1 },
  metricLabel: { color: '#82766e', fontSize: 11, fontWeight: '600' },
  metricValue: { color: '#2a1c16', fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }), fontSize: 25, marginTop: 12 },
  metricNote: { color: '#5f7350', fontSize: 11, marginTop: 7 },
  chart: { marginTop: 8, width: '100%', overflow: 'hidden' },
  empty: { backgroundColor: '#fff8f1', borderColor: '#f1d5bc', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  emptyText: { color: '#8e552b', fontSize: 13, fontWeight: '600' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1e9df' },
  rank: { color: '#b4501f', width: 22, fontSize: 13, fontWeight: '700' },
  itemName: { flex: 1, color: '#2a1c16', fontSize: 13 },
  itemValue: { color: '#3b2a22', fontSize: 12, fontWeight: '600' },
  stockDot: { width: 9, height: 9, borderRadius: 5 },
  criticalDot: { backgroundColor: '#b8402f' },
  lowDot: { backgroundColor: '#d69a36' },
  criticalText: { color: '#b8402f' },
  lowText: { color: '#a46b1d' },
  legend: { color: '#82766e', fontSize: 11, marginTop: 10 },
  errorBox: { borderRadius: 14, padding: 14, marginBottom: 14, backgroundColor: '#fff4f2', borderWidth: 1, borderColor: '#e6b3a8' },
  errorText: { color: '#b8402f', fontSize: 12 },
  retryButton: { alignSelf: 'flex-start', marginTop: 9, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#b8402f' },
  retryText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  comparisonColumns: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginVertical: 12 },
  monthColumn: { flexGrow: 1, flexBasis: 260, padding: 14, borderRadius: 16, backgroundColor: '#f8f3ec', borderWidth: 1, borderColor: '#ece2d6' },
  monthHeading: { color: '#2a1c16', fontSize: 17, fontWeight: '700', marginBottom: 8 },
  emptyMonth: { color: '#a46b1d', fontSize: 12, marginBottom: 8 },
  monthMetric: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#ece2d6' },
  monthValue: { color: '#2a1c16', fontSize: 12, fontWeight: '700', textAlign: 'right' },
  sellerLine: { color: '#3b2a22', fontSize: 12, paddingVertical: 4 },
  deltaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f1e9df' },
  deltaValue: { fontSize: 12, fontWeight: '700', textAlign: 'right' },
  increase: { color: '#4d7041' },
  decrease: { color: '#b8402f' },
  chartLegend: { flexDirection: 'row', gap: 16 },
});

export default Analytics;

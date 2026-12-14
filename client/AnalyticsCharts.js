import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

const colors = {
  blue: '#2d80db',
  blueLight: '#eaf3fc',
  red: '#e13d42',
  amber: '#ffb21a',
  text: '#30251f',
  muted: '#82766e',
  grid: '#e8e2dc',
  track: '#eee9e4',
};

const money = (value) => `₱${Number(value || 0).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
const tooltipMoney = (value) => `₱${Number(value || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function ChartCard({ title, subtitle, children, onTouchStart }) {
  return <View onTouchStart={onTouchStart} style={styles.card}>
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
    {children}
  </View>;
}

function EmptyChart({ children }) {
  return <Text style={styles.empty}>{children}</Text>;
}

function SalesTrendChart({ data = [], subtitle, emptyText = 'No sales recorded in this period.' }) {
  const [selectedIndex, setSelectedIndex] = useState(null);
  const sales = data.map((item) => Number(item.sales) || 0);
  const maxSales = Math.max(1, ...sales);
  const chartWidth = Math.max(360, Math.min(1150, data.length * 52 + 54));
  const chartHeight = 208;
  const plotTop = 18;
  const plotBottom = 158;
  const plotHeight = plotBottom - plotTop;
  const plotWidth = chartWidth - 62;
  const xFor = (index) => 48 + (data.length > 1 ? index * plotWidth / (data.length - 1) : 0);
  const labelStep = Math.max(1, Math.ceil(data.length / 12));
  const weekendWidth = Math.min(34, data.length > 1 ? plotWidth / (data.length - 1) * 0.7 : 20);
  const yFor = (value) => plotBottom - (value / maxSales) * plotHeight;
  const points = data.map((item, index) => `${xFor(index)},${yFor(Number(item.sales) || 0)}`);
  const dateLabel = (value) => new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${value}T00:00:00Z`));
  const fullDateLabel = (value) => new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${value}T00:00:00Z`));
  const tickValues = [maxSales, maxSales / 2, 0];
  const tooltipWidth = 148;
  const tooltipHeight = 44;
  const selectedPoint = selectedIndex === null ? null : data[selectedIndex];
  const selectedX = selectedIndex === null ? 0 : xFor(selectedIndex);
  const selectedY = selectedPoint ? yFor(Number(selectedPoint.sales) || 0) : 0;
  const tooltipX = Math.max(42, Math.min(chartWidth - tooltipWidth - 4, selectedX - tooltipWidth / 2));
  const tooltipY = selectedY < plotTop + tooltipHeight + 10
    ? Math.min(chartHeight - tooltipHeight - 4, selectedY + 10)
    : selectedY - tooltipHeight - 10;
  return <ChartCard
    title="Sales trend"
    subtitle={subtitle || 'Daily sales · selected period · Philippine pesos (₱)'}
    onTouchStart={() => setSelectedIndex(null)}
  >
    {!data.some((item) => Number(item.sales) > 0)
      ? <EmptyChart>{emptyText}</EmptyChart>
      : <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scrollChart}>
        <View style={[styles.svgChartArea, { width: chartWidth, height: chartHeight }]}>
          <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
            {tickValues.map((value, index) => {
              const y = plotTop + index * (plotHeight / 2);
              return <React.Fragment key={index}>
                <Line x1={42} y1={y} x2={chartWidth - 8} y2={y} stroke={colors.grid} strokeWidth={1} />
                <SvgText x={36} y={y + 4} textAnchor="end" fill={colors.muted} fontSize={10}>{money(value)}</SvgText>
              </React.Fragment>;
            })}
            {data.map((item, index) => {
              const weekday = new Date(`${item.date}T00:00:00Z`).getUTCDay();
              const weekend = weekday === 0 || weekday === 6;
              const x = xFor(index);
              return <React.Fragment key={item.date}>
                {weekend && <Rect x={x - weekendWidth / 2} y={plotTop} width={weekendWidth} height={plotHeight} fill={colors.blueLight} />}
                {(index % labelStep === 0 || index === data.length - 1) && <SvgText x={x} y={184} textAnchor="middle" fill={weekend ? colors.blue : colors.muted} fontSize={10}>{dateLabel(item.date)}</SvgText>}
              </React.Fragment>;
            })}
            <Path d={`M ${points.join(' L ')}`} fill="none" stroke={colors.blue} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
            {data.map((item, index) => {
              const weekday = new Date(`${item.date}T00:00:00Z`).getUTCDay();
              const weekend = weekday === 0 || weekday === 6;
              const value = Number(item.sales) || 0;
              return <Circle key={`${item.date}-point`} cx={xFor(index)} cy={yFor(value)} r={4} fill={weekend ? colors.amber : colors.blue} />;
            })}
            {selectedPoint && <>
              <Rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx={7} fill={colors.text} pointerEvents="none" />
              <SvgText x={tooltipX + 9} y={tooltipY + 17} fill="#ffffff" fontSize={10} pointerEvents="none">{fullDateLabel(selectedPoint.date)}</SvgText>
              <SvgText x={tooltipX + 9} y={tooltipY + 34} fill="#ffffff" fontSize={12} fontWeight="700" pointerEvents="none">{tooltipMoney(selectedPoint.sales)}</SvgText>
            </>}
          </Svg>
          {data.map((item, index) => {
            const value = Number(item.sales) || 0;
            return <Pressable
              key={`${item.date}-hit`}
              accessibilityRole="button"
              accessibilityLabel={`${fullDateLabel(item.date)}: ${tooltipMoney(value)}`}
              onPress={() => setSelectedIndex(index)}
              onHoverIn={() => setSelectedIndex(index)}
              onHoverOut={() => setSelectedIndex(null)}
              style={[styles.chartHitArea, { left: xFor(index) - 12, top: yFor(value) - 12, width: 24, height: 24 }]}
            />;
          })}
        </View>
      </ScrollView>}
  </ChartCard>;
}

function OrdersByHourChart({ data = [], subtitle }) {
  const [selectedHour, setSelectedHour] = useState(null);
  const hourlyOrders = Array.from({ length: 14 }, (_, index) => {
    const hour = index + 6;
    return data.find((item) => Number(item.hour) === hour)?.orders || 0;
  });
  const maximum = Math.max(1, ...hourlyOrders.map(Number));
  const chartWidth = 14 * 42 + 36;
  const baseline = 156;
  const plotTop = 30;
  const plotHeight = 126;
  const tooltipWidth = 112;
  const tooltipHeight = 42;
  const selectedCount = selectedHour === null ? 0 : Number(hourlyOrders[selectedHour - 6]) || 0;
  const selectedBarX = selectedHour === null ? 0 : 33 + (selectedHour - 6) * 42;
  const selectedBarHeight = selectedCount / maximum * plotHeight;
  const tooltipX = Math.max(4, Math.min(chartWidth - tooltipWidth - 4, selectedBarX + 11 - tooltipWidth / 2));
  const tooltipY = selectedHour === null ? 0 : Math.max(4, baseline - selectedBarHeight - tooltipHeight - 8);
  return <ChartCard
    title="Orders by hour"
    subtitle={subtitle || 'Selected period · 6 AM–7 PM'}
    onTouchStart={() => setSelectedHour(null)}
  >
    <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scrollChart}>
      <View style={[styles.svgChartArea, { width: chartWidth, height: 192 }]}>
        <Svg width={chartWidth} height={192} viewBox={`0 0 ${chartWidth} 192`}>
        {[0, 0.5, 1].map((fraction) => {
          const y = baseline - plotHeight * fraction;
          const value = Math.round(maximum * fraction);
          return <React.Fragment key={fraction}>
            <Line x1={26} y1={y} x2={chartWidth - 4} y2={y} stroke={colors.grid} strokeWidth={1} />
            <SvgText x={22} y={y + 4} textAnchor="end" fill={colors.muted} fontSize={10}>{value}</SvgText>
          </React.Fragment>;
        })}
        {hourlyOrders.map((count, index) => {
          const x = 33 + index * 42;
          const height = count / maximum * plotHeight;
          const hour = index + 6;
          const label = hour < 12 ? `${hour}a` : hour === 12 ? '12p' : `${hour - 12}p`;
          return <React.Fragment key={hour}>
            <Rect x={x} y={baseline - height} width={22} height={height} rx={4} fill={colors.blue} pointerEvents="none" />
            <SvgText x={x + 11} y={178} textAnchor="middle" fill={colors.muted} fontSize={10}>{label}</SvgText>
          </React.Fragment>;
        })}
        {selectedHour !== null && <>
          <Rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx={7} fill={colors.text} pointerEvents="none" />
          <SvgText x={tooltipX + 8} y={tooltipY + 17} fill="#ffffff" fontSize={10} pointerEvents="none">
            {selectedHour < 12 ? `${selectedHour} AM` : selectedHour === 12 ? '12 PM' : `${selectedHour - 12} PM`}
          </SvgText>
          <SvgText x={tooltipX + 8} y={tooltipY + 34} fill="#ffffff" fontSize={12} fontWeight="700" pointerEvents="none">
            {`${selectedCount} ${selectedCount === 1 ? 'order' : 'orders'}`}
          </SvgText>
        </>}
        </Svg>
        {hourlyOrders.map((count, index) => {
          const x = 33 + index * 42;
          const height = count / maximum * plotHeight;
          const hitHeight = Math.max(24, height);
          const top = Math.max(plotTop, baseline - hitHeight);
          const hour = index + 6;
          const fullHourLabel = hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`;
          return <Pressable
            key={`${hour}-hit`}
            accessibilityRole="button"
            accessibilityLabel={`${fullHourLabel}: ${count} orders`}
            onPress={() => setSelectedHour(hour)}
            onHoverIn={() => setSelectedHour(hour)}
            onHoverOut={() => setSelectedHour(null)}
            style={[styles.chartHitArea, { left: x - 6, top, width: 34, height: hitHeight }]}
          />;
        })}
      </View>
    </ScrollView>
  </ChartCard>;
}

function BestSellersChart({ items = [], subtitle }) {
  const sellers = [...items]
    .sort((a, b) => (Number(b.units) || 0) - (Number(a.units) || 0) || a.name.localeCompare(b.name))
    .slice(0, 5);
  const maximum = Math.max(1, ...sellers.map((item) => Number(item.units) || 0));

  return <ChartCard title="Best sellers" subtitle={subtitle || 'Top 5 items · units sold in selected period'}>
    {sellers.length === 0
      ? <EmptyChart>No items sold in this period.</EmptyChart>
      : <View style={styles.rankChart}>
        {sellers.map((item) => {
          const value = Number(item.units) || 0;
          const width = Math.max(value ? 2 : 0, value / maximum * 100);
          return <View key={item.name} style={styles.barRow}>
            <Text numberOfLines={1} style={styles.itemName}>{item.name}</Text>
            <View style={styles.barArea}>
              <View style={styles.barTrack}>
                <View style={[styles.bestSellerBar, { width: `${width}%` }]} />
              </View>
              <Text style={[styles.barValue, { left: `${width}%` }]}>{value}</Text>
            </View>
          </View>;
        })}
        <View style={styles.axisRow}>
          <Text style={styles.axisLabel}>0</Text>
          <Text style={styles.axisLabel}>{Math.ceil(maximum / 2)}</Text>
          <Text style={styles.axisLabel}>{maximum}</Text>
        </View>
      </View>}
  </ChartCard>;
}

function LowStockChart({ items = [] }) {
  const [activeItemId, setActiveItemId] = useState(null);
  const lowStock = items.map((item) => {
    const quantity = Number(item.quantity) || 0;
    const reorderPoint = Number(item.reorderLevel) || 0;
    const percentage = reorderPoint > 0 ? quantity / reorderPoint * 100 : 0;
    return { ...item, quantity, reorderPoint, percentage };
  })
    .filter((item) => item.percentage < 100)
    .sort((a, b) => a.percentage - b.percentage || a.name.localeCompare(b.name));

  return <ChartCard title="Low stock" subtitle="Stock as a percentage of reorder point" onTouchStart={() => setActiveItemId(null)}>
    {lowStock.length === 0
      ? <EmptyChart>No items are below their reorder point.</EmptyChart>
      : <View style={styles.stockChart}>
        <View style={styles.stockAxisHeading}>
          <Text style={styles.stockReorderLabel}>Reorder point</Text>
        </View>
        <View style={styles.stockRows}>
          {lowStock.map((item) => {
            const critical = item.percentage < 50;
            const percent = Math.max(0, Math.min(100, item.percentage));
            const tooltipVisible = activeItemId === item.id;
            return <View key={item.id} style={styles.stockRowWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}: ${item.quantity} ${item.unit || 'units'} in stock, ${Math.floor(item.percentage)} percent of reorder point`}
                onPress={() => setActiveItemId(tooltipVisible ? null : item.id)}
                onHoverIn={() => setActiveItemId(item.id)}
                onHoverOut={() => setActiveItemId(null)}
                style={styles.stockRow}
              >
                <Text numberOfLines={1} style={styles.itemName}>{item.name}</Text>
                <View style={styles.stockPlot}>
                  <View style={styles.barTrack}>
                    <View style={[styles.stockBar, { width: `${percent}%`, backgroundColor: critical ? colors.red : colors.amber }]} />
                  </View>
                  <Text style={[styles.stockPercent, { left: `${percent}%` }]}>{Math.floor(item.percentage)}%</Text>
                </View>
              </Pressable>
              {tooltipVisible && <View style={styles.tooltip}>
                <Text style={styles.tooltipTitle}>{item.name}</Text>
                <Text style={styles.tooltipText}>{item.quantity} {item.unit || 'units'} in stock · {Math.floor(item.percentage)}% of reorder point</Text>
                <Text style={styles.tooltipText}>Reorder at {item.reorderPoint} {item.unit || 'units'}</Text>
              </View>}
            </View>;
          })}
          <View pointerEvents="none" style={styles.reorderLine} />
        </View>
        <View style={styles.stockAxis}>
          <Text style={styles.axisLabel}>0%</Text>
          <Text style={styles.axisLabel}>50%</Text>
          <Text style={styles.axisLabel}>100%</Text>
        </View>
        <View style={styles.stockLegend}>
          <View style={styles.legendItem}><View style={[styles.legendSwatch, { backgroundColor: colors.red }]} /><Text style={styles.legendText}>Critical · under 50%</Text></View>
          <View style={styles.legendItem}><View style={[styles.legendSwatch, { backgroundColor: colors.amber }]} /><Text style={styles.legendText}>Low · 50–99%</Text></View>
        </View>
      </View>}
  </ChartCard>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: 'rgba(255,255,255,0.76)', borderColor: '#ece2d6', borderWidth: 1, borderRadius: 20, padding: 18, marginBottom: 14, shadowColor: '#3b2a22', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  svgChartArea: { position: 'relative' },
  chartHitArea: { backgroundColor: 'transparent', position: 'absolute' },
  title: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginBottom: 2 },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  empty: { color: colors.muted, fontSize: 12, paddingVertical: 24, textAlign: 'center' },
  scrollChart: { marginTop: 10, width: '100%' },
  rankChart: { marginTop: 18 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38 },
  itemName: { width: 94, color: colors.text, fontSize: 11, fontWeight: '600' },
  barArea: { flex: 1, height: 24, justifyContent: 'center', marginRight: 34, position: 'relative' },
  barTrack: { backgroundColor: colors.track, borderRadius: 5, height: 18, overflow: 'hidden', width: '100%' },
  bestSellerBar: { backgroundColor: colors.blue, borderRadius: 5, height: '100%' },
  barValue: { color: colors.text, fontSize: 11, fontWeight: '700', position: 'absolute', top: 3, transform: [{ translateX: 6 }] },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: 104, marginRight: 34, marginTop: 2 },
  axisLabel: { color: colors.muted, fontSize: 10 },
  stockChart: { marginTop: 12 },
  stockAxisHeading: { height: 28, marginLeft: 104, marginRight: 34, position: 'relative' },
  stockReorderLabel: { color: colors.muted, fontSize: 10, position: 'absolute', right: -50, textAlign: 'center', width: 100 },
  stockRows: { position: 'relative' },
  stockRowWrap: { minHeight: 42, position: 'relative' },
  stockRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 42 },
  stockPlot: { flex: 1, height: 24, justifyContent: 'center', marginRight: 34, position: 'relative' },
  stockBar: { borderRadius: 5, height: '100%' },
  stockPercent: { color: colors.text, fontSize: 10, fontWeight: '700', position: 'absolute', top: 4, transform: [{ translateX: 5 }] },
  reorderLine: { borderLeftColor: '#867f78', borderLeftWidth: 1, borderStyle: 'dashed', bottom: 0, position: 'absolute', right: 34, top: 0 },
  tooltip: { alignSelf: 'flex-end', backgroundColor: '#30251f', borderRadius: 6, marginBottom: 5, marginRight: 34, paddingHorizontal: 9, paddingVertical: 6 },
  tooltipTitle: { color: '#fff', fontSize: 10, fontWeight: '700', marginBottom: 3 },
  tooltipText: { color: '#fff', fontSize: 10 },
  stockAxis: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: 104, marginRight: 34, marginTop: 4 },
  stockLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  legendSwatch: { borderRadius: 2, height: 9, width: 9 },
  legendText: { color: colors.muted, fontSize: 10 },
});

export {
  BestSellersChart,
  LowStockChart,
  OrdersByHourChart,
  SalesTrendChart,
};

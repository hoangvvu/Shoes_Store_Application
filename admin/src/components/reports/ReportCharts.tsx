import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CustomerMatrixReport,
  CustomerMatrixRow,
  EmployeeMatrixRow,
  FinancialMatrixReport,
  LocationReport,
  ProductMatrixRow,
} from '../../types/report';
import { formatNumber, formatVnd, formatVndShort } from '../../utils/format';

const QUARTER_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6'] as const;
const YEAR_COLORS = ['#64748b', '#0ea5e9', '#2563eb'] as const;
const DONUT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#94a3b8'] as const;

function shortPersonName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 2) return fullName;
  return parts.slice(-2).join(' ');
}

function shortProductName(name: string, maxLen = 16): string {
  const clean = name.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function shortProvinceName(province: string): string {
  return province
    .replace(/^TP\.\s*/i, '')
    .replace(/^Tỉnh\s*/i, '')
    .replace('Hồ Chí Minh', 'TP.HCM')
    .replace('Thừa Thiên Huế', 'Huế')
    .replace('Mua trực tiếp tại quầy', 'Tại quầy');
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

/** Tooltip tùy chỉnh hiển thị tiền VNĐ chi tiết */
function VndTooltip({
  active,
  payload,
  label,
  titleKey,
  extraLine,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  titleKey?: string;
  extraLine?: (row: Record<string, unknown>) => string | null;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload ?? {};
  const heading = (titleKey && typeof row[titleKey] === 'string' ? (row[titleKey] as string) : label) || '';
  const extra = extraLine ? extraLine(row) : null;

  return (
    <div className="recharts-custom-tip">
      <div className="recharts-custom-tip__title">{heading}</div>
      {payload.map((entry, idx) => (
        <div key={entry.dataKey || entry.name || idx} className="recharts-custom-tip__row">
          <span className="recharts-custom-tip__name">
            <span className="recharts-custom-tip__dot" style={{ background: entry.color || '#2563eb' }} />
            {entry.name}
          </span>
          <strong
            className="recharts-custom-tip__val"
            style={{ color: Number(entry.value ?? 0) < 0 ? '#dc2626' : '#0f172a' }}
          >
            {formatVnd(Number(entry.value ?? 0))}
          </strong>
        </div>
      ))}
      {extra && <div className="recharts-custom-tip__extra">{extra}</div>}
    </div>
  );
}

/* ============================================================================
 * 1. TỔNG THU CHI LỢI NHUẬN — Biểu đồ cột đứng ghép + Đường xu hướng Lợi nhuận
 * ============================================================================ */
export function FinancialComboChart({ data }: { data: FinancialMatrixReport }) {
  const columns = Array.isArray(data.columns) && data.columns.length > 0
    ? data.columns
    : ['Quý 1 (Q1)', 'Quý 2 (Q2)', 'Quý 3 (Q3)', 'Quý 4 (Q4)'];

  const getVals = (label: string) => {
    const row = data.rows.find((r) => r.label === label);
    if (!row) return columns.map(() => 0);
    if (Array.isArray(row.values) && row.values.length === columns.length) return row.values;
    return [row.q1 ?? 0, row.q2 ?? 0, row.q3 ?? 0, row.q4 ?? 0].slice(0, columns.length);
  };

  const revVals = getVals('Tổng thu');
  const expVals = getVals('Tổng chi');
  const profVals = getVals('Lợi nhuận');

  const chartData = columns.map((col, idx) => ({
    period: col
      .replace('Quý ', 'Q')
      .replace(' (Q1)', '')
      .replace(' (Q2)', '')
      .replace(' (Q3)', '')
      .replace(' (Q4)', ''),
    fullPeriod: col,
    revenue: revVals[idx] ?? 0,
    expense: expVals[idx] ?? 0,
    profit: profVals[idx] ?? 0,
  }));

  const totalRev = data.rows.find((r) => r.label === 'Tổng thu')?.total ?? 0;
  const totalExp = data.rows.find((r) => r.label === 'Tổng chi')?.total ?? 0;
  const totalProf = data.rows.find((r) => r.label === 'Lợi nhuận')?.total ?? 0;
  const marginPct = totalRev > 0 ? ((totalProf / totalRev) * 100).toFixed(1) : '0.0';

  return (
    <div className="report-panel report-panel--chart">
      <div className="report-panel__head">
        <div>
          <h4 className="report-panel__title">Biểu đồ cột ghép & Xu hướng Lợi nhuận</h4>
          <p className="report-panel__sub">
            Kỳ: <strong>{data.periodTitle}</strong> • Biên lợi nhuận:{' '}
            <strong style={{ color: totalProf >= 0 ? '#059669' : '#dc2626' }}>{marginPct}%</strong>
          </p>
        </div>
      </div>

      <div style={{ width: '100%', height: 310 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 18, right: 12, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="period" tick={{ fontSize: 11.5, fill: '#475569', fontWeight: 600 }} />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={62} />
            <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullPeriod"
                  extraLine={(r) => {
                    const rev = Number(r.revenue ?? 0);
                    const prof = Number(r.profit ?? 0);
                    return rev > 0 ? `Biên lợi nhuận: ${((prof / rev) * 100).toFixed(1)}%` : null;
                  }}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="revenue" name="Tổng thu" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="expense" name="Tổng chi" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            <Line
              type="monotone"
              dataKey="profit"
              name="Lợi nhuận"
              stroke="#10b981"
              strokeWidth={2.5}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; payload?: { profit: number }; index?: number }) => {
                const { cx = 0, cy = 0, payload, index = 0 } = props;
                const isNeg = (payload?.profit ?? 0) < 0;
                return (
                  <circle
                    key={`dot-${index}`}
                    cx={cx}
                    cy={cy}
                    r={5}
                    fill={isNeg ? '#dc2626' : '#10b981'}
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                );
              }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="chart-summary-strip">
        <span><strong style={{ color: '#2563eb' }}>Thu:</strong> {formatVnd(totalRev)}</span>
        <span><strong style={{ color: '#d97706' }}>Chi:</strong> {formatVnd(totalExp)}</span>
        <span>
          <strong style={{ color: totalProf >= 0 ? '#059669' : '#dc2626' }}>Lợi nhuận:</strong>{' '}
          {formatVnd(totalProf)}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. SẢN PHẨM — Biểu đồ cột đứng Top 5 sản phẩm (phân tầng 4 quý)
 * ============================================================================ */
export function ProductQuarterChart({
  items,
  year,
  selectedQuarter,
}: {
  items: ProductMatrixRow[];
  year: number;
  selectedQuarter: number;
}) {
  const top5 = items.slice(0, 5);

  const chartData = top5.map((p) => {
    const activeTotal =
      selectedQuarter >= 1 && selectedQuarter <= 4
        ? p[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4']
        : p.total;
    return {
      shortName: shortProductName(p.productName, 16),
      fullName: p.productName,
      q1: p.q1,
      q2: p.q2,
      q3: p.q3,
      q4: p.q4,
      activeTotal,
      total: p.total,
    };
  });

  const activeBars =
    selectedQuarter >= 1 && selectedQuarter <= 4
      ? [{ key: `q${selectedQuarter}`, name: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
      : [
          { key: 'q1', name: 'Quý 1', color: QUARTER_COLORS[0] },
          { key: 'q2', name: 'Quý 2', color: QUARTER_COLORS[1] },
          { key: 'q3', name: 'Quý 3', color: QUARTER_COLORS[2] },
          { key: 'q4', name: 'Quý 4', color: QUARTER_COLORS[3] },
        ];

  return (
    <div className="report-panel report-panel--chart">
      <div className="report-panel__head">
        <div>
          <h4 className="report-panel__title">Biểu đồ cột Top 5 sản phẩm — Năm {year}</h4>
          <p className="report-panel__sub">
            {selectedQuarter === 0
              ? 'Cơ cấu thành tiền bán ra của 5 sản phẩm dẫn đầu qua 4 quý (Q1–Q4)'
              : `Xếp hạng thành tiền 5 sản phẩm dẫn đầu trong Quý ${selectedQuarter} / ${year}`}
          </p>
        </div>
      </div>

      <div style={{ width: '100%', height: 335 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 22, right: 12, left: 4, bottom: 42 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              angle={-18}
              textAnchor="end"
              height={52}
              tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng cả năm: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {activeBars.map((b, idx) => (
              <Bar
                key={b.key}
                dataKey={b.key}
                name={b.name}
                stackId="prod"
                fill={b.color}
                maxBarSize={44}
                radius={idx === activeBars.length - 1 ? [5, 5, 0, 0] : [0, 0, 0, 0]}
                isAnimationActive={false}
              >
                {idx === activeBars.length - 1 && (
                  <LabelList
                    dataKey="activeTotal"
                    position="top"
                    formatter={(v: unknown) => formatVndShort(Number(v ?? 0))}
                    style={{ fontSize: 10.5, fontWeight: 700, fill: '#1e293b' }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. NHÂN VIÊN — Biểu đồ cột đứng Top 5 nhân viên (phân tầng 4 quý)
 * ============================================================================ */
export function EmployeeQuarterChart({
  items,
  year,
  selectedQuarter,
}: {
  items: EmployeeMatrixRow[];
  year: number;
  selectedQuarter: number;
}) {
  const top5 = items.slice(0, 5);

  const chartData = top5.map((e) => {
    const activeTotal =
      selectedQuarter >= 1 && selectedQuarter <= 4
        ? e[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4']
        : e.total;
    return {
      shortName: shortPersonName(e.fullName),
      fullName: `${e.fullName} (#${e.employeeId})`,
      q1: e.q1,
      q2: e.q2,
      q3: e.q3,
      q4: e.q4,
      activeTotal,
      total: e.total,
    };
  });

  const activeBars =
    selectedQuarter >= 1 && selectedQuarter <= 4
      ? [{ key: `q${selectedQuarter}`, name: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
      : [
          { key: 'q1', name: 'Quý 1', color: QUARTER_COLORS[0] },
          { key: 'q2', name: 'Quý 2', color: QUARTER_COLORS[1] },
          { key: 'q3', name: 'Quý 3', color: QUARTER_COLORS[2] },
          { key: 'q4', name: 'Quý 4', color: QUARTER_COLORS[3] },
        ];

  return (
    <div className="report-panel report-panel--chart">
      <div className="report-panel__head">
        <div>
          <h4 className="report-panel__title">Biểu đồ cột Top 5 nhân viên — Năm {year}</h4>
          <p className="report-panel__sub">
            {selectedQuarter === 0
              ? 'Doanh số hóa đơn của 5 nhân viên dẫn đầu phân bổ theo 4 quý'
              : `Xếp hạng doanh số 5 nhân viên dẫn đầu trong Quý ${selectedQuarter} / ${year}`}
          </p>
        </div>
      </div>

      <div style={{ width: '100%', height: 330 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 22, right: 12, left: 4, bottom: 26 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              angle={-12}
              textAnchor="end"
              height={38}
              tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng năm ${year}: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {activeBars.map((b, idx) => (
              <Bar
                key={b.key}
                dataKey={b.key}
                name={b.name}
                stackId="emp"
                fill={b.color}
                maxBarSize={44}
                radius={idx === activeBars.length - 1 ? [5, 5, 0, 0] : [0, 0, 0, 0]}
                isAnimationActive={false}
              >
                {idx === activeBars.length - 1 && (
                  <LabelList
                    dataKey="activeTotal"
                    position="top"
                    formatter={(v: unknown) => formatVndShort(Number(v ?? 0))}
                    style={{ fontSize: 10.5, fontWeight: 700, fill: '#1e293b' }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. KHÁCH HÀNG — Biểu đồ cột đứng nhóm 3 năm (Top 5 khách hàng)
 * ============================================================================ */
export function CustomerYearsChart({
  report,
  items,
}: {
  report: CustomerMatrixReport;
  items: CustomerMatrixRow[];
}) {
  const top5 = items.slice(0, 5);
  const years = report.years;

  const chartData = top5.map((c) => {
    const obj: Record<string, string | number> = {
      shortName: shortPersonName(c.fullName),
      fullName: c.phone ? `${c.fullName} (${c.phone})` : c.fullName,
      total: c.total,
    };
    years.forEach((y) => {
      obj[`y${y}`] = c.years[String(y)] ?? 0;
    });
    return obj;
  });

  return (
    <div className="report-panel report-panel--chart">
      <div className="report-panel__head">
        <div>
          <h4 className="report-panel__title">Biểu đồ cột Top 5 khách hàng ({years.join(' – ')})</h4>
          <p className="report-panel__sub">
            So sánh trực tiếp mức chi tiêu từng năm của 5 khách hàng mua nhiều nhất
          </p>
        </div>
      </div>

      <div style={{ width: '100%', height: 330 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 18, right: 10, left: 4, bottom: 26 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              angle={-12}
              textAnchor="end"
              height={38}
              tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng 3 năm: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {years.map((y, idx) => (
              <Bar
                key={y}
                dataKey={`y${y}`}
                name={`Năm ${y}`}
                fill={YEAR_COLORS[idx] ?? QUARTER_COLORS[idx]}
                maxBarSize={20}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. ĐỊA ĐIỂM — Donut tỷ trọng thị phần + Biểu đồ cột đứng Top 5 tỉnh/thành
 * ============================================================================ */
export function LocationCharts({ items }: { items: LocationReport[] }) {
  const top5 = items.slice(0, 5);
  const totalRev = items.reduce((s, x) => s + x.revenue, 0);
  const restRev = items.slice(5).reduce((s, x) => s + x.revenue, 0);

  const pieData = [
    ...top5.map((x, idx) => ({
      name: shortProvinceName(x.province),
      fullName: x.province,
      value: x.revenue,
      pct: x.percentage,
      color: DONUT_COLORS[idx],
    })),
    ...(restRev > 0
      ? [
          {
            name: 'Các tỉnh khác',
            fullName: 'Các tỉnh/thành còn lại',
            value: restRev,
            pct: totalRev > 0 ? Math.round((restRev / totalRev) * 1000) / 10 : 0,
            color: DONUT_COLORS[5],
          },
        ]
      : []),
  ];

  const barData = top5.map((l, idx) => ({
    shortName: shortProvinceName(l.province),
    fullName: l.province,
    revenue: l.revenue,
    orders: l.orders,
    percentage: l.percentage,
    isTop3: idx < 3,
  }));

  return (
    <div className="report-panel report-panel--chart">
      <div className="report-panel__head">
        <div>
          <h4 className="report-panel__title">Biểu đồ Thị phần & Top 5 địa điểm</h4>
          <p className="report-panel__sub">Cơ cấu tỷ trọng khu vực và xếp hạng doanh thu 5 tỉnh/thành dẫn đầu</p>
        </div>
      </div>

      <div className="location-donut-row">
        <div style={{ width: 155, height: 155, position: 'relative', flexShrink: 0 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={44}
                outerRadius={68}
                paddingAngle={2}
                isAnimationActive={false}
              >
                {pieData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                content={
                  <VndTooltip
                    titleKey="fullName"
                    extraLine={(r) => `Tỷ trọng: ${r.pct ?? 0}%`}
                  />
                }
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-center-label">
            <span>Tổng thu</span>
            <strong>{formatVndShort(totalRev)}</strong>
          </div>
        </div>

        <div className="donut-legend-list">
          {pieData.map((s) => (
            <div key={s.name} className="donut-legend-item">
              <span className="donut-legend-item__left">
                <span className="chart-legend__dot" style={{ background: s.color, borderRadius: '50%' }} />
                {s.name}
              </span>
              <strong>{s.pct}%</strong>
            </div>
          ))}
        </div>
      </div>

      <div style={{ width: '100%', height: 235, marginTop: 8 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={barData} margin={{ top: 20, right: 8, left: 4, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              angle={-10}
              textAnchor="end"
              height={32}
              tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 10.5, fill: '#64748b' }} width={56} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Số đơn: ${formatNumber(Number(r.orders ?? 0))} đơn • Tỷ trọng: ${r.percentage ?? 0}%`}
                />
              }
            />
            <Bar dataKey="revenue" name="Doanh thu" maxBarSize={42} radius={[5, 5, 0, 0]} isAnimationActive={false}>
              {barData.map((entry) => (
                <Cell key={entry.fullName} fill={entry.isTop3 ? '#2563eb' : '#60a5fa'} />
              ))}
              <LabelList
                dataKey="revenue"
                position="top"
                formatter={(v: unknown) => formatVndShort(Number(v ?? 0))}
                style={{ fontSize: 10, fontWeight: 700, fill: '#1e293b' }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

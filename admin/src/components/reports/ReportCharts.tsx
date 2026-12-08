import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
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

function shortPersonName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 2) return fullName;
  return parts.slice(-2).join(' ');
}

/** Tách tên sản phẩm thành nhiều dòng (theo từ), tối đa maxLines dòng, mỗi dòng tối đa maxChars ký tự. */
function wrapProductName(name: string, maxChars = 12, maxLines = 3): string[] {
  const words = name.trim().split(/\s+/).flatMap((w) => {
    const parts: string[] = [];
    for (let i = 0; i < w.length; i += maxChars) parts.push(w.slice(i, i + maxChars));
    return parts;
  });
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= maxChars) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const last = kept[maxLines - 1];
    kept[maxLines - 1] = `${last.slice(0, Math.max(0, maxChars - 1))}…`;
    return kept;
  }
  return lines;
}

/** Tick trục X: chữ thẳng, xuống dòng, canh giữa dưới mỗi cột. */
function WrappedProductTick(props: {
  x?: number;
  y?: number;
  payload?: { value: string };
}) {
  const { x = 0, y = 0, payload } = props;
  const lines = wrapProductName(String(payload?.value ?? ''));
  return (
    <g transform={`translate(${x},${y})`}>
      {lines.map((line, i) => (
        <text
          key={i}
          x={0}
          y={0}
          dy={14 + i * 13}
          textAnchor="middle"
          fill="#334155"
          fontSize={11}
          fontWeight={600}
        >
          {line}
        </text>
      ))}
    </g>
  );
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

/** Tiêu đề gọn kiểu báo cáo hiện đại: biểu tượng + tên + kỳ ngắn gọn */
function ChartHeader({ title, period }: { title: string; period: string }) {
  return (
    <div className="report-card-title">
      <span className="report-card-title__mark" aria-hidden>S</span>
      <div>
        <h4 className="report-panel__title">{title}</h4>
        <div className="report-card-title__period">{period}</div>
      </div>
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

  const chartData = columns.map((col, idx) => {
    let shortCol = col
      .replace('Quý ', 'Q')
      .replace(' (Q1)', '')
      .replace(' (Q2)', '')
      .replace(' (Q3)', '')
      .replace(' (Q4)', '');
    const mMatch = shortCol.match(/^Tháng\s+(\d{1,2})\/(\d{4})$/);
    if (mMatch) {
      shortCol = columns.length >= 6 ? `T${mMatch[1]}/${mMatch[2].slice(2)}` : `T${mMatch[1]}/${mMatch[2]}`;
    } else if (shortCol.startsWith('Tuần ')) {
      shortCol = shortCol.split(' (')[0];
    }
    return {
      period: shortCol,
      fullPeriod: col,
      revenue: revVals[idx] ?? 0,
      expense: expVals[idx] ?? 0,
      profit: profVals[idx] ?? 0,
    };
  });

  return (
    <div className="report-panel report-panel--chart">
      <ChartHeader title="Tổng thu – chi – lợi nhuận" period={data.periodTitle} />

      <div className="report-chart-box" style={{ width: '100%', height: 300 }}>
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
    </div>
  );
}

/* ============================================================================
 * 2. SẢN PHẨM — Biểu đồ cột đứng Top 5 sản phẩm
 * ============================================================================ */
export function ProductQuarterChart({
  items,
  year,
  selectedQuarter,
  periodLabel,
  threeYears,
}: {
  items: ProductMatrixRow[];
  year: number;
  selectedQuarter: number;
  periodLabel?: string;
  threeYears?: number[];
}) {
  const top5 = items.slice(0, 5);
  const is3Years = Boolean(threeYears && threeYears.length > 0);
  const isCustomPeriod = Boolean(periodLabel) && !is3Years;

  const chartData = top5.map((p) => {
    const activeTotal = isCustomPeriod || is3Years
      ? p.total
      : selectedQuarter >= 1 && selectedQuarter <= 4
        ? p[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4']
        : p.total;
    const obj: Record<string, string | number> = {
      shortName: shortProductName(p.productName, 16),
      fullName: p.productName,
      q1: p.q1,
      q2: p.q2,
      q3: p.q3,
      q4: p.q4,
      activeTotal,
      total: p.total,
    };
    if (threeYears) {
      threeYears.forEach((y) => {
        obj[`y${y}`] = p.years?.[String(y)] ?? 0;
      });
    }
    return obj;
  });

  const activeBars = isCustomPeriod
    ? [{ key: 'total', name: periodLabel!, color: '#2563eb' }]
    : selectedQuarter >= 1 && selectedQuarter <= 4
      ? [{ key: `q${selectedQuarter}`, name: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
      : [
          { key: 'q1', name: 'Quý 1', color: QUARTER_COLORS[0] },
          { key: 'q2', name: 'Quý 2', color: QUARTER_COLORS[1] },
          { key: 'q3', name: 'Quý 3', color: QUARTER_COLORS[2] },
          { key: 'q4', name: 'Quý 4', color: QUARTER_COLORS[3] },
        ];

  const periodText = is3Years
    ? `${threeYears![0]} – ${threeYears![threeYears!.length - 1]}`
    : periodLabel || (selectedQuarter > 0 ? `Quý ${selectedQuarter} / ${year}` : `Năm ${year}`);

  return (
    <div className="report-panel report-panel--chart">
      <ChartHeader title="Doanh thu Top 5 sản phẩm" period={periodText} />

      <div className="report-chart-box" style={{ width: '100%', height: 315 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 22, right: 12, left: 4, bottom: 8 }} barCategoryGap="28%">
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="fullName"
              interval={0}
              height={62}
              tickLine={false}
              tick={<WrappedProductTick />}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {is3Years ? (
              threeYears!.map((y, idx) => (
                <Bar
                  key={y}
                  dataKey={`y${y}`}
                  name={`Năm ${y}`}
                  fill={YEAR_COLORS[idx] ?? QUARTER_COLORS[idx]}
                  maxBarSize={20}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              ))
            ) : (
              activeBars.map((b, idx) => (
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
              ))
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. NHÂN VIÊN — Biểu đồ cột đứng Top 5 nhân viên
 * ============================================================================ */
export function EmployeeQuarterChart({
  items,
  year,
  selectedQuarter,
  periodLabel,
  threeYears,
}: {
  items: EmployeeMatrixRow[];
  year: number;
  selectedQuarter: number;
  periodLabel?: string;
  threeYears?: number[];
}) {
  const top5 = items.slice(0, 5);
  const is3Years = Boolean(threeYears && threeYears.length > 0);
  const isCustomPeriod = Boolean(periodLabel) && !is3Years;

  const chartData = top5.map((e) => {
    const activeTotal = isCustomPeriod || is3Years
      ? e.total
      : selectedQuarter >= 1 && selectedQuarter <= 4
        ? e[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4']
        : e.total;
    const obj: Record<string, string | number> = {
      shortName: shortPersonName(e.fullName),
      fullName: `${e.fullName} (#${e.employeeId})`,
      q1: e.q1,
      q2: e.q2,
      q3: e.q3,
      q4: e.q4,
      activeTotal,
      total: e.total,
    };
    if (threeYears) {
      threeYears.forEach((y) => {
        obj[`y${y}`] = e.years?.[String(y)] ?? 0;
      });
    }
    return obj;
  });

  const activeBars = isCustomPeriod
    ? [{ key: 'total', name: periodLabel!, color: '#10b981' }]
    : selectedQuarter >= 1 && selectedQuarter <= 4
      ? [{ key: `q${selectedQuarter}`, name: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
      : [
          { key: 'q1', name: 'Quý 1', color: QUARTER_COLORS[0] },
          { key: 'q2', name: 'Quý 2', color: QUARTER_COLORS[1] },
          { key: 'q3', name: 'Quý 3', color: QUARTER_COLORS[2] },
          { key: 'q4', name: 'Quý 4', color: QUARTER_COLORS[3] },
        ];

  const periodText = is3Years
    ? `${threeYears![0]} – ${threeYears![threeYears!.length - 1]}`
    : periodLabel || (selectedQuarter > 0 ? `Quý ${selectedQuarter} / ${year}` : `Năm ${year}`);

  return (
    <div className="report-panel report-panel--chart">
      <ChartHeader title="Doanh số Top 5 nhân viên" period={periodText} />

      <div className="report-chart-box" style={{ width: '100%', height: 310 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 22, right: 12, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              height={62}
              tickLine={false}
              tick={<WrappedProductTick />}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {is3Years ? (
              threeYears!.map((y, idx) => (
                <Bar
                  key={y}
                  dataKey={`y${y}`}
                  name={`Năm ${y}`}
                  fill={YEAR_COLORS[idx] ?? QUARTER_COLORS[idx]}
                  maxBarSize={20}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              ))
            ) : (
              activeBars.map((b, idx) => (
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
              ))
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. KHÁCH HÀNG — Biểu đồ cột đứng Top 5 khách hàng
 * ============================================================================ */
export function CustomerYearsChart({
  report,
  items,
  periodLabel,
}: {
  report: CustomerMatrixReport;
  items: CustomerMatrixRow[];
  periodLabel?: string;
}) {
  const top5 = items.slice(0, 5);
  const years = report.years;
  const isCustomPeriod = Boolean(periodLabel);

  const chartData = top5.map((c) => {
    const obj: Record<string, string | number> = {
      axisName: c.fullName,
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
      <ChartHeader title="Chi tiêu Top 5 khách hàng" period={periodLabel || `${years[0]} – ${years[years.length - 1]}`} />

      <div className="report-chart-box" style={{ width: '100%', height: 310 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 20, right: 10, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="axisName"
              interval={0}
              height={62}
              tickLine={false}
              tick={<WrappedProductTick />}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Tổng: ${formatVnd(Number(r.total ?? 0))}`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {isCustomPeriod ? (
              <Bar dataKey="total" name={periodLabel} fill="#2563eb" maxBarSize={44} radius={[5, 5, 0, 0]} isAnimationActive={false}>
                <LabelList
                  dataKey="total"
                  position="top"
                  formatter={(v: unknown) => formatVndShort(Number(v ?? 0))}
                  style={{ fontSize: 10.5, fontWeight: 700, fill: '#1e293b' }}
                />
              </Bar>
            ) : (
              years.map((y, idx) => (
                <Bar
                  key={y}
                  dataKey={`y${y}`}
                  name={`Năm ${y}`}
                  fill={YEAR_COLORS[idx] ?? QUARTER_COLORS[idx]}
                  maxBarSize={20}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              ))
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. ĐỊA ĐIỂM — Biểu đồ cột đứng Top 5 tỉnh/thành
 * ============================================================================ */
export function LocationCharts({
  items,
  periodLabel,
  threeYears,
}: {
  items: LocationReport[];
  periodLabel: string;
  threeYears?: number[];
}) {
  const top5 = items.slice(0, 5);
  const is3Years = Boolean(threeYears && threeYears.length > 0);

  const barData = top5.map((l, idx) => {
    const obj: Record<string, string | number | boolean> = {
      shortName: shortProvinceName(l.province),
      fullName: l.province,
      revenue: l.revenue,
      orders: l.orders,
      percentage: l.percentage,
      isTop3: idx < 3,
    };
    if (threeYears) {
      threeYears.forEach((y) => {
        obj[`y${y}`] = l.years?.[String(y)] ?? 0;
      });
    }
    return obj;
  });

  return (
    <div className="report-panel report-panel--chart">
      <ChartHeader
        title="Doanh thu Top 5 địa điểm"
        period={is3Years ? `${threeYears![0]} – ${threeYears![threeYears!.length - 1]}` : periodLabel}
      />

      <div className="report-chart-box" style={{ width: '100%', height: 310 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={barData} margin={{ top: 22, right: 12, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              height={62}
              tickLine={false}
              tick={<WrappedProductTick />}
            />
            <YAxis tickFormatter={(v) => formatVndShort(Number(v))} tick={{ fontSize: 11, fill: '#64748b' }} width={58} />
            <Tooltip
              content={
                <VndTooltip
                  titleKey="fullName"
                  extraLine={(r) => `Số đơn: ${formatNumber(Number(r.orders ?? 0))} đơn • Tỷ trọng: ${r.percentage ?? 0}%`}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {is3Years ? (
              threeYears!.map((y, idx) => (
                <Bar
                  key={y}
                  dataKey={`y${y}`}
                  name={`Năm ${y}`}
                  fill={YEAR_COLORS[idx] ?? QUARTER_COLORS[idx]}
                  maxBarSize={20}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              ))
            ) : (
              <Bar dataKey="revenue" name="Doanh thu" maxBarSize={46} radius={[5, 5, 0, 0]} isAnimationActive={false}>
                {barData.map((entry) => (
                  <Cell key={String(entry.fullName)} fill={entry.isTop3 ? '#2563eb' : '#60a5fa'} />
                ))}
                <LabelList
                  dataKey="revenue"
                  position="top"
                  formatter={(v: unknown) => formatVndShort(Number(v ?? 0))}
                  style={{ fontSize: 10.5, fontWeight: 700, fill: '#1e293b' }}
                />
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

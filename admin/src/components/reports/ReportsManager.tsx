import { useEffect, useMemo, useState } from 'react';
import { reportService } from '../../services/report.service';
import type { EmployeeRole } from '../../types/auth';
import type {
  CustomerMatrixRow,
  EmployeeMatrixRow,
  FinancialFilterMode,
  FinancialMatrixParams,
  FinancialMatrixReport,
  LocationReport,
  ProductMatrixRow,
  ReportKey,
} from '../../types/report';
import { formatNumber, formatVnd, formatVndShort, thisMonth, ymd } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { PageHeader } from '../common/PageHeader';
import { SearchBar } from '../common/SearchBar';
import { LoadState, StatCard, Tabs, Thumb } from '../common/Widgets';
import { Pagination } from '../tables/Pagination';

const QUARTER_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6'] as const;
const YEAR_COLORS = ['#64748b', '#0ea5e9', '#2563eb'] as const;

/** Hook phân trang cho bảng thống kê — mặc định 12 dòng/trang (đảm bảo hiển thị tối thiểu Top 10+) */
function useClientPagination<T>(items: T[], defaultPageSize = 12) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  useEffect(() => {
    setPage(1);
  }, [items]);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  const paginationControl = total > 0 ? (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, flexWrap: 'wrap', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="muted small">Hiển thị:</span>
        <select
          className="select small"
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(1);
          }}
          style={{ width: 'auto', padding: '3px 8px', fontSize: 12.5 }}
        >
          <option value="10">Top 10 / trang</option>
          <option value="12">12 / trang</option>
          <option value="20">20 / trang</option>
          <option value="50">50 / trang</option>
        </select>
        <span className="muted small">
          ({(safePage - 1) * pageSize + 1} – {Math.min(safePage * pageSize, total)} / {total})
        </span>
      </div>
      {total > pageSize && (
        <Pagination page={safePage} totalPages={totalPages} total={total} onChange={setPage} />
      )}
    </div>
  ) : null;

  return {
    page: safePage,
    pageSize,
    paginatedItems,
    paginationControl,
  };
}

/** Biểu đồ cột ghép đứng cho Tab 1: Tổng thu chi lợi nhuận */
function FinancialGroupedColumnChart({ data }: { data: FinancialMatrixReport }) {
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

  const maxAbs = Math.max(
    1,
    ...revVals.map((v) => Math.abs(v)),
    ...expVals.map((v) => Math.abs(v)),
    ...profVals.map((v) => Math.abs(v)),
  );

  const totalRev = data.rows.find((r) => r.label === 'Tổng thu')?.total ?? 0;
  const totalExp = data.rows.find((r) => r.label === 'Tổng chi')?.total ?? 0;
  const totalProf = data.rows.find((r) => r.label === 'Lợi nhuận')?.total ?? 0;
  const marginPct = totalRev > 0 ? ((totalProf / totalRev) * 100).toFixed(1) : '0.0';

  const barMaxPx = 152;
  const ticks = [maxAbs, maxAbs * 0.75, maxAbs * 0.5, maxAbs * 0.25, 0];

  return (
    <div className="report-panel report-panel--chart">
      <h4 className="report-panel__title">Biểu đồ cột Thu – Chi – Lợi nhuận</h4>
      <p className="report-panel__sub">
        Kỳ: <strong>{data.periodTitle}</strong> • Biên lợi nhuận: <strong>{marginPct}%</strong>
      </p>

      <div className="chart-legend">
        <span className="chart-legend__item">
          <span className="chart-legend__dot" style={{ background: '#2563eb' }} /> Tổng thu
        </span>
        <span className="chart-legend__item">
          <span className="chart-legend__dot" style={{ background: '#f59e0b' }} /> Tổng chi
        </span>
        <span className="chart-legend__item">
          <span className="chart-legend__dot" style={{ background: '#10b981' }} /> Lợi nhuận (+)
        </span>
        {profVals.some((v) => v < 0) && (
          <span className="chart-legend__item">
            <span className="chart-legend__dot" style={{ background: '#ef4444' }} /> Thâm hụt (-)
          </span>
        )}
      </div>

      <div className="vchart-wrap">
        <div className="vchart-yaxis">
          {ticks.map((t, i) => (
            <span key={i}>{formatVndShort(t)}</span>
          ))}
        </div>

        <div className="vchart-plot">
          <div className="vchart-grid">
            {ticks.map((_, i) => (
              <div key={i} className="vchart-grid__line" />
            ))}
          </div>

          <div className="vchart-cols" style={{ gap: 14 }}>
            {columns.map((col, idx) => {
              const rev = revVals[idx] ?? 0;
              const exp = expVals[idx] ?? 0;
              const prof = profVals[idx] ?? 0;
              const revH = Math.max(4, (Math.abs(rev) / maxAbs) * barMaxPx);
              const expH = Math.max(4, (Math.abs(exp) / maxAbs) * barMaxPx);
              const profH = Math.max(4, (Math.abs(prof) / maxAbs) * barMaxPx);

              return (
                <div key={col} className="vchart-col" style={{ flex: '1 0 66px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 186 }}>
                    <div
                      title={`${col} — Tổng thu: ${formatVnd(rev)}`}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}
                    >
                      <span style={{ fontSize: 9, color: '#2563eb', fontWeight: 700 }}>{formatVndShort(rev)}</span>
                      <div style={{ width: 15, height: revH, background: '#2563eb', borderRadius: '4px 4px 0 0' }} />
                    </div>
                    <div
                      title={`${col} — Tổng chi: ${formatVnd(exp)}`}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}
                    >
                      <span style={{ fontSize: 9, color: '#d97706', fontWeight: 700 }}>{formatVndShort(exp)}</span>
                      <div style={{ width: 15, height: expH, background: '#f59e0b', borderRadius: '4px 4px 0 0' }} />
                    </div>
                    <div
                      title={`${col} — Lợi nhuận: ${formatVnd(prof)}`}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}
                    >
                      <span style={{ fontSize: 9, color: prof >= 0 ? '#059669' : '#dc2626', fontWeight: 700 }}>
                        {formatVndShort(prof)}
                      </span>
                      <div
                        style={{
                          width: 15,
                          height: profH,
                          background: prof >= 0 ? '#10b981' : '#ef4444',
                          borderRadius: '4px 4px 0 0',
                        }}
                      />
                    </div>
                  </div>
                  <span className="vchart-col__label">{col}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ marginTop: 12, padding: '10px 12px', background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ color: '#2563eb', fontWeight: 700 }}>Thu: {formatVndShort(totalRev)}</span>
          <span style={{ color: '#d97706', fontWeight: 700 }}>Chi: {formatVndShort(totalExp)}</span>
          <span style={{ color: totalProf >= 0 ? '#059669' : '#dc2626', fontWeight: 700 }}>
            Lợi nhuận: {formatVndShort(totalProf)}
          </span>
        </div>
      </div>
    </div>
  );
}

interface VerticalColumnItem {
  id: string | number;
  label: string;
  extra?: string;
  segments: { label: string; value: number; color: string }[];
  total: number;
}

/** Biểu đồ cột đứng (đơn hoặc phân tầng) cho Top 10 Sản phẩm, Nhân viên, Khách hàng, Địa điểm */
function VerticalColumnChart({
  title,
  subtitle,
  legend,
  items,
}: {
  title: string;
  subtitle: string;
  legend: { label: string; color: string }[];
  items: VerticalColumnItem[];
}) {
  const top10 = items.slice(0, 10);
  const maxVal = Math.max(1, ...top10.map((i) => i.total));
  const barMaxPx = 152;
  const ticks = [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0];

  return (
    <div className="report-panel report-panel--chart">
      <h4 className="report-panel__title">{title}</h4>
      <p className="report-panel__sub">{subtitle}</p>

      {legend.length > 0 && (
        <div className="chart-legend">
          {legend.map((l) => (
            <span key={l.label} className="chart-legend__item">
              <span className="chart-legend__dot" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}

      <div className="vchart-wrap">
        <div className="vchart-yaxis">
          {ticks.map((t, i) => (
            <span key={i}>{formatVndShort(t)}</span>
          ))}
        </div>

        <div className="vchart-plot">
          <div className="vchart-grid">
            {ticks.map((_, i) => (
              <div key={i} className="vchart-grid__line" />
            ))}
          </div>

          <div className="vchart-cols">
            {top10.map((item, idx) => {
              const totalH = Math.max(4, (item.total / maxVal) * barMaxPx);
              const tip = `${item.label}${item.extra ? ` (${item.extra})` : ''} — Tổng: ${formatVnd(item.total)}${
                item.segments.length > 1
                  ? ` | ${item.segments.map((s) => `${s.label}: ${formatVndShort(s.value)}`).join(', ')}`
                  : ''
              }`;

              return (
                <div key={item.id} className="vchart-col" title={tip}>
                  <span className="vchart-col__val">{formatVndShort(item.total)}</span>
                  <div className="vchart-col__stack" style={{ height: totalH }}>
                    {item.segments.map((seg) => {
                      const pct = item.total > 0 ? (seg.value / item.total) * 100 : 0;
                      if (pct <= 0) return null;
                      return (
                        <div
                          key={seg.label}
                          className="vchart-col__seg"
                          style={{ height: `${pct}%`, background: seg.color }}
                        />
                      );
                    })}
                  </div>
                  <span className="vchart-col__label">#{idx + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bảng chú giải tên đầy đủ ứng với từng cột #1 -> #10 */}
      <div className="vchart-keylist">
        {top10.map((item, idx) => (
          <div key={item.id} className="vchart-keyitem" title={`${item.label}: ${formatVnd(item.total)}`}>
            <span className="vchart-keyitem__name">
              <strong>#{idx + 1}</strong> {item.label}
              {item.extra ? <span style={{ color: '#64748b' }}> ({item.extra})</span> : null}
            </span>
            <span className="vchart-keyitem__val">{formatVndShort(item.total)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface Props {
  role: EmployeeRole;
}

export function ReportsManager({ role }: Props) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentQuarter = Math.floor(now.getMonth() / 3) + 1;

  const threeYearStart = `${currentYear - 2}-01-01`;
  const todayStr = ymd(now);

  // Thứ tự & tên tab đúng yêu cầu: Tổng thu chi lợi nhuận -> Sản phẩm -> Nhân viên -> Khách hàng -> Địa điểm
  const availableTabs: { key: ReportKey; label: string }[] =
    role === 'ADMIN'
      ? [
          { key: 'financial-matrix', label: 'Tổng thu chi lợi nhuận' },
          { key: 'product-matrix', label: 'Sản phẩm' },
          { key: 'employee-matrix', label: 'Nhân viên' },
          { key: 'customer-matrix', label: 'Khách hàng' },
          { key: 'locations', label: 'Địa điểm' },
        ]
      : role === 'WAREHOUSE'
        ? [{ key: 'product-matrix', label: 'Sản phẩm' }]
        : [
            { key: 'product-matrix', label: 'Sản phẩm' },
            { key: 'customer-matrix', label: 'Khách hàng' },
            { key: 'locations', label: 'Địa điểm' },
          ];

  const [tab, setTab] = useState<ReportKey>(availableTabs[0]?.key ?? 'financial-matrix');
  const [exporting, setExporting] = useState(false);

  // Bộ lọc cho Tab 1: Tổng thu chi lợi nhuận (ngày a -> ngày b, tháng, quý, năm)
  const [finMode, setFinMode] = useState<FinancialFilterMode>('year');
  const [finYear, setFinYear] = useState<number>(currentYear);
  const [finQuarter, setFinQuarter] = useState<number>(currentQuarter);
  const [finMonth, setFinMonth] = useState<number>(currentMonth);
  const [finRangeDraft, setFinRangeDraft] = useState({ from: `${currentYear}-01-01`, to: todayStr });
  const [finRangeApplied, setFinRangeApplied] = useState({ from: `${currentYear}-01-01`, to: todayStr });

  // Bộ lọc chung cho Sản phẩm, Nhân viên, Khách hàng
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(0); // 0 = Cả 4 quý, 1..4 = Q1..Q4
  const [searchText, setSearchText] = useState('');

  // Bộ lọc cho Tab 5: Địa điểm
  const locationPresets = useMemo(
    () => [
      { label: `3 năm (${currentYear - 2}–${currentYear})`, from: threeYearStart, to: todayStr },
      { label: `Năm ${currentYear}`, from: `${currentYear}-01-01`, to: todayStr },
      { label: `Năm ${currentYear - 1}`, from: `${currentYear - 1}-01-01`, to: `${currentYear - 1}-12-31` },
      { label: `Năm ${currentYear - 2}`, from: `${currentYear - 2}-01-01`, to: `${currentYear - 2}-12-31` },
      { label: 'Tháng này', ...thisMonth() },
    ],
    [currentYear, threeYearStart, todayStr],
  );
  const [locPreset, setLocPreset] = useState(locationPresets[0].label);
  const [locDraft, setLocDraft] = useState({ from: threeYearStart, to: todayStr, q: '' });
  const [locApplied, setLocApplied] = useState({ from: threeYearStart, to: todayStr, q: '' });

  // Tải dữ liệu cho tab đang chọn
  const finParams = useMemo<FinancialMatrixParams>(() => {
    if (finMode === 'quarter') return { mode: 'quarter', year: finYear, quarter: finQuarter };
    if (finMode === 'month') return { mode: 'month', year: finYear, month: finMonth };
    if (finMode === 'range') return { mode: 'range', from: finRangeApplied.from, to: finRangeApplied.to };
    return { mode: 'year', year: finYear };
  }, [finMode, finYear, finQuarter, finMonth, finRangeApplied.from, finRangeApplied.to]);

  const { data: finMatrixRaw, loading: finLoading, error: finError } = useAsync(
    () => (tab === 'financial-matrix' ? reportService.financialMatrix(finParams) : Promise.resolve(null)),
    [tab, finParams],
  );

  // Chuẩn hóa dữ liệu Thu - Chi - Lợi nhuận an toàn (tương thích cả API cũ và mới, tránh lỗi undefined)
  const finMatrixData = useMemo<FinancialMatrixReport | null>(() => {
    if (!finMatrixRaw || !Array.isArray(finMatrixRaw.rows)) return null;
    const columns =
      Array.isArray(finMatrixRaw.columns) && finMatrixRaw.columns.length > 0
        ? finMatrixRaw.columns
        : ['Quý 1 (Q1)', 'Quý 2 (Q2)', 'Quý 3 (Q3)', 'Quý 4 (Q4)'];
    const periodTitle = finMatrixRaw.periodTitle || `Năm ${finMatrixRaw.year ?? finYear}`;
    const rows = finMatrixRaw.rows.map((r) => ({
      ...r,
      values:
        Array.isArray(r.values) && r.values.length > 0
          ? r.values.map((v) => Number(v ?? 0))
          : [Number(r.q1 ?? 0), Number(r.q2 ?? 0), Number(r.q3 ?? 0), Number(r.q4 ?? 0)],
      total: Number(r.total ?? 0),
    }));
    return {
      mode: finMatrixRaw.mode || 'year',
      year: finMatrixRaw.year ?? finYear,
      periodTitle,
      columns,
      rows,
    };
  }, [finMatrixRaw, finYear]);

  const { data: prodMatrixData, loading: prodLoading, error: prodError } = useAsync(
    () => (tab === 'product-matrix' ? reportService.productMatrix(selectedYear) : Promise.resolve(null)),
    [tab, selectedYear],
  );

  const { data: empMatrixData, loading: empLoading, error: empError } = useAsync(
    () => (tab === 'employee-matrix' ? reportService.employeeMatrix(selectedYear) : Promise.resolve(null)),
    [tab, selectedYear],
  );

  const { data: cusMatrixData, loading: cusLoading, error: cusError } = useAsync(
    () => (tab === 'customer-matrix' ? reportService.customerMatrix(selectedYear) : Promise.resolve(null)),
    [tab, selectedYear],
  );

  const { data: locationData, loading: locLoading, error: locError } = useAsync(
    () =>
      tab === 'locations'
        ? reportService.locations({ from: locApplied.from, to: locApplied.to, limit: 100 })
        : Promise.resolve(null),
    [tab, locApplied.from, locApplied.to],
  );

  // Lọc & sắp xếp trên client
  const normalizedSearch = searchText.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!prodMatrixData) return [];
    const list = normalizedSearch
      ? prodMatrixData.filter(
          (p) => p.productName.toLowerCase().includes(normalizedSearch) || String(p.productId) === normalizedSearch,
        )
      : [...prodMatrixData];

    if (selectedQuarter >= 1 && selectedQuarter <= 4) {
      const key = `q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4';
      list.sort((a, b) => b[key] - a[key]);
    }
    return list;
  }, [prodMatrixData, normalizedSearch, selectedQuarter]);

  const filteredEmployees = useMemo(() => {
    if (!empMatrixData) return [];
    const list = normalizedSearch
      ? empMatrixData.filter(
          (e) => e.fullName.toLowerCase().includes(normalizedSearch) || String(e.employeeId) === normalizedSearch,
        )
      : [...empMatrixData];

    if (selectedQuarter >= 1 && selectedQuarter <= 4) {
      const key = `q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4';
      list.sort((a, b) => b[key] - a[key]);
    }
    return list;
  }, [empMatrixData, normalizedSearch, selectedQuarter]);

  const filteredCustomers = useMemo(() => {
    if (!cusMatrixData?.rows) return [];
    if (!normalizedSearch) return cusMatrixData.rows;
    return cusMatrixData.rows.filter(
      (c) =>
        c.fullName.toLowerCase().includes(normalizedSearch) ||
        (c.phone && c.phone.includes(normalizedSearch)) ||
        String(c.customerId) === normalizedSearch,
    );
  }, [cusMatrixData, normalizedSearch]);

  const filteredLocations = useMemo(() => {
    if (!locationData) return [];
    const q = locApplied.q.trim().toLowerCase();
    if (!q) return locationData;
    return locationData.filter((l) => l.province.toLowerCase().includes(q));
  }, [locationData, locApplied.q]);

  // Phân trang mặc định 12 dòng/trang (>= Top 10)
  const pgProducts = useClientPagination(filteredProducts, 12);
  const pgEmployees = useClientPagination(filteredEmployees, 12);
  const pgCustomers = useClientPagination(filteredCustomers, 12);
  const pgLocations = useClientPagination(filteredLocations, 12);

  async function handleExportExcel() {
    setExporting(true);
    try {
      if (tab === 'financial-matrix') {
        await reportService.exportExcel('financial-matrix', { ...finParams });
      } else if (tab === 'locations') {
        await reportService.exportExcel('locations', { from: locApplied.from, to: locApplied.to });
      } else {
        await reportService.exportExcel(tab, { year: selectedYear });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vui lòng thử lại';
      window.alert('Lỗi xuất tệp Excel: ' + msg);
    } finally {
      setExporting(false);
    }
  }

  const selectableYears = [currentYear - 2, currentYear - 1, currentYear];

  return (
    <>
      <div className="print-only" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, margin: 0 }}>SHOESTORE - BÁO CÁO THỐNG KÊ QUẢN TRỊ</h2>
        <p style={{ margin: '4px 0', fontSize: 13, color: '#444' }}>
          Thời gian in: {new Date().toLocaleString('vi-VN')} | Báo cáo:{' '}
          {availableTabs.find((t) => t.key === tab)?.label}
        </p>
      </div>

      <PageHeader
        title="Báo cáo thống kê"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => window.print()}
              title="In hoặc xuất PDF báo cáo"
            >
              🖨 In / Xuất PDF
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleExportExcel}
              disabled={exporting}
            >
              {exporting ? 'Đang xuất…' : '📥 Xuất Excel'}
            </button>
          </div>
        }
      />

      <div className="card">
        <div style={{ marginBottom: 16 }}>
          <Tabs
            tabs={availableTabs}
            value={tab}
            onChange={(k) => {
              setTab(k as ReportKey);
              setSearchText('');
            }}
          />
        </div>

        {/* =====================================================================
            1. TỔNG THU CHI LỢI NHUẬN (NGÀY A -> NGÀY B, THÁNG, QUÝ, NĂM)
           ===================================================================== */}
        {tab === 'financial-matrix' && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 18,
                padding: '12px 14px',
                background: '#f8fafc',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 13.5, color: '#334155' }}>Chế độ xem:</span>
                {(
                  [
                    { key: 'year', label: 'Theo Năm (Q1–Q4)' },
                    { key: 'quarter', label: 'Theo Quý' },
                    { key: 'month', label: 'Theo Tháng' },
                    { key: 'range', label: 'Từ ngày a → ngày b' },
                  ] as { key: FinancialFilterMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={`btn ${finMode === m.key ? 'btn--primary' : 'btn--ghost'}`}
                    style={{ padding: '6px 12px', fontSize: 13 }}
                    onClick={() => setFinMode(m.key)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {finMode !== 'range' && (
                  <select
                    className="select"
                    value={finYear}
                    onChange={(e) => setFinYear(Number(e.target.value))}
                    style={{ width: 'auto', minWidth: 115 }}
                  >
                    {selectableYears.map((y) => (
                      <option key={y} value={y}>Năm {y}</option>
                    ))}
                  </select>
                )}

                {finMode === 'quarter' && (
                  <select
                    className="select"
                    value={finQuarter}
                    onChange={(e) => setFinQuarter(Number(e.target.value))}
                    style={{ width: 'auto', minWidth: 120 }}
                  >
                    {[1, 2, 3, 4].map((q) => (
                      <option key={q} value={q}>Quý {q} (Q{q})</option>
                    ))}
                  </select>
                )}

                {finMode === 'month' && (
                  <select
                    className="select"
                    value={finMonth}
                    onChange={(e) => setFinMonth(Number(e.target.value))}
                    style={{ width: 'auto', minWidth: 125 }}
                  >
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                      <option key={m} value={m}>Tháng {m}</option>
                    ))}
                  </select>
                )}

                {finMode === 'range' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <label className="date-filter">
                      Từ{' '}
                      <input
                        type="date"
                        value={finRangeDraft.from}
                        onChange={(e) => setFinRangeDraft((d) => ({ ...d, from: e.target.value }))}
                      />
                    </label>
                    <label className="date-filter">
                      Đến{' '}
                      <input
                        type="date"
                        value={finRangeDraft.to}
                        onChange={(e) => setFinRangeDraft((d) => ({ ...d, to: e.target.value }))}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => {
                        if (!finRangeDraft.from || !finRangeDraft.to) {
                          window.alert('Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc');
                          return;
                        }
                        if (finRangeDraft.from > finRangeDraft.to) {
                          window.alert('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
                          return;
                        }
                        setFinRangeApplied(finRangeDraft);
                      }}
                    >
                      Áp dụng
                    </button>
                  </div>
                )}
              </div>
            </div>

            <LoadState
              loading={finLoading}
              error={finError}
              empty={!finLoading && (!finMatrixData || finMatrixData.rows.length === 0)}
            />

            {finMatrixData && (
              <>
                <div className="stats-grid">
                  <StatCard
                    label={`Tổng thu (${finMatrixData.periodTitle})`}
                    value={formatVnd(finMatrixData.rows.find((r) => r.label === 'Tổng thu')?.total ?? 0)}
                    icon="wallet"
                    tone="blue"
                    hint="Tổng tiền hóa đơn đã giao (đã trừ hoàn tiền)"
                  />
                  <StatCard
                    label={`Tổng chi (${finMatrixData.periodTitle})`}
                    value={formatVnd(finMatrixData.rows.find((r) => r.label === 'Tổng chi')?.total ?? 0)}
                    icon="cart"
                    tone="orange"
                    hint="Tổng tiền phiếu nhập hàng từ nhà cung cấp"
                  />
                  <StatCard
                    label={`Lợi nhuận (${finMatrixData.periodTitle})`}
                    value={formatVnd(finMatrixData.rows.find((r) => r.label === 'Lợi nhuận')?.total ?? 0)}
                    icon="trend"
                    tone="green"
                    hint="Tổng thu trừ Tổng chi trong kỳ"
                  />
                </div>

                <div className="report-split">
                  <div className="report-panel">
                    <h4 className="report-panel__title">
                      Bảng tổng hợp Thu – Chi – Lợi nhuận ({finMatrixData.periodTitle})
                    </h4>
                    <p className="report-panel__sub">
                      Đối chiếu doanh thu hóa đơn, chi phí nhập kho và lợi nhuận ròng qua từng mốc thời gian
                    </p>
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ minWidth: 120 }}>{finMatrixData.periodTitle}</th>
                            {finMatrixData.columns.map((col) => (
                              <th key={col} className="num">{col}</th>
                            ))}
                            <th className="num font-bold">Tổng cộng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {finMatrixData.rows.map((row) => {
                            const isProfit = row.label === 'Lợi nhuận';
                            const isExpense = row.label === 'Tổng chi';
                            const rowColor = isExpense ? '#d97706' : isProfit ? (row.total >= 0 ? '#059669' : '#dc2626') : '#2563eb';
                            return (
                              <tr
                                key={row.label}
                                style={isProfit ? { backgroundColor: '#f0fdf4', fontWeight: 700 } : undefined}
                              >
                                <td><strong style={{ color: rowColor }}>{row.label}</strong></td>
                                {finMatrixData.columns.map((col, idx) => {
                                  const val = row.values[idx] ?? 0;
                                  return (
                                    <td
                                      key={col}
                                      className="num"
                                      style={isProfit && val < 0 ? { color: '#dc2626' } : undefined}
                                    >
                                      {formatVnd(val)}
                                    </td>
                                  );
                                })}
                                <td className="num font-bold" style={{ color: rowColor }}>
                                  {formatVnd(row.total)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <FinancialGroupedColumnChart data={finMatrixData} />
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            2. SẢN PHẨM (THÀNH TIỀN TỪNG SẢN PHẨM THEO QUÝ)
           ===================================================================== */}
        {tab === 'product-matrix' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>Năm:</span>
                <select
                  className="select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  style={{ width: 'auto', minWidth: 115 }}
                >
                  {selectableYears.map((y) => (
                    <option key={y} value={y}>Năm {y}</option>
                  ))}
                </select>

                <span style={{ fontWeight: 600, fontSize: 13.5, marginLeft: 6 }}>Quý:</span>
                <select
                  className="select"
                  value={selectedQuarter}
                  onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                  style={{ width: 'auto', minWidth: 145 }}
                >
                  <option value={0}>Cả 4 quý (Q1–Q4)</option>
                  <option value={1}>Quý 1 (Q1)</option>
                  <option value={2}>Quý 2 (Q2)</option>
                  <option value={3}>Quý 3 (Q3)</option>
                  <option value={4}>Quý 4 (Q4)</option>
                </select>
              </div>

              <input
                className="search"
                style={{ marginBottom: 0, maxWidth: 290 }}
                placeholder="Tìm theo tên hoặc mã sản phẩm..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>

            <LoadState
              loading={prodLoading}
              error={prodError}
              empty={!prodLoading && filteredProducts.length === 0}
            />

            {filteredProducts.length > 0 && (
              <>
                <div className="stats-grid">
                  <StatCard
                    label="Sản phẩm doanh thu cao nhất (#1)"
                    value={filteredProducts[0]?.productName ?? '—'}
                    icon="box"
                    tone="green"
                    hint={`Thành tiền năm ${selectedYear}: ${formatVnd(filteredProducts[0]?.total ?? 0)}`}
                  />
                  <StatCard
                    label="Số sản phẩm thống kê"
                    value={`${filteredProducts.length} sản phẩm`}
                    icon="cart"
                    tone="blue"
                    hint="Thống kê tối thiểu Top 10+ sản phẩm"
                  />
                  <StatCard
                    label={`Tổng thành tiền SP năm ${selectedYear}`}
                    value={formatVnd(filteredProducts.reduce((s, p) => s + p.total, 0))}
                    icon="trend"
                    tone="violet"
                  />
                </div>

                <div className="report-split">
                  <div className="report-panel">
                    <h4 className="report-panel__title">
                      Tổng tiền hóa đơn theo Sản phẩm — Năm {selectedYear}
                    </h4>
                    <p className="report-panel__sub">
                      Thành tiền thực tế của từng sản phẩm trong hóa đơn đã giao qua 4 quý
                    </p>
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Năm {selectedYear} / Sản phẩm</th>
                            {[1, 2, 3, 4].map((q) => (
                              <th
                                key={q}
                                className="num"
                                style={selectedQuarter === q ? { color: '#2563eb', background: '#eff6ff' } : undefined}
                              >
                                Q{q}
                              </th>
                            ))}
                            <th className="num font-bold">Tổng tiền</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pgProducts.paginatedItems.map((p: ProductMatrixRow, idx: number) => {
                            const rank = (pgProducts.page - 1) * pgProducts.pageSize + idx + 1;
                            return (
                              <tr key={p.productId}>
                                <td>
                                  <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                    #{rank}
                                  </span>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <Thumb src={p.imageUrl} alt={p.productName} />
                                    <div>
                                      <strong>{p.productName}</strong>
                                      <div className="muted small">Mã SP #{p.productId}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="num" style={selectedQuarter === 1 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(p.q1)}
                                </td>
                                <td className="num" style={selectedQuarter === 2 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(p.q2)}
                                </td>
                                <td className="num" style={selectedQuarter === 3 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(p.q3)}
                                </td>
                                <td className="num" style={selectedQuarter === 4 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(p.q4)}
                                </td>
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(p.total)}</td>
                              </tr>
                            );
                          })}
                          <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                            <td colSpan={2}>Tổng cộng ({filteredProducts.length} SP)</td>
                            <td className="num">{formatVnd(filteredProducts.reduce((s, x) => s + x.q1, 0))}</td>
                            <td className="num">{formatVnd(filteredProducts.reduce((s, x) => s + x.q2, 0))}</td>
                            <td className="num">{formatVnd(filteredProducts.reduce((s, x) => s + x.q3, 0))}</td>
                            <td className="num">{formatVnd(filteredProducts.reduce((s, x) => s + x.q4, 0))}</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(filteredProducts.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {pgProducts.paginationControl}
                  </div>

                  <VerticalColumnChart
                    title={`Biểu đồ cột Top 10 sản phẩm — Năm ${selectedYear}`}
                    subtitle={
                      selectedQuarter === 0
                        ? 'Thành tiền bán ra của Top 10 sản phẩm phân bổ theo 4 quý'
                        : `So sánh thành tiền Quý ${selectedQuarter} của Top 10 sản phẩm`
                    }
                    legend={
                      selectedQuarter === 0
                        ? [
                            { label: 'Quý 1', color: QUARTER_COLORS[0] },
                            { label: 'Quý 2', color: QUARTER_COLORS[1] },
                            { label: 'Quý 3', color: QUARTER_COLORS[2] },
                            { label: 'Quý 4', color: QUARTER_COLORS[3] },
                          ]
                        : [{ label: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
                    }
                    items={filteredProducts.map((p) => {
                      if (selectedQuarter >= 1 && selectedQuarter <= 4) {
                        const val = p[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4'];
                        return {
                          id: p.productId,
                          label: p.productName,
                          segments: [{ label: `Q${selectedQuarter}`, value: val, color: QUARTER_COLORS[selectedQuarter - 1] }],
                          total: val,
                        };
                      }
                      return {
                        id: p.productId,
                        label: p.productName,
                        segments: [
                          { label: 'Q1', value: p.q1, color: QUARTER_COLORS[0] },
                          { label: 'Q2', value: p.q2, color: QUARTER_COLORS[1] },
                          { label: 'Q3', value: p.q3, color: QUARTER_COLORS[2] },
                          { label: 'Q4', value: p.q4, color: QUARTER_COLORS[3] },
                        ],
                        total: p.total,
                      };
                    })}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            3. NHÂN VIÊN (DOANH SỐ NHÂN VIÊN THEO NĂM/QUÝ)
           ===================================================================== */}
        {tab === 'employee-matrix' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>Năm:</span>
                <select
                  className="select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  style={{ width: 'auto', minWidth: 115 }}
                >
                  {selectableYears.map((y) => (
                    <option key={y} value={y}>Năm {y}</option>
                  ))}
                </select>

                <span style={{ fontWeight: 600, fontSize: 13.5, marginLeft: 6 }}>Quý:</span>
                <select
                  className="select"
                  value={selectedQuarter}
                  onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                  style={{ width: 'auto', minWidth: 145 }}
                >
                  <option value={0}>Cả 4 quý (Q1–Q4)</option>
                  <option value={1}>Quý 1 (Q1)</option>
                  <option value={2}>Quý 2 (Q2)</option>
                  <option value={3}>Quý 3 (Q3)</option>
                  <option value={4}>Quý 4 (Q4)</option>
                </select>
              </div>

              <input
                className="search"
                style={{ marginBottom: 0, maxWidth: 280 }}
                placeholder="Tìm theo tên hoặc mã nhân viên..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>

            <LoadState
              loading={empLoading}
              error={empError}
              empty={!empLoading && filteredEmployees.length === 0}
            />

            {filteredEmployees.length > 0 && (
              <>
                <div className="stats-grid">
                  <StatCard
                    label="Nhân viên dẫn đầu (#1)"
                    value={filteredEmployees[0]?.fullName ?? '—'}
                    icon="trend"
                    tone="green"
                    hint={`Tổng năm ${selectedYear}: ${formatVnd(filteredEmployees[0]?.total ?? 0)}`}
                  />
                  <StatCard
                    label="Đội ngũ ghi nhận doanh số"
                    value={`${filteredEmployees.length} nhân viên`}
                    icon="wallet"
                    tone="blue"
                    hint="Thống kê tối thiểu Top 10+ nhân viên"
                  />
                  <StatCard
                    label={`Tổng doanh số NV năm ${selectedYear}`}
                    value={formatVnd(filteredEmployees.reduce((s, e) => s + e.total, 0))}
                    icon="cart"
                    tone="violet"
                  />
                </div>

                <div className="report-split">
                  <div className="report-panel">
                    <h4 className="report-panel__title">
                      Tổng tiền hóa đơn theo Nhân viên — Năm {selectedYear}
                    </h4>
                    <p className="report-panel__sub">
                      {selectedQuarter === 0
                        ? `Xếp hạng ${filteredEmployees.length} nhân viên theo tổng doanh số 4 quý`
                        : `Đang sắp xếp ưu tiên theo doanh số Quý ${selectedQuarter} / ${selectedYear}`}
                    </p>
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Nhân viên</th>
                            {[1, 2, 3, 4].map((q) => (
                              <th
                                key={q}
                                className="num"
                                style={selectedQuarter === q ? { color: '#2563eb', background: '#eff6ff' } : undefined}
                              >
                                Q{q}
                              </th>
                            ))}
                            <th className="num font-bold">Tổng cộng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pgEmployees.paginatedItems.map((emp: EmployeeMatrixRow, idx: number) => {
                            const rank = (pgEmployees.page - 1) * pgEmployees.pageSize + idx + 1;
                            return (
                              <tr key={emp.employeeId}>
                                <td>
                                  <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                    #{rank}
                                  </span>
                                </td>
                                <td>
                                  <strong>{emp.fullName}</strong>{' '}
                                  <span className="muted small">(#{emp.employeeId})</span>
                                </td>
                                <td className="num" style={selectedQuarter === 1 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(emp.q1)}
                                </td>
                                <td className="num" style={selectedQuarter === 2 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(emp.q2)}
                                </td>
                                <td className="num" style={selectedQuarter === 3 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(emp.q3)}
                                </td>
                                <td className="num" style={selectedQuarter === 4 ? { background: '#eff6ff', fontWeight: 700 } : undefined}>
                                  {formatVnd(emp.q4)}
                                </td>
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(emp.total)}</td>
                              </tr>
                            );
                          })}
                          <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                            <td colSpan={2}>Tổng cộng ({filteredEmployees.length} NV)</td>
                            <td className="num">{formatVnd(filteredEmployees.reduce((s, x) => s + x.q1, 0))}</td>
                            <td className="num">{formatVnd(filteredEmployees.reduce((s, x) => s + x.q2, 0))}</td>
                            <td className="num">{formatVnd(filteredEmployees.reduce((s, x) => s + x.q3, 0))}</td>
                            <td className="num">{formatVnd(filteredEmployees.reduce((s, x) => s + x.q4, 0))}</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(filteredEmployees.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {pgEmployees.paginationControl}
                  </div>

                  <VerticalColumnChart
                    title={`Biểu đồ cột Top 10 nhân viên — Năm ${selectedYear}`}
                    subtitle={
                      selectedQuarter === 0
                        ? 'Cơ cấu doanh số đóng góp qua 4 quý (Q1 – Q4)'
                        : `So sánh doanh số Quý ${selectedQuarter} của Top 10 nhân viên`
                    }
                    legend={
                      selectedQuarter === 0
                        ? [
                            { label: 'Quý 1', color: QUARTER_COLORS[0] },
                            { label: 'Quý 2', color: QUARTER_COLORS[1] },
                            { label: 'Quý 3', color: QUARTER_COLORS[2] },
                            { label: 'Quý 4', color: QUARTER_COLORS[3] },
                          ]
                        : [{ label: `Quý ${selectedQuarter}`, color: QUARTER_COLORS[selectedQuarter - 1] }]
                    }
                    items={filteredEmployees.map((e) => {
                      if (selectedQuarter >= 1 && selectedQuarter <= 4) {
                        const val = e[`q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4'];
                        return {
                          id: e.employeeId,
                          label: e.fullName,
                          segments: [{ label: `Q${selectedQuarter}`, value: val, color: QUARTER_COLORS[selectedQuarter - 1] }],
                          total: val,
                        };
                      }
                      return {
                        id: e.employeeId,
                        label: e.fullName,
                        segments: [
                          { label: 'Q1', value: e.q1, color: QUARTER_COLORS[0] },
                          { label: 'Q2', value: e.q2, color: QUARTER_COLORS[1] },
                          { label: 'Q3', value: e.q3, color: QUARTER_COLORS[2] },
                          { label: 'Q4', value: e.q4, color: QUARTER_COLORS[3] },
                        ],
                        total: e.total,
                      };
                    })}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            4. KHÁCH HÀNG (CHI TIÊU KHÁCH HÀNG QUA 3 NĂM)
           ===================================================================== */}
        {tab === 'customer-matrix' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>Chu kỳ 3 năm:</span>
                <select
                  className="select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  style={{ width: 'auto', minWidth: 165 }}
                >
                  {[currentYear, currentYear - 1].map((y) => (
                    <option key={y} value={y}>
                      Giai đoạn {y - 2} – {y}
                    </option>
                  ))}
                </select>
              </div>

              <input
                className="search"
                style={{ marginBottom: 0, maxWidth: 290 }}
                placeholder="Tìm theo tên hoặc SĐT khách hàng..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>

            <LoadState
              loading={cusLoading}
              error={cusError}
              empty={!cusLoading && filteredCustomers.length === 0}
            />

            {cusMatrixData && filteredCustomers.length > 0 && (
              <>
                <div className="stats-grid">
                  <StatCard
                    label="Khách hàng chi tiêu cao nhất (#1)"
                    value={filteredCustomers[0]?.fullName ?? '—'}
                    icon="wallet"
                    tone="green"
                    hint={`Tổng 3 năm: ${formatVnd(filteredCustomers[0]?.total ?? 0)}`}
                  />
                  <StatCard
                    label="Số khách hàng thống kê"
                    value={`${filteredCustomers.length} khách hàng`}
                    icon="cart"
                    tone="blue"
                    hint={`Giai đoạn ${cusMatrixData.years[0]} – ${cusMatrixData.years[2]}`}
                  />
                  <StatCard
                    label="Tổng chi tiêu toàn bộ KH"
                    value={formatVnd(filteredCustomers.reduce((s, c) => s + c.total, 0))}
                    icon="trend"
                    tone="violet"
                  />
                </div>

                <div className="report-split">
                  <div className="report-panel">
                    <h4 className="report-panel__title">
                      Tổng tiền hóa đơn theo Khách hàng ({cusMatrixData.years.join(' – ')})
                    </h4>
                    <p className="report-panel__sub">
                      So sánh sức mua của từng khách hàng qua 3 năm liên tiếp (hiển thị tối thiểu Top 10+)
                    </p>
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Khách hàng (KH)</th>
                            {cusMatrixData.years.map((y) => (
                              <th key={y} className="num">{y}</th>
                            ))}
                            <th className="num font-bold">Tổng cộng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pgCustomers.paginatedItems.map((c: CustomerMatrixRow, idx: number) => {
                            const rank = (pgCustomers.page - 1) * pgCustomers.pageSize + idx + 1;
                            return (
                              <tr key={c.customerId}>
                                <td>
                                  <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                    #{rank}
                                  </span>
                                </td>
                                <td>
                                  <strong>{c.fullName}</strong>
                                  {c.phone && <div className="muted small">{c.phone}</div>}
                                </td>
                                {cusMatrixData.years.map((y) => (
                                  <td key={y} className="num">{formatVnd(c.years[String(y)] ?? 0)}</td>
                                ))}
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(c.total)}</td>
                              </tr>
                            );
                          })}
                          <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                            <td colSpan={2}>Tổng cộng ({filteredCustomers.length} KH)</td>
                            {cusMatrixData.years.map((y) => (
                              <td key={y} className="num">
                                {formatVnd(filteredCustomers.reduce((s, c) => s + (c.years[String(y)] ?? 0), 0))}
                              </td>
                            ))}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(filteredCustomers.reduce((s, c) => s + c.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {pgCustomers.paginationControl}
                  </div>

                  <VerticalColumnChart
                    title={`Biểu đồ cột Top 10 khách hàng (${cusMatrixData.years.join(' – ')})`}
                    subtitle="So sánh giá trị mua hàng lũy kế của Top 10 khách hàng thân thiết nhất"
                    legend={cusMatrixData.years.map((y, idx) => ({
                      label: `Năm ${y}`,
                      color: YEAR_COLORS[idx] ?? QUARTER_COLORS[idx],
                    }))}
                    items={filteredCustomers.map((c) => ({
                      id: c.customerId,
                      label: c.fullName,
                      segments: cusMatrixData.years.map((y, idx) => ({
                        label: String(y),
                        value: c.years[String(y)] ?? 0,
                        color: YEAR_COLORS[idx] ?? QUARTER_COLORS[idx],
                      })),
                      total: c.total,
                    }))}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            5. ĐỊA ĐIỂM (KHÁCH HÀNG Ở ĐÂU MUA HÀNG NHIỀU NHẤT)
           ===================================================================== */}
        {tab === 'locations' && (
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: '#475569' }}>Kỳ thống kê:</span>
                {locationPresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`btn ${locPreset === p.label ? 'btn--primary' : 'btn--ghost'}`}
                    style={{ padding: '6px 12px', fontSize: 13 }}
                    onClick={() => {
                      setLocPreset(p.label);
                      setLocDraft((d) => ({ ...d, from: p.from, to: p.to }));
                      setLocApplied((a) => ({ ...a, from: p.from, to: p.to }));
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <SearchBar
                onSearch={() => {
                  if (locDraft.from > locDraft.to) {
                    window.alert('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
                    return;
                  }
                  setLocApplied(locDraft);
                }}
              >
                <label className="date-filter">
                  Từ ngày{' '}
                  <input
                    type="date"
                    value={locDraft.from}
                    onChange={(e) => {
                      setLocPreset('');
                      setLocDraft((d) => ({ ...d, from: e.target.value }));
                    }}
                  />
                </label>
                <label className="date-filter">
                  Đến ngày{' '}
                  <input
                    type="date"
                    value={locDraft.to}
                    onChange={(e) => {
                      setLocPreset('');
                      setLocDraft((d) => ({ ...d, to: e.target.value }));
                    }}
                  />
                </label>
                <input
                  className="search"
                  placeholder="Tìm nhanh theo tên Tỉnh / Thành phố..."
                  value={locDraft.q}
                  onChange={(e) => setLocDraft((d) => ({ ...d, q: e.target.value }))}
                />
              </SearchBar>
            </div>

            <LoadState
              loading={locLoading}
              error={locError}
              empty={!locLoading && filteredLocations.length === 0}
              emptyText="Không có dữ liệu đơn hàng giao thành công trong khoảng thời gian này"
            />

            {filteredLocations.length > 0 && (
              <>
                <div className="stats-grid">
                  <StatCard
                    label="Địa điểm mua nhiều nhất (#1)"
                    value={filteredLocations[0]?.province ?? '—'}
                    icon="wallet"
                    tone="blue"
                    hint={`${formatNumber(filteredLocations[0]?.orders ?? 0)} đơn • Chiếm ${filteredLocations[0]?.percentage ?? 0}%`}
                  />
                  <StatCard
                    label="Số địa điểm ghi nhận"
                    value={`${filteredLocations.length} tỉnh/thành`}
                    icon="box"
                    tone="violet"
                    hint={`Tổng ${formatNumber(filteredLocations.reduce((s, x) => s + x.orders, 0))} đơn đã giao`}
                  />
                  <StatCard
                    label="Tổng doanh thu toàn khu vực"
                    value={formatVnd(filteredLocations.reduce((s, x) => s + x.revenue, 0))}
                    icon="trend"
                    tone="green"
                    hint={`Từ ${locApplied.from} đến ${locApplied.to}`}
                  />
                </div>

                <div className="report-split">
                  <div className="report-panel">
                    <h4 className="report-panel__title">Bảng xếp hạng doanh thu theo Địa điểm</h4>
                    <p className="report-panel__sub">
                      Sắp xếp giảm dần theo tổng tiền hóa đơn giao thành công (Top {filteredLocations.length} địa điểm)
                    </p>
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 52 }}>Hạng</th>
                            <th>Tỉnh / Thành phố</th>
                            <th className="num">Số đơn</th>
                            <th className="num">Tổng tiền hóa đơn</th>
                            <th className="num">Tỷ trọng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pgLocations.paginatedItems.map((loc: LocationReport, idx: number) => {
                            const rank = (pgLocations.page - 1) * pgLocations.pageSize + idx + 1;
                            return (
                              <tr key={loc.province}>
                                <td>
                                  <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                    #{rank}
                                  </span>
                                </td>
                                <td><strong>{loc.province}</strong></td>
                                <td className="num">{formatNumber(loc.orders)} đơn</td>
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(loc.revenue)}</td>
                                <td className="num">
                                  <span className="badge badge--ok">{loc.percentage}%</span>
                                </td>
                              </tr>
                            );
                          })}
                          <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                            <td colSpan={2}>Tổng cộng ({filteredLocations.length} địa điểm)</td>
                            <td className="num">{formatNumber(filteredLocations.reduce((s, x) => s + x.orders, 0))} đơn</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(filteredLocations.reduce((s, x) => s + x.revenue, 0))}
                            </td>
                            <td className="num">100%</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {pgLocations.paginationControl}
                  </div>

                  <VerticalColumnChart
                    title="Biểu đồ cột Top 10 địa điểm mua hàng"
                    subtitle="Xếp hạng doanh thu hóa đơn theo Tỉnh / Thành phố"
                    legend={[
                      { label: 'Top 1 – 3 dẫn đầu', color: '#2563eb' },
                      { label: 'Top 4 – 10 tiếp theo', color: '#60a5fa' },
                    ]}
                    items={filteredLocations.map((loc, idx) => ({
                      id: loc.province,
                      label: loc.province,
                      extra: `${loc.orders} đơn • ${loc.percentage}%`,
                      segments: [
                        {
                          label: loc.province,
                          value: loc.revenue,
                          color: idx < 3 ? '#2563eb' : '#60a5fa',
                        },
                      ],
                      total: loc.revenue,
                    }))}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

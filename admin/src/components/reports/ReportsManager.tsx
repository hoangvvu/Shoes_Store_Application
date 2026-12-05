import { useMemo, useState } from 'react';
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
import { formatNumber, formatVnd, thisMonth, ymd } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { PageHeader } from '../common/PageHeader';
import { LoadState, Tabs, Thumb } from '../common/Widgets';
import {
  CustomerYearsChart,
  EmployeeQuarterChart,
  FinancialComboChart,
  LocationCharts,
  ProductQuarterChart,
} from './ReportCharts';

interface Props {
  role: EmployeeRole;
}

type MatrixPeriodKey = 'year' | '3y' | 'this_month' | 'last_month' | '3m' | '6m' | '9m';
type FinPeriodOption = '3y' | 'year' | 'quarter' | 'month' | 'this_month' | 'last_month' | '3m' | '6m' | '9m' | 'range';
type LocPeriodOption = '3y' | 'this_month' | 'last_month' | '3m' | '6m' | '9m' | 'y0' | 'y1' | 'y2' | 'custom';

function fmtViDate(iso: string): string {
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

function getLastMonthRange(now: Date): { from: string; to: string; year: number; month: number } {
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = new Date(now.getFullYear(), now.getMonth(), 0);
  return {
    from: ymd(first),
    to: ymd(last),
    year: first.getFullYear(),
    month: first.getMonth() + 1,
  };
}

function getRecentMonthsRange(now: Date, months: number): { from: string; to: string } {
  const first = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  return { from: ymd(first), to: ymd(now) };
}

function TableCardHeader({ title, period }: { title: string; period: string }) {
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

export function ReportsManager({ role }: Props) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentQuarter = Math.floor(now.getMonth() / 3) + 1;

  const threeYearStart = `${currentYear - 2}-01-01`;
  const todayStr = ymd(now);

  const quickRanges = useMemo(() => {
    const curM = thisMonth();
    const prevM = getLastMonthRange(now);
    const r3 = getRecentMonthsRange(now, 3);
    const r6 = getRecentMonthsRange(now, 6);
    const r9 = getRecentMonthsRange(now, 9);
    return {
      '3y': { label: `3 năm gần nhất (${currentYear - 2}–${currentYear})`, from: threeYearStart, to: todayStr },
      this_month: { label: 'Tháng này', ...curM, year: currentYear, month: currentMonth },
      last_month: { label: 'Tháng trước', ...prevM },
      '3m': { label: '3 tháng gần nhất', ...r3 },
      '6m': { label: '6 tháng gần nhất', ...r6 },
      '9m': { label: '9 tháng gần nhất', ...r9 },
    };
  }, [now, currentYear, currentMonth, threeYearStart, todayStr]);

  const canPrintOrExport = role === 'ADMIN';

  const availableTabs: { key: ReportKey; label: string }[] =
    role === 'ADMIN'
      ? [
          { key: 'financial-matrix', label: 'Tổng thu chi lợi nhuận' },
          { key: 'product-matrix', label: 'Sản phẩm' },
          { key: 'employee-matrix', label: 'Nhân viên' },
          { key: 'customer-matrix', label: 'Khách hàng' },
          { key: 'locations', label: 'Địa điểm' },
        ]
      : role === 'SALES'
        ? [{ key: 'product-matrix', label: 'Sản phẩm' }]
        : [];

  const [tab, setTab] = useState<ReportKey>(availableTabs[0]?.key ?? 'product-matrix');
  const [exporting, setExporting] = useState(false);

  // Tab 1: Tổng thu chi lợi nhuận
  const [finOption, setFinOption] = useState<FinPeriodOption>('year');
  const [finYear, setFinYear] = useState<number>(currentYear);
  const [finQuarter, setFinQuarter] = useState<number>(currentQuarter);
  const [finMonth, setFinMonth] = useState<number>(currentMonth);
  const [finRangeDraft, setFinRangeDraft] = useState({ from: `${currentYear}-01-01`, to: todayStr });
  const [finRangeApplied, setFinRangeApplied] = useState({ from: `${currentYear}-01-01`, to: todayStr });

  // Tab 2, 3, 4: Sản phẩm, Nhân viên, Khách hàng
  const [matrixPeriod, setMatrixPeriod] = useState<MatrixPeriodKey>('year');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(0);
  const [searchText, setSearchText] = useState('');

  // Tab 5: Địa điểm
  const [locOption, setLocOption] = useState<LocPeriodOption>('3y');
  const [locCustomDraft, setLocCustomDraft] = useState({ from: threeYearStart, to: todayStr });
  const [locCustomApplied, setLocCustomApplied] = useState({ from: threeYearStart, to: todayStr });

  const finParams = useMemo<FinancialMatrixParams>(() => {
    if (finOption === '3y') return { mode: '3years', year: currentYear };
    if (finOption === 'this_month') {
      return { mode: 'month', year: quickRanges.this_month.year, month: quickRanges.this_month.month };
    }
    if (finOption === 'last_month') {
      return { mode: 'month', year: quickRanges.last_month.year, month: quickRanges.last_month.month };
    }
    if (finOption === '3m' || finOption === '6m' || finOption === '9m') {
      return { mode: 'range', from: quickRanges[finOption].from, to: quickRanges[finOption].to };
    }
    if (finOption === 'quarter') return { mode: 'quarter', year: finYear, quarter: finQuarter };
    if (finOption === 'month') return { mode: 'month', year: finYear, month: finMonth };
    if (finOption === 'range') return { mode: 'range', from: finRangeApplied.from, to: finRangeApplied.to };
    return { mode: 'year', year: finYear };
  }, [finOption, currentYear, finYear, finQuarter, finMonth, finRangeApplied.from, finRangeApplied.to, quickRanges]);

  const finPresetTitle = useMemo(() => {
    if (finOption === 'this_month' || finOption === 'last_month' || finOption === '3m' || finOption === '6m' || finOption === '9m') {
      return quickRanges[finOption].label;
    }
    return '';
  }, [finOption, quickRanges]);

  const locRange = useMemo(() => {
    switch (locOption) {
      case 'this_month':
        return { from: quickRanges.this_month.from, to: quickRanges.this_month.to, label: 'Tháng này' };
      case 'last_month':
        return { from: quickRanges.last_month.from, to: quickRanges.last_month.to, label: 'Tháng trước' };
      case '3m':
        return { from: quickRanges['3m'].from, to: quickRanges['3m'].to, label: '3 tháng gần nhất' };
      case '6m':
        return { from: quickRanges['6m'].from, to: quickRanges['6m'].to, label: '6 tháng gần nhất' };
      case '9m':
        return { from: quickRanges['9m'].from, to: quickRanges['9m'].to, label: '9 tháng gần nhất' };
      case 'y0':
        return { from: `${currentYear}-01-01`, to: todayStr, label: `Năm ${currentYear}` };
      case 'y1':
        return { from: `${currentYear - 1}-01-01`, to: `${currentYear - 1}-12-31`, label: `Năm ${currentYear - 1}` };
      case 'y2':
        return { from: `${currentYear - 2}-01-01`, to: `${currentYear - 2}-12-31`, label: `Năm ${currentYear - 2}` };
      case 'custom':
        return {
          from: locCustomApplied.from,
          to: locCustomApplied.to,
          label: `${fmtViDate(locCustomApplied.from)} – ${fmtViDate(locCustomApplied.to)}`,
        };
      default:
        return { from: threeYearStart, to: todayStr, label: `3 năm (${currentYear - 2}–${currentYear})` };
    }
  }, [locOption, quickRanges, currentYear, todayStr, threeYearStart, locCustomApplied]);

  const matrixQueryParams = useMemo(() => {
    if (matrixPeriod === 'year') return { year: selectedYear };
    const r = quickRanges[matrixPeriod];
    return { year: matrixPeriod === '3y' ? currentYear : selectedYear, from: r.from, to: r.to };
  }, [matrixPeriod, selectedYear, currentYear, quickRanges]);

  const threeYearList = useMemo(() => [currentYear - 2, currentYear - 1, currentYear], [currentYear]);

  const customerQueryParams = useMemo(() => {
    if (matrixPeriod === 'year') return { year: currentYear };
    const r = quickRanges[matrixPeriod];
    return { year: currentYear, from: r.from, to: r.to };
  }, [matrixPeriod, currentYear, quickRanges]);

  const activeMatrixPeriodLabel = matrixPeriod === 'year' ? undefined : quickRanges[matrixPeriod].label;

  const { data: finMatrixRaw, loading: finLoading, error: finError } = useAsync(
    () => (tab === 'financial-matrix' ? reportService.financialMatrix(finParams) : Promise.resolve(null)),
    [tab, finParams],
  );

  const finMatrixData = useMemo<FinancialMatrixReport | null>(() => {
    if (!finMatrixRaw || !Array.isArray(finMatrixRaw.rows)) return null;
    const columns =
      Array.isArray(finMatrixRaw.columns) && finMatrixRaw.columns.length > 0
        ? finMatrixRaw.columns
        : ['Quý 1 (Q1)', 'Quý 2 (Q2)', 'Quý 3 (Q3)', 'Quý 4 (Q4)'];
    const periodTitle = finPresetTitle || finMatrixRaw.periodTitle || `Năm ${finMatrixRaw.year ?? finYear}`;
    const rows = finMatrixRaw.rows.map((r) => ({
      ...r,
      values:
        Array.isArray(r.values) && r.values.length > 0
          ? r.values.map((v) => Number(v ?? 0))
          : [Number(r.q1 ?? 0), Number(r.q2 ?? 0), Number(r.q3 ?? 0), Number(r.q4 ?? 0)],
      total: Number(r.total ?? 0),
    }));
    return {
      mode: (finMatrixRaw.mode || 'year') as FinancialFilterMode,
      year: finMatrixRaw.year ?? finYear,
      periodTitle,
      columns,
      rows,
    };
  }, [finMatrixRaw, finYear, finPresetTitle]);

  const { data: prodMatrixData, loading: prodLoading, error: prodError } = useAsync(
    () => (availableTabs.length > 0 && tab === 'product-matrix' ? reportService.productMatrix(matrixQueryParams) : Promise.resolve(null)),
    [availableTabs.length, tab, matrixQueryParams],
  );

  const { data: empMatrixData, loading: empLoading, error: empError } = useAsync(
    () => (tab === 'employee-matrix' ? reportService.employeeMatrix(matrixQueryParams) : Promise.resolve(null)),
    [tab, matrixQueryParams],
  );

  const { data: cusMatrixData, loading: cusLoading, error: cusError } = useAsync(
    () => (tab === 'customer-matrix' ? reportService.customerMatrix(customerQueryParams) : Promise.resolve(null)),
    [tab, customerQueryParams],
  );

  const { data: locationData, loading: locLoading, error: locError } = useAsync(
    () =>
      tab === 'locations'
        ? reportService.locations({ from: locRange.from, to: locRange.to, limit: 100 })
        : Promise.resolve(null),
    [tab, locRange.from, locRange.to],
  );

  const normalizedSearch = searchText.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!prodMatrixData) return [];
    const list = normalizedSearch
      ? prodMatrixData.filter(
          (p) => p.productName.toLowerCase().includes(normalizedSearch) || String(p.productId) === normalizedSearch,
        )
      : [...prodMatrixData];

    if (matrixPeriod === 'year' && selectedQuarter >= 1 && selectedQuarter <= 4) {
      const key = `q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4';
      list.sort((a, b) => b[key] - a[key]);
    }
    return list;
  }, [prodMatrixData, normalizedSearch, matrixPeriod, selectedQuarter]);

  const filteredEmployees = useMemo(() => {
    if (!empMatrixData) return [];
    const list = normalizedSearch
      ? empMatrixData.filter(
          (e) => e.fullName.toLowerCase().includes(normalizedSearch) || String(e.employeeId) === normalizedSearch,
        )
      : [...empMatrixData];

    if (matrixPeriod === 'year' && selectedQuarter >= 1 && selectedQuarter <= 4) {
      const key = `q${selectedQuarter}` as 'q1' | 'q2' | 'q3' | 'q4';
      list.sort((a, b) => b[key] - a[key]);
    }
    return list;
  }, [empMatrixData, normalizedSearch, matrixPeriod, selectedQuarter]);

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
    if (!normalizedSearch) return locationData;
    return locationData.filter((l) => l.province.toLowerCase().includes(normalizedSearch));
  }, [locationData, normalizedSearch]);

  const top10Products = useMemo(() => filteredProducts.slice(0, 10), [filteredProducts]);
  const top10Employees = useMemo(() => filteredEmployees.slice(0, 10), [filteredEmployees]);
  const top10Customers = useMemo(() => filteredCustomers.slice(0, 10), [filteredCustomers]);
  const top10Locations = useMemo(() => filteredLocations.slice(0, 10), [filteredLocations]);

  async function handleExportExcel() {
    setExporting(true);
    try {
      if (tab === 'financial-matrix') {
        await reportService.exportExcel('financial-matrix', { ...finParams });
      } else if (tab === 'locations') {
        await reportService.exportExcel('locations', { from: locRange.from, to: locRange.to });
      } else if (tab === 'customer-matrix') {
        await reportService.exportExcel('customer-matrix', { ...customerQueryParams });
      } else {
        await reportService.exportExcel(tab, { ...matrixQueryParams });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vui lòng thử lại';
      window.alert('Lỗi xuất tệp Excel: ' + msg);
    } finally {
      setExporting(false);
    }
  }

  const selectableYears = [currentYear - 2, currentYear - 1, currentYear];

  function renderMatrixPeriodSelect(defaultLabel: string, include3ySeparate = true) {
    return (
      <select
        className="select"
        value={matrixPeriod}
        onChange={(e) => setMatrixPeriod(e.target.value as MatrixPeriodKey)}
        style={{ minWidth: 205 }}
      >
        <optgroup label="Tổng hợp">
          {include3ySeparate ? (
            <>
              <option value="year">{defaultLabel}</option>
              <option value="3y">3 năm gần nhất ({currentYear - 2}–{currentYear})</option>
            </>
          ) : (
            <option value="year">{defaultLabel}</option>
          )}
        </optgroup>
        <optgroup label="Thời gian gần đây">
          <option value="this_month">Tháng này</option>
          <option value="last_month">Tháng trước</option>
          <option value="3m">3 tháng gần nhất</option>
          <option value="6m">6 tháng gần nhất</option>
          <option value="9m">9 tháng gần nhất</option>
        </optgroup>
      </select>
    );
  }

  const prodPeriodText = activeMatrixPeriodLabel || (selectedQuarter > 0 ? `Quý ${selectedQuarter} / ${selectedYear}` : `Năm ${selectedYear}`);
  const empPeriodText = activeMatrixPeriodLabel || (selectedQuarter > 0 ? `Quý ${selectedQuarter} / ${selectedYear}` : `Năm ${selectedYear}`);
  const cusPeriodText = activeMatrixPeriodLabel || `${currentYear - 2} – ${currentYear}`;

  return (
    <>
      <PageHeader
        title="Báo cáo thống kê"
        actions={
          canPrintOrExport ? (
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
          ) : undefined
        }
      />

      {availableTabs.length === 0 ? (
        <div className="card">
          <p className="muted center pad">
            Tài khoản bộ phận Kho không có quyền xem báo cáo doanh thu. Vui lòng sử dụng mục Tồn kho, Thẻ kho và Kiểm kê.
          </p>
        </div>
      ) : (
        <div className="card report-card">
          <div className="no-print" style={{ marginBottom: 16 }}>
            <Tabs
              tabs={availableTabs}
              value={tab}
              onChange={(k) => {
                setTab(k as ReportKey);
                setMatrixPeriod('year');
                setSearchText('');
              }}
            />
          </div>

          {/* =====================================================================
              1. TỔNG THU CHI LỢI NHUẬN
             ===================================================================== */}
          {tab === 'financial-matrix' && (
            <div>
              <div className="report-toolbar no-print">
                <div className="report-toolbar__group">
                  <span className="report-toolbar__label">Kỳ thống kê:</span>
                  <select
                    className="select"
                    value={finOption}
                    onChange={(e) => setFinOption(e.target.value as FinPeriodOption)}
                    style={{ minWidth: 215 }}
                  >
                    <optgroup label="Tổng hợp">
                      <option value="3y">3 năm gần nhất ({currentYear - 2}–{currentYear})</option>
                      <option value="year">Theo Năm (Q1–Q4)</option>
                      <option value="quarter">Theo Quý (3 tháng)</option>
                      <option value="month">Theo Tháng (4 tuần)</option>
                    </optgroup>
                    <optgroup label="Thời gian gần đây">
                      <option value="this_month">Tháng này</option>
                      <option value="last_month">Tháng trước</option>
                      <option value="3m">3 tháng gần nhất</option>
                      <option value="6m">6 tháng gần nhất</option>
                      <option value="9m">9 tháng gần nhất</option>
                    </optgroup>
                    <optgroup label="Tùy chỉnh">
                      <option value="range">Từ ngày a → ngày b…</option>
                    </optgroup>
                  </select>

                  {(finOption === 'year' || finOption === 'quarter' || finOption === 'month') && (
                    <select
                      className="select"
                      value={finYear}
                      onChange={(e) => setFinYear(Number(e.target.value))}
                      style={{ minWidth: 112 }}
                    >
                      {selectableYears.map((y) => (
                        <option key={y} value={y}>Năm {y}</option>
                      ))}
                    </select>
                  )}

                  {finOption === 'quarter' && (
                    <select
                      className="select"
                      value={finQuarter}
                      onChange={(e) => setFinQuarter(Number(e.target.value))}
                      style={{ minWidth: 118 }}
                    >
                      {[1, 2, 3, 4].map((q) => (
                        <option key={q} value={q}>Quý {q} (Q{q})</option>
                      ))}
                    </select>
                  )}

                  {finOption === 'month' && (
                    <select
                      className="select"
                      value={finMonth}
                      onChange={(e) => setFinMonth(Number(e.target.value))}
                      style={{ minWidth: 118 }}
                    >
                      {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                        <option key={m} value={m}>Tháng {m}</option>
                      ))}
                    </select>
                  )}

                  {finOption === 'range' && (
                    <>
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
                        style={{ height: 36, padding: '0 14px' }}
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
                    </>
                  )}
                </div>

                {(finOption === '3y' || finOption === 'this_month' || finOption === 'last_month' || finOption === '3m' || finOption === '6m' || finOption === '9m') && (
                  <span className="period-badge">
                    📅 {fmtViDate(quickRanges[finOption].from)} → {fmtViDate(quickRanges[finOption].to)}
                  </span>
                )}
              </div>

              <LoadState
                loading={finLoading}
                error={finError}
                empty={!finLoading && (!finMatrixData || finMatrixData.rows.length === 0)}
              />

              {finMatrixData && (
                <div className="report-view">
                  <div className="report-panel report-panel--table">
                    <TableCardHeader title="Bảng tổng hợp Thu – Chi – Lợi nhuận" period={finMatrixData.periodTitle} />
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ minWidth: 110 }}>Chỉ tiêu</th>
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
                                className={isProfit ? 'table-total-row' : undefined}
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

                  <FinancialComboChart data={finMatrixData} />
                </div>
              )}
            </div>
          )}

          {/* =====================================================================
              2. SẢN PHẨM
             ===================================================================== */}
          {tab === 'product-matrix' && (
            <div>
              <div className="report-toolbar no-print">
                <div className="report-toolbar__group">
                  <span className="report-toolbar__label">Kỳ thống kê:</span>
                  {renderMatrixPeriodSelect('Theo năm (4 quý Q1–Q4)')}

                  {matrixPeriod === 'year' ? (
                    <>
                      <select
                        className="select"
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        style={{ minWidth: 112 }}
                      >
                        {selectableYears.map((y) => (
                          <option key={y} value={y}>Năm {y}</option>
                        ))}
                      </select>

                      <select
                        className="select"
                        value={selectedQuarter}
                        onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                        style={{ minWidth: 140 }}
                      >
                        <option value={0}>Cả 4 quý (Q1–Q4)</option>
                        <option value={1}>Quý 1 (Q1)</option>
                        <option value={2}>Quý 2 (Q2)</option>
                        <option value={3}>Quý 3 (Q3)</option>
                        <option value={4}>Quý 4 (Q4)</option>
                      </select>
                    </>
                  ) : (
                    <span className="period-badge">
                      📅 {fmtViDate(quickRanges[matrixPeriod].from)} → {fmtViDate(quickRanges[matrixPeriod].to)}
                    </span>
                  )}
                </div>

                <input
                  className="search report-toolbar__search"
                  placeholder="Tìm nhanh sản phẩm..."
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
                <div className="report-view">
                  <div className="report-panel report-panel--table">
                    <TableCardHeader title="Thống kê theo Sản phẩm" period={prodPeriodText} />
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Sản phẩm</th>
                            {matrixPeriod === 'year' ? (
                              [1, 2, 3, 4].map((q) => (
                                <th
                                  key={q}
                                  className="num"
                                  style={selectedQuarter === q ? { color: '#2563eb', background: '#eff6ff' } : undefined}
                                >
                                  Q{q}
                                </th>
                              ))
                            ) : matrixPeriod === '3y' ? (
                              threeYearList.map((y) => (
                                <th key={y} className="num">{y}</th>
                              ))
                            ) : (
                              <th className="num">Tỷ trọng</th>
                            )}
                            <th className="num font-bold">{matrixPeriod === '3y' ? 'Tổng cộng' : 'Tổng tiền'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const sumTop10 = top10Products.reduce((s, x) => s + x.total, 0) || 1;
                            return top10Products.map((p: ProductMatrixRow, idx: number) => {
                              const rank = idx + 1;
                              const pct = Math.round((p.total / sumTop10) * 1000) / 10;
                              return (
                                <tr key={p.productId}>
                                  <td>
                                    <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                      #{rank}
                                    </span>
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <span className="no-print">
                                        <Thumb src={p.imageUrl} alt={p.productName} />
                                      </span>
                                      <strong>{p.productName}</strong>
                                    </div>
                                  </td>
                                  {matrixPeriod === 'year' ? (
                                    <>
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
                                    </>
                                  ) : matrixPeriod === '3y' ? (
                                    threeYearList.map((y) => (
                                      <td key={y} className="num">{formatVnd(p.years?.[String(y)] ?? 0)}</td>
                                    ))
                                  ) : (
                                    <td className="num">{pct}%</td>
                                  )}
                                  <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(p.total)}</td>
                                </tr>
                              );
                            });
                          })()}
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng</td>
                            {matrixPeriod === 'year' ? (
                              <>
                                <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q1, 0))}</td>
                                <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q2, 0))}</td>
                                <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q3, 0))}</td>
                                <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q4, 0))}</td>
                              </>
                            ) : matrixPeriod === '3y' ? (
                              threeYearList.map((y) => (
                                <td key={y} className="num">
                                  {formatVnd(top10Products.reduce((s, x) => s + (x.years?.[String(y)] ?? 0), 0))}
                                </td>
                              ))
                            ) : (
                              <td className="num">100%</td>
                            )}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Products.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <ProductQuarterChart
                    items={filteredProducts}
                    year={selectedYear}
                    selectedQuarter={selectedQuarter}
                    periodLabel={activeMatrixPeriodLabel}
                    threeYears={matrixPeriod === '3y' ? threeYearList : undefined}
                  />
                </div>
              )}
            </div>
          )}

          {/* =====================================================================
              3. NHÂN VIÊN
             ===================================================================== */}
          {tab === 'employee-matrix' && (
            <div>
              <div className="report-toolbar no-print">
                <div className="report-toolbar__group">
                  <span className="report-toolbar__label">Kỳ thống kê:</span>
                  {renderMatrixPeriodSelect('Theo năm (4 quý Q1–Q4)')}

                  {matrixPeriod === 'year' ? (
                    <>
                      <select
                        className="select"
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        style={{ minWidth: 112 }}
                      >
                        {selectableYears.map((y) => (
                          <option key={y} value={y}>Năm {y}</option>
                        ))}
                      </select>

                      <select
                        className="select"
                        value={selectedQuarter}
                        onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                        style={{ minWidth: 140 }}
                      >
                        <option value={0}>Cả 4 quý (Q1–Q4)</option>
                        <option value={1}>Quý 1 (Q1)</option>
                        <option value={2}>Quý 2 (Q2)</option>
                        <option value={3}>Quý 3 (Q3)</option>
                        <option value={4}>Quý 4 (Q4)</option>
                      </select>
                    </>
                  ) : (
                    <span className="period-badge">
                      📅 {fmtViDate(quickRanges[matrixPeriod].from)} → {fmtViDate(quickRanges[matrixPeriod].to)}
                    </span>
                  )}
                </div>

                <input
                  className="search report-toolbar__search"
                  placeholder="Tìm nhanh nhân viên..."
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
                <div className="report-view">
                  <div className="report-panel report-panel--table">
                    <TableCardHeader title="Thống kê theo Nhân viên" period={empPeriodText} />
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Nhân viên</th>
                            {matrixPeriod === 'year' ? (
                              [1, 2, 3, 4].map((q) => (
                                <th
                                  key={q}
                                  className="num"
                                  style={selectedQuarter === q ? { color: '#2563eb', background: '#eff6ff' } : undefined}
                                >
                                  Q{q}
                                </th>
                              ))
                            ) : matrixPeriod === '3y' ? (
                              threeYearList.map((y) => (
                                <th key={y} className="num">{y}</th>
                              ))
                            ) : (
                              <th className="num">Tỷ trọng</th>
                            )}
                            <th className="num font-bold">Tổng cộng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const sumTop10 = top10Employees.reduce((s, x) => s + x.total, 0) || 1;
                            return top10Employees.map((emp: EmployeeMatrixRow, idx: number) => {
                              const rank = idx + 1;
                              const pct = Math.round((emp.total / sumTop10) * 1000) / 10;
                              return (
                                <tr key={emp.employeeId}>
                                  <td>
                                    <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                      #{rank}
                                    </span>
                                  </td>
                                  <td><strong>{emp.fullName}</strong></td>
                                  {matrixPeriod === 'year' ? (
                                    <>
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
                                    </>
                                  ) : matrixPeriod === '3y' ? (
                                    threeYearList.map((y) => (
                                      <td key={y} className="num">{formatVnd(emp.years?.[String(y)] ?? 0)}</td>
                                    ))
                                  ) : (
                                    <td className="num">{pct}%</td>
                                  )}
                                  <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(emp.total)}</td>
                                </tr>
                              );
                            });
                          })()}
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng</td>
                            {matrixPeriod === 'year' ? (
                              <>
                                <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q1, 0))}</td>
                                <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q2, 0))}</td>
                                <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q3, 0))}</td>
                                <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q4, 0))}</td>
                              </>
                            ) : matrixPeriod === '3y' ? (
                              threeYearList.map((y) => (
                                <td key={y} className="num">
                                  {formatVnd(top10Employees.reduce((s, x) => s + (x.years?.[String(y)] ?? 0), 0))}
                                </td>
                              ))
                            ) : (
                              <td className="num">100%</td>
                            )}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Employees.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <EmployeeQuarterChart
                    items={filteredEmployees}
                    year={selectedYear}
                    selectedQuarter={selectedQuarter}
                    periodLabel={activeMatrixPeriodLabel}
                    threeYears={matrixPeriod === '3y' ? threeYearList : undefined}
                  />
                </div>
              )}
            </div>
          )}

          {/* =====================================================================
              4. KHÁCH HÀNG
             ===================================================================== */}
          {tab === 'customer-matrix' && (
            <div>
              <div className="report-toolbar no-print">
                <div className="report-toolbar__group">
                  <span className="report-toolbar__label">Kỳ thống kê:</span>
                  {renderMatrixPeriodSelect(`3 năm gần nhất (${currentYear - 2}–${currentYear})`, false)}

                  {matrixPeriod === 'year' ? (
                    <span className="period-badge">
                      📅 {fmtViDate(threeYearStart)} → {fmtViDate(todayStr)}
                    </span>
                  ) : (
                    <span className="period-badge">
                      📅 {fmtViDate(quickRanges[matrixPeriod].from)} → {fmtViDate(quickRanges[matrixPeriod].to)}
                    </span>
                  )}
                </div>

                <input
                  className="search report-toolbar__search"
                  placeholder="Tìm tên hoặc SĐT khách hàng..."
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
                <div className="report-view">
                  <div className="report-panel report-panel--table">
                    <TableCardHeader title="Thống kê theo Khách hàng" period={cusPeriodText} />
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 46 }}>Hạng</th>
                            <th>Khách hàng</th>
                            {matrixPeriod === 'year' ? (
                              cusMatrixData.years.map((y) => (
                                <th key={y} className="num">{y}</th>
                              ))
                            ) : (
                              <th className="num">Tỷ trọng</th>
                            )}
                            <th className="num font-bold">Tổng cộng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const sumTop10 = top10Customers.reduce((s, x) => s + x.total, 0) || 1;
                            return top10Customers.map((c: CustomerMatrixRow, idx: number) => {
                              const rank = idx + 1;
                              const pct = Math.round((c.total / sumTop10) * 1000) / 10;
                              return (
                                <tr key={c.customerId}>
                                  <td>
                                    <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                      #{rank}
                                    </span>
                                  </td>
                                  <td>
                                    <strong>{c.fullName}</strong>
                                    {c.phone && <div className="muted small no-print">{c.phone}</div>}
                                  </td>
                                  {matrixPeriod === 'year' ? (
                                    cusMatrixData.years.map((y) => (
                                      <td key={y} className="num">{formatVnd(c.years[String(y)] ?? 0)}</td>
                                    ))
                                  ) : (
                                    <td className="num">{pct}%</td>
                                  )}
                                  <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(c.total)}</td>
                                </tr>
                              );
                            });
                          })()}
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng</td>
                            {matrixPeriod === 'year' ? (
                              cusMatrixData.years.map((y) => (
                                <td key={y} className="num">
                                  {formatVnd(top10Customers.reduce((s, c) => s + (c.years[String(y)] ?? 0), 0))}
                                </td>
                              ))
                            ) : (
                              <td className="num">100%</td>
                            )}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Customers.reduce((s, c) => s + c.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <CustomerYearsChart
                    report={cusMatrixData}
                    items={filteredCustomers}
                    periodLabel={activeMatrixPeriodLabel}
                  />
                </div>
              )}
            </div>
          )}

          {/* =====================================================================
              5. ĐỊA ĐIỂM
             ===================================================================== */}
          {tab === 'locations' && (
            <div>
              <div className="report-toolbar no-print">
                <div className="report-toolbar__group">
                  <span className="report-toolbar__label">Kỳ thống kê:</span>
                  <select
                    className="select"
                    value={locOption}
                    onChange={(e) => setLocOption(e.target.value as LocPeriodOption)}
                    style={{ minWidth: 205 }}
                  >
                    <optgroup label="Tổng hợp">
                      <option value="3y">3 năm gần nhất ({currentYear - 2}–{currentYear})</option>
                    </optgroup>
                    <optgroup label="Thời gian gần đây">
                      <option value="this_month">Tháng này</option>
                      <option value="last_month">Tháng trước</option>
                      <option value="3m">3 tháng gần nhất</option>
                      <option value="6m">6 tháng gần nhất</option>
                      <option value="9m">9 tháng gần nhất</option>
                    </optgroup>
                    <optgroup label="Theo năm">
                      <option value="y0">Năm {currentYear}</option>
                      <option value="y1">Năm {currentYear - 1}</option>
                      <option value="y2">Năm {currentYear - 2}</option>
                    </optgroup>
                    <optgroup label="Tùy chỉnh">
                      <option value="custom">Tùy chọn khoảng ngày…</option>
                    </optgroup>
                  </select>

                  {locOption === 'custom' ? (
                    <>
                      <label className="date-filter">
                        Từ{' '}
                        <input
                          type="date"
                          value={locCustomDraft.from}
                          onChange={(e) => setLocCustomDraft((d) => ({ ...d, from: e.target.value }))}
                        />
                      </label>
                      <label className="date-filter">
                        Đến{' '}
                        <input
                          type="date"
                          value={locCustomDraft.to}
                          onChange={(e) => setLocCustomDraft((d) => ({ ...d, to: e.target.value }))}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn--primary"
                        style={{ height: 36, padding: '0 14px' }}
                        onClick={() => {
                          if (!locCustomDraft.from || !locCustomDraft.to) {
                            window.alert('Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc');
                            return;
                          }
                          if (locCustomDraft.from > locCustomDraft.to) {
                            window.alert('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
                            return;
                          }
                          setLocCustomApplied(locCustomDraft);
                        }}
                      >
                        Áp dụng
                      </button>
                    </>
                  ) : (
                    <span className="period-badge">
                      📅 {fmtViDate(locRange.from)} → {fmtViDate(locRange.to)}
                    </span>
                  )}
                </div>

                <input
                  className="search report-toolbar__search"
                  placeholder="Tìm nhanh Tỉnh / Thành phố..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>

              <LoadState
                loading={locLoading}
                error={locError}
                empty={!locLoading && filteredLocations.length === 0}
                emptyText="Không có dữ liệu đơn hàng giao thành công trong khoảng thời gian này"
              />

              {filteredLocations.length > 0 && (
                <div className="report-view">
                  <div className="report-panel report-panel--table">
                    <TableCardHeader title="Thống kê theo Địa điểm" period={locRange.label} />
                    <div className="table-wrap">
                      <table className="table table--compact">
                        <thead>
                          <tr>
                            <th style={{ width: 52 }}>Hạng</th>
                            <th>Tỉnh / Thành phố</th>
                            {locOption === '3y' ? (
                              threeYearList.map((y) => (
                                <th key={y} className="num">{y}</th>
                              ))
                            ) : (
                              <>
                                <th className="num">Số đơn</th>
                                <th className="num">Tỷ trọng</th>
                              </>
                            )}
                            <th className="num font-bold">{locOption === '3y' ? 'Tổng cộng' : 'Tổng tiền'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {top10Locations.map((loc: LocationReport, idx: number) => {
                            const rank = idx + 1;
                            return (
                              <tr key={loc.province}>
                                <td>
                                  <span className={`badge ${rank === 1 ? 'badge--ok' : rank <= 3 ? 'role--sales' : 'badge--muted'}`}>
                                    #{rank}
                                  </span>
                                </td>
                                <td><strong>{loc.province}</strong></td>
                                {locOption === '3y' ? (
                                  threeYearList.map((y) => (
                                    <td key={y} className="num">{formatVnd(loc.years?.[String(y)] ?? 0)}</td>
                                  ))
                                ) : (
                                  <>
                                    <td className="num">{formatNumber(loc.orders)}</td>
                                    <td className="num">{loc.percentage}%</td>
                                  </>
                                )}
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(loc.revenue)}</td>
                              </tr>
                            );
                          })}
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng</td>
                            {locOption === '3y' ? (
                              threeYearList.map((y) => (
                                <td key={y} className="num">
                                  {formatVnd(top10Locations.reduce((s, x) => s + (x.years?.[String(y)] ?? 0), 0))}
                                </td>
                              ))
                            ) : (
                              <>
                                <td className="num">{formatNumber(top10Locations.reduce((s, x) => s + x.orders, 0))}</td>
                                <td className="num">
                                  {Math.min(100, Math.round(top10Locations.reduce((s, x) => s + x.percentage, 0) * 10) / 10)}%
                                </td>
                              </>
                            )}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Locations.reduce((s, x) => s + x.revenue, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <LocationCharts
                    items={filteredLocations}
                    periodLabel={locRange.label}
                    threeYears={locOption === '3y' ? threeYearList : undefined}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

import { useMemo, useState } from 'react';
import { reportService } from '../../services/report.service';
import { useAuthStore } from '../../store/useAuthStore';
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
import { SearchBar } from '../common/SearchBar';
import { LoadState, StatCard, Tabs, Thumb } from '../common/Widgets';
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

const PRINT_TITLES: Record<string, string> = {
  'financial-matrix': 'BÁO CÁO TỔNG HỢP THU – CHI – LỢI NHUẬN',
  'product-matrix': 'BÁO CÁO THỐNG KÊ DOANH THU THEO SẢN PHẨM',
  'employee-matrix': 'BÁO CÁO THỐNG KÊ DOANH SỐ THEO NHÂN VIÊN',
  'customer-matrix': 'BÁO CÁO THỐNG KÊ CHI TIÊU THEO KHÁCH HÀNG',
  locations: 'BÁO CÁO THỐNG KÊ DOANH THU THEO ĐỊA ĐIỂM',
};

export function ReportsManager({ role }: Props) {
  const user = useAuthStore((s) => s.user);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentQuarter = Math.floor(now.getMonth() / 3) + 1;

  const threeYearStart = `${currentYear - 2}-01-01`;
  const todayStr = ymd(now);

  const canPrintOrExport = role === 'ADMIN';

  // Phân quyền thực tế:
  // - ADMIN: Toàn bộ 5 bảng thống kê + In PDF / Xuất Excel
  // - SALES: Chỉ xem báo cáo Sản phẩm (để tư vấn bán hàng), KHÔNG xem tài chính/nhân sự/tệp KH và KHÔNG xuất file
  // - WAREHOUSE: Không truy cập báo cáo doanh thu (đã có trang Tồn kho, Thẻ kho, Kiểm kê riêng)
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

  // Bộ lọc cho Tab 1: Tổng thu chi lợi nhuận
  const [finMode, setFinMode] = useState<FinancialFilterMode>('year');
  const [finYear, setFinYear] = useState<number>(currentYear);
  const [finQuarter, setFinQuarter] = useState<number>(currentQuarter);
  const [finMonth, setFinMonth] = useState<number>(currentMonth);
  const [finRangeDraft, setFinRangeDraft] = useState({ from: `${currentYear}-01-01`, to: todayStr });
  const [finRangeApplied, setFinRangeApplied] = useState({ from: `${currentYear}-01-01`, to: todayStr });

  // Bộ lọc chung cho Sản phẩm, Nhân viên, Khách hàng
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(0);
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
    () => (availableTabs.length > 0 && tab === 'product-matrix' ? reportService.productMatrix(selectedYear) : Promise.resolve(null)),
    [availableTabs.length, tab, selectedYear],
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

  // Mỗi bảng thống kê cố định hiển thị Top 10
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

  // Mô tả kỳ báo cáo hiện hành cho tiêu đề PDF khi in
  const printPeriodSubtitle = useMemo(() => {
    if (tab === 'financial-matrix') {
      const modeLabel =
        finMode === 'year'
          ? 'Theo Năm (4 Quý)'
          : finMode === 'quarter'
            ? 'Theo Quý (3 Tháng)'
            : finMode === 'month'
              ? 'Theo Tháng (4 Tuần)'
              : 'Theo khoảng ngày tùy chọn';
      return `Kỳ báo cáo: ${finMatrixData?.periodTitle ?? `Năm ${finYear}`} • Chế độ: ${modeLabel}`;
    }
    if (tab === 'product-matrix' || tab === 'employee-matrix') {
      const qTxt = selectedQuarter === 0 ? 'Cả 4 quý (Q1–Q4)' : `Quý ${selectedQuarter} (Q${selectedQuarter})`;
      return `Kỳ báo cáo: Năm ${selectedYear} • Phạm vi: ${qTxt}`;
    }
    if (tab === 'customer-matrix') {
      const yRange = cusMatrixData?.years?.join(' – ') ?? `${selectedYear - 2} – ${selectedYear}`;
      return `Chu kỳ thống kê 3 năm liên tiếp: ${yRange}`;
    }
    return `Khoảng thời gian: Từ ${locApplied.from} đến ${locApplied.to}`;
  }, [tab, finMode, finMatrixData, finYear, selectedYear, selectedQuarter, cusMatrixData, locApplied.from, locApplied.to]);

  const selectableYears = [currentYear - 2, currentYear - 1, currentYear];
  const todayFormatted = `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;

  return (
    <>
      {/* TIÊU ĐỀ BÁO CÁO CHUYÊN NGHIỆP CHỈ HIỂN THỊ KHI IN / XUẤT PDF */}
      <div className="print-only print-header">
        <div className="print-header__top">
          <div className="print-header__brand">
            <div className="print-header__logo">SHOESTORE</div>
            <div className="print-header__org">HỆ THỐNG QUẢN LÝ BÁN LẺ GIÀY THỂ THAO</div>
            <div className="print-header__addr">Website: shoestore.vn • Báo cáo quản trị định kỳ (M15)</div>
          </div>
          <div className="print-header__meta">
            <div><strong>Thời gian xuất:</strong> {now.toLocaleString('vi-VN')}</div>
            <div><strong>Người lập biểu:</strong> {user?.fullName || 'Quản trị viên'}</div>
            <div><strong>Đơn vị tính:</strong> Việt Nam Đồng (VNĐ)</div>
          </div>
        </div>
        <div className="print-header__title-box">
          <h1>{PRINT_TITLES[tab] || 'BÁO CÁO THỐNG KÊ QUẢN TRỊ'}</h1>
          <p>{printPeriodSubtitle}</p>
        </div>
      </div>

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
              className="no-print"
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

                  <FinancialComboChart data={finMatrixData} />
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            2. SẢN PHẨM (BẢNG TOP 10 SẢN PHẨM + BIỂU ĐỒ TOP 5 SẢN PHẨM)
           ===================================================================== */}
        {tab === 'product-matrix' && (
          <div>
            <div
              className="no-print"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}
            >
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
                    hint="Bảng mặc định Top 10 • Biểu đồ Top 5"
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
                      Bảng tổng tiền hóa đơn theo Sản phẩm — Năm {selectedYear}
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
                          {top10Products.map((p: ProductMatrixRow, idx: number) => {
                            const rank = idx + 1;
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
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng (Top {top10Products.length} SP)</td>
                            <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q1, 0))}</td>
                            <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q2, 0))}</td>
                            <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q3, 0))}</td>
                            <td className="num">{formatVnd(top10Products.reduce((s, x) => s + x.q4, 0))}</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Products.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <ProductQuarterChart items={filteredProducts} year={selectedYear} selectedQuarter={selectedQuarter} />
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
            <div
              className="no-print"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}
            >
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
                    hint="Bảng mặc định Top 10 • Biểu đồ Top 5"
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
                      Bảng tổng tiền hóa đơn theo Nhân viên — Năm {selectedYear}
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
                          {top10Employees.map((emp: EmployeeMatrixRow, idx: number) => {
                            const rank = idx + 1;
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
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng (Top {top10Employees.length} NV)</td>
                            <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q1, 0))}</td>
                            <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q2, 0))}</td>
                            <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q3, 0))}</td>
                            <td className="num">{formatVnd(top10Employees.reduce((s, x) => s + x.q4, 0))}</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Employees.reduce((s, x) => s + x.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <EmployeeQuarterChart items={filteredEmployees} year={selectedYear} selectedQuarter={selectedQuarter} />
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
            <div
              className="no-print"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}
            >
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
                      Bảng tổng tiền hóa đơn theo Khách hàng ({cusMatrixData.years.join(' – ')})
                    </h4>
                    <p className="report-panel__sub">
                      So sánh sức mua của từng khách hàng qua 3 năm liên tiếp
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
                          {top10Customers.map((c: CustomerMatrixRow, idx: number) => {
                            const rank = idx + 1;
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
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng (Top {top10Customers.length} KH)</td>
                            {cusMatrixData.years.map((y) => (
                              <td key={y} className="num">
                                {formatVnd(top10Customers.reduce((s, c) => s + (c.years[String(y)] ?? 0), 0))}
                              </td>
                            ))}
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Customers.reduce((s, c) => s + c.total, 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <CustomerYearsChart report={cusMatrixData} items={filteredCustomers} />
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
            <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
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
                      Sắp xếp giảm dần theo tổng tiền hóa đơn giao thành công ({filteredLocations.length} địa điểm)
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
                                <td className="num">{formatNumber(loc.orders)} đơn</td>
                                <td className="num font-bold" style={{ color: '#059669' }}>{formatVnd(loc.revenue)}</td>
                                <td className="num">
                                  <span className="badge badge--ok">{loc.percentage}%</span>
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="table-total-row">
                            <td colSpan={2}>Tổng cộng (Top {top10Locations.length} địa điểm)</td>
                            <td className="num">{formatNumber(top10Locations.reduce((s, x) => s + x.orders, 0))} đơn</td>
                            <td className="num" style={{ color: '#2563eb' }}>
                              {formatVnd(top10Locations.reduce((s, x) => s + x.revenue, 0))}
                            </td>
                            <td className="num">
                              {Math.min(100, Math.round(top10Locations.reduce((s, x) => s + x.percentage, 0) * 10) / 10)}%
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <LocationCharts items={filteredLocations} />
                </div>
              </>
            )}
          </div>
        )}
      </div>
      )}

      {/* CHÂN TRANG CHỮ KÝ CHỈ HIỂN THỊ KHI IN / XUẤT PDF */}
      <div className="print-only print-footer">
        <div className="print-footer__date">{todayFormatted}</div>
        <div className="print-footer__signs">
          <div className="print-footer__col">
            <strong>Người lập biểu</strong>
            <span>(Ký, ghi rõ họ tên)</span>
            <div className="print-footer__signer">{user?.fullName || ''}</div>
          </div>
          <div className="print-footer__col">
            <strong>Kế toán / Kiểm soát</strong>
            <span>(Ký, ghi rõ họ tên)</span>
          </div>
          <div className="print-footer__col">
            <strong>Quản lý cửa hàng</strong>
            <span>(Ký, đóng dấu)</span>
          </div>
        </div>
      </div>
    </>
  );
}

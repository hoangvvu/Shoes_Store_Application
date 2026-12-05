import { useEffect, useState } from 'react';
import { receiptService, supplierService } from '../../services/inventory.service';
import type { ReceiptListItem, Supplier } from '../../types/inventory';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { getErrorMessage } from '../../utils/error';
import { formatDateTime, formatNumber, formatVnd, lastDays } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { FilterPanel } from '../common/FilterPanel';
import { DetailColumn, PagerNumbers } from '../common/MasterDetail';
import { ReceiptCreateModal } from './ReceiptCreateModal';
import { ReceiptDetailPanel } from './ReceiptDetailPanel';

/** Số dòng mỗi trang (đủ lấp đầy bảng). */
const SIZE = 15;
const DEFAULT_RANGE = lastDays(60);

interface Props {
  canDelete?: boolean;
}

interface ReceiptFilters {
  from: string;
  to: string;
  supplierId: string;
  status: 'ALL' | 'ACTIVE' | 'DELETED';
  keyword: string;
}

const EMPTY_RECEIPT_FILTERS: ReceiptFilters = {
  from: DEFAULT_RANGE.from,
  to: DEFAULT_RANGE.to,
  supplierId: '',
  status: 'ALL',
  keyword: '',
};

/** Tách cột "Tổng tiền" (căn phải) khỏi cột "Nhà cung cấp" (căn trái) bên cạnh. */
const AMOUNT_CELL = {
  paddingRight: 24,
  whiteSpace: 'nowrap',
  overflow: 'visible',
  textOverflow: 'clip',
} as const;
const AFTER_AMOUNT_CELL = { paddingLeft: 24 } as const;

type SetFn = (k: keyof ReceiptFilters) => (e: { target: { value: string } }) => void;

/** M5 #3, #5 – Phiếu nhập kho: danh sách bên trái, cột "Chi tiết" bên phải (không còn modal chi tiết). */
export function ReceiptManager({ canDelete = true }: Props) {
  const { draft, applied, page, setPage, set, apply } = useSearchFilters<ReceiptFilters>(EMPTY_RECEIPT_FILTERS);
  const setField = set as unknown as SetFn;

  const [createModal, setCreateModal] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rev, setRev] = useState(0);
  const [clearing, setClearing] = useState(false);

  const { data: suppliers } = useAsync(() => supplierService.list({ page: 1, size: 100 }), []);

  const { data, loading, error, reload } = useAsync(
    () =>
      receiptService.list({
        from: applied.from || undefined,
        to: applied.to || undefined,
        supplierId: applied.supplierId ? Number(applied.supplierId) : undefined,
        status: applied.status !== 'ALL' ? applied.status : undefined,
        page,
        size: SIZE,
      }),
    [applied, page],
  );

  useEffect(() => {
    if (!clearing) return;
    apply();
    setClearing(false);
  }, [clearing, apply]);

  function clearFilters() {
    (Object.keys(EMPTY_RECEIPT_FILTERS) as (keyof ReceiptFilters)[]).forEach((k) =>
      setField(k)({ target: { value: EMPTY_RECEIPT_FILTERS[k] } }));
    setClearing(true);
  }

  function handleSearch() {
    if (draft.from && draft.to && draft.from > draft.to) {
      window.alert('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
      return;
    }
    setSelectedId(null);
    apply();
  }

  async function removeReceipt(id: number, supplierName: string) {
    const reason = window.prompt(
      `Xóa mềm phiếu nhập #${id} từ "${supplierName}"?\nThao tác này sẽ ghi bút toán hoàn tác (IMPORT_REVERSAL) trừ lại tồn kho tương ứng.\nVui lòng nhập lý do hủy:`,
    );
    if (!reason || !reason.trim()) return;

    try {
      await receiptService.remove(id, reason.trim());
      setRev((r) => r + 1);
      await reload();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  // Tìm kiếm theo mã phiếu / nhà cung cấp / người lập (lọc trên dữ liệu đã tải của trang hiện tại).
  const kw = applied.keyword.trim().toLowerCase().replace(/^#/, '');
  const items: ReceiptListItem[] = (data?.items ?? []).filter(
    (r) =>
      !kw ||
      String(r.receiptId).includes(kw) ||
      (r.supplierName ?? '').toLowerCase().includes(kw) ||
      (r.employeeName ?? '').toLowerCase().includes(kw),
  );
  const activeTotalAmount = items.filter((r) => !r.isDeleted).reduce((s, r) => s + r.totalAmount, 0);
  const activeTotalQty = items.filter((r) => !r.isDeleted).reduce((s, r) => s + (r.totalQuantity || 0), 0);

  return (
    <>
      <div className="list-actions">
        <button className="btn btn--primary" onClick={() => setCreateModal(true)}>+ Lập phiếu nhập kho</button>
      </div>

      <FilterPanel
        placeholder="Tìm theo mã phiếu, nhà cung cấp, người lập…"
        value={draft.keyword}
        onChange={(v) => setField('keyword')({ target: { value: v } })}
        onSearch={handleSearch}
        onClear={clearFilters}
        summary={
          <>
            Tổng của bộ lọc: <strong>{data ? data.total : '…'}</strong> phiếu · Nhập hiệu lực (trang này):{' '}
            <strong>{formatNumber(activeTotalQty)} đôi</strong> · <strong>{formatVnd(activeTotalAmount)}</strong>
          </>
        }
        advanced={
          <>
            <label className="fp__field">Từ ngày
              <input type="date" value={draft.from} onChange={set('from')} />
            </label>
            <label className="fp__field">Đến ngày
              <input type="date" value={draft.to} onChange={set('to')} />
            </label>
            <label className="fp__field">Nhà cung cấp
              <select className="select" value={draft.supplierId} onChange={set('supplierId')} aria-label="Lọc nhà cung cấp">
                <option value="">Tất cả nhà cung cấp</option>
                {suppliers?.items.map((s: Supplier) => (
                  <option key={s.supplierId} value={String(s.supplierId)}>{s.supplierName}</option>
                ))}
              </select>
            </label>
            <label className="fp__field">Trạng thái
              <select className="select" value={draft.status} onChange={set('status')} aria-label="Lọc trạng thái phiếu">
                <option value="ALL">Tất cả trạng thái</option>
                <option value="ACTIVE">Hiệu lực (Hoàn thành)</option>
                <option value="DELETED">Đã hủy (Hoàn tác tồn)</option>
              </select>
            </label>
          </>
        }
      />

      <div className={`md-layout${selectedId === null ? ' md-layout--solo' : ''}`}>
        <section className="card md-col">
          {error && <p className="form-error" style={{ margin: 12 }}>{error}</p>}
          <div className="md-scroll">
            <table className="table md-table md-table--fixed">
              <colgroup>
                {/* Mã phiếu | Thời gian nhập | Tổng tiền | Nhà cung cấp | Người lập | Trạng thái | SL nhập */}
                <col style={{ width: '7%' }} /><col style={{ width: '14%' }} /><col style={{ width: '18%' }} />
                <col style={{ width: '22%' }} /><col style={{ width: '14%' }} /><col style={{ width: '13%' }} />
                <col style={{ width: '12%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Mã phiếu</th><th>Thời gian nhập</th><th className="num" style={AMOUNT_CELL}>Tổng tiền</th>
                  <th style={AFTER_AMOUNT_CELL}>Nhà cung cấp</th><th>Người lập</th><th>Trạng thái</th><th className="num">SL nhập</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={7} className="muted center">Đang tải…</td></tr>}
                {!loading && items.length === 0 && <tr><td colSpan={7} className="muted center">Không có phiếu nhập kho nào trong kỳ</td></tr>}
                {!loading &&
                  items.map((r) => (
                    <tr
                      key={r.receiptId}
                      className={r.receiptId === selectedId ? 'is-selected' : ''}
                      style={r.isDeleted ? { opacity: 0.75 } : undefined}
                      onClick={() => setSelectedId(r.receiptId)}
                    >
                      <td><strong>#{r.receiptId}</strong></td>
                      <td>{formatDateTime(r.receiptDate)}</td>
                      <td className="num" style={AMOUNT_CELL}>
                        <strong style={r.isDeleted ? { color: '#94a3b8', textDecoration: 'line-through' } : { color: '#059669' }}>
                          {formatVnd(r.totalAmount)}
                        </strong>
                      </td>
                      <td style={AFTER_AMOUNT_CELL}><strong>{r.supplierName}</strong></td>
                      <td>{r.employeeName}</td>
                      <td><span className={`badge ${r.isDeleted ? 'badge--danger' : 'badge--ok'}`}>{r.isDeleted ? 'Đã hủy' : 'Hoàn thành'}</span></td>
                      <td className="num">{r.totalQuantity ? `${formatNumber(r.totalQuantity)} đôi` : `${r.itemCount} dòng`}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <PagerNumbers page={data?.page ?? page} totalPages={data?.totalPages ?? 1} onChange={setPage} />
        </section>

        {selectedId !== null && (
          <DetailColumn onClose={() => setSelectedId(null)}>
            <ReceiptDetailPanel receiptId={selectedId} rev={rev} canDelete={canDelete} onDelete={removeReceipt} />
          </DetailColumn>
        )}
      </div>

      {createModal && (
        <ReceiptCreateModal
          onClose={() => setCreateModal(false)}
          onSaved={() => {
            setCreateModal(false);
            void reload();
          }}
        />
      )}
    </>
  );
}

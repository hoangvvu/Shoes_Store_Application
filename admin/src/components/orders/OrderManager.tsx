import { type ChangeEvent, useCallback, useEffect, useState } from 'react';
import { orderService } from '../../services/order.service';
import type { Paged } from '../../types/customer';
import type { Channel, OrderListItem, OrderStatus } from '../../types/order';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { getErrorMessage } from '../../utils/error';
import { formatDateTime, formatVnd } from '../../utils/format';
import { PAYMENT_STATUS_LABEL, STATUS_OPTIONS } from '../../utils/order';
import { FilterPanel } from '../common/FilterPanel';
import { PageNumbers } from '../tables/PageNumbers';
import { OrderDetailPanel } from './OrderDetailPanel';
import { OrderStatusBadge } from './OrderStatusBadge';

const SIZE = 15;

interface Filters {
  q: string;
  status: string;
  channel: string;
  from: string;
  to: string;
}
const EMPTY: Filters = { q: '', status: '', channel: '', from: '', to: '' };

/** Danh sách đơn dùng chung cho Admin và Bán hàng; chi tiết hiện ở ô bên phải khi bấm vào dòng. */
export function OrderManager(_props: { basePath?: string }) {
  const { draft, applied, page, setPage, set, apply, pending } = useSearchFilters<Filters>(EMPTY);
  const [data, setData] = useState<Paged<OrderListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    setError('');
    try {
      const result = await orderService.list({
        status: (applied.status || undefined) as OrderStatus | undefined,
        channel: (applied.channel || undefined) as Channel | undefined,
        from: applied.from || undefined,
        to: applied.to || undefined,
        q: applied.q.trim(),
        page,
        size: SIZE,
      });
      setData(result);
    } catch (err) {
      if (!isBackground) setError(getErrorMessage(err));
    } finally {
      if (!isBackground) setLoading(false);
    }
  }, [applied, page]);

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    const interval = setInterval(() => void load(true), 6000);
    const handleFocus = () => void load(true);
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [load]);

  function search() {
    if (draft.from && draft.to && draft.from > draft.to) return setError('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
    apply();
  }

  const [clearing, setClearing] = useState(false);
  function clearFilters() {
    setError('');
    (Object.keys(EMPTY) as (keyof Filters)[]).forEach((k) => set(k)({ target: { value: '' } } as unknown as ChangeEvent<HTMLInputElement>));
    setClearing(true);
  }
  useEffect(() => {
    if (clearing && Object.values(draft).every((v) => v === '')) {
      apply();
      setClearing(false);
    }
  }, [clearing, draft, apply]);

  return (
    <>

      <FilterPanel
        placeholder="Mã đơn, tên khách, SĐT…"
        value={draft.q}
        onChange={(value) => set('q')({ target: { value } } as unknown as ChangeEvent<HTMLInputElement>)}
        onSearch={search}
        onClear={clearFilters}
        summary={data ? <>Tìm thấy <strong>{data.total}</strong> đơn hàng</> : null}
        advanced={
          <>
            <select className="select" value={draft.status} onChange={set('status')} aria-label="Trạng thái" style={{ width: '100%', height: 36 }}>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="select" value={draft.channel} onChange={set('channel')} aria-label="Kênh bán" style={{ width: '100%', height: 36 }}>
              <option value="">Tất cả kênh</option>
              <option value="ONLINE">Online</option>
              <option value="POS">Tại quầy (POS)</option>
            </select>
            <label className="date-filter" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Từ <input type="date" value={draft.from} onChange={set('from')} style={{ flex: 1, minWidth: 0, height: 36 }} /></label>
            <label className="date-filter" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Đến <input type="date" value={draft.to} onChange={set('to')} style={{ flex: 1, minWidth: 0, height: 36 }} /></label>
          </>
        }
      />
      {pending && (
        <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.85em' }}>
          Bạn đã đổi tiêu chí, bấm "Lọc" để cập nhật kết quả.
        </p>
      )}

      <div className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        {error && <p className="form-error">{error}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: selectedId ? 'minmax(0, 1fr) 460px' : 'minmax(0, 1fr)', gap: 20, alignItems: 'stretch', minHeight: 'max(640px, calc(100vh - 220px))' }}>
          <div className="table-wrap" style={{ minWidth: 0, border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  <th>Mã đơn</th><th>Ngày tạo</th><th className="num" style={{ paddingRight: 100 }}>Phải trả</th><th>Kênh</th><th>Khách hàng</th>
                  <th>Trạng thái</th><th>Thanh toán</th>
                </tr>
              </thead>
              <tbody>
                {loading && !data && <tr><td colSpan={7} className="muted center">Đang tải…</td></tr>}
                {!loading && data?.items.length === 0 && <tr><td colSpan={7} className="muted center">Không có đơn hàng nào</td></tr>}
                {data?.items.map((o) => (
                  <tr
                    key={o.invoiceId}
                    onClick={() => setSelectedId(o.invoiceId)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setSelectedId(o.invoiceId); }}
                    tabIndex={0}
                    style={{ cursor: 'pointer', background: selectedId === o.invoiceId ? '#eef2ff' : undefined }}
                  >
                    <td><strong>#{o.invoiceId}</strong></td>
                    <td>{formatDateTime(o.invoiceDate)}</td>
                    <td className="num" style={{ paddingRight: 100 }}>{formatVnd(o.amountPayable)}</td>
                    <td>{o.channel === 'POS' ? 'Tại quầy' : 'Online'}</td>
                    <td>{o.customerName ?? 'Khách lẻ'}</td>
                    <td><OrderStatusBadge status={o.orderStatus} /></td>
                    <td>{PAYMENT_STATUS_LABEL[o.paymentStatus] ?? o.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedId !== null && (
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '0 8px 0 14px', height: 38, boxSizing: 'border-box', borderBottom: '1px solid #e2e8f0' }}>
                <span className="muted" style={{ fontWeight: 600, fontSize: '0.8em', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Chi tiết</span>
                <button type="button" className="btn btn--ghost btn--small" style={{ height: 26, minWidth: 26, padding: '0 6px', lineHeight: 1 }} onClick={() => setSelectedId(null)} aria-label="Đóng">✕</button>
              </div>
              <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: 12 }}>
                  <OrderDetailPanel orderId={selectedId} onChanged={() => void load(true)} />
                </div>
              </div>
            </div>
          )}
        </div>
        {data && <PageNumbers page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
      </div>
    </>
  );
}

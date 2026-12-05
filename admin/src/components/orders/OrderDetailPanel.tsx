import { useCallback, useEffect, useState } from 'react';
import { orderService } from '../../services/order.service';
import { paymentService } from '../../services/payment.service';
import type { OrderDetail, OrderStatus } from '../../types/order';
import { getErrorMessage } from '../../utils/error';
import { ORDER_STATUS_LABEL, formatDateTime, formatVnd } from '../../utils/format';
import { OrderActionModal } from './OrderActionModal';
import { OrderStatusBadge } from './OrderStatusBadge';

type Action = 'cancel' | null;

/** Lịch sử chỉ hiển thị các mốc này (bỏ bước SHIPPING trung gian). Đơn bị hủy thì có thêm mốc Đã hủy. */
const HISTORY_STATUSES: OrderStatus[] = ['PENDING', 'CONFIRMED', 'DELIVERED', 'CANCELLED'];

interface Props {
  orderId: number;

  /** Gọi sau khi đơn thay đổi để danh sách bên trái tải lại. */
  onChanged?: () => void;
}

function KeyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: '8px 0', borderTop: '1px solid #e2e8f0', fontSize: '0.9em' }}>
      <span className="muted" style={{ flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', wordBreak: 'break-word', minWidth: 0 }}>{children}</span>
    </div>
  );
}

/** Chi tiết đơn hàng ở ô bên cạnh danh sách: thao tác → sản phẩm → tổng bill & thông tin → lịch sử. */
export function OrderDetailPanel({ orderId, onChanged }: Props) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState<Action>(null);
  const [activeTab, setActiveTab] = useState<'info' | 'history'>('info');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async (isBackground = false) => {
    if (!isBackground) setError('');
    try {
      setOrder(await orderService.get(orderId));
    } catch (err) {
      if (!isBackground) setError(getErrorMessage(err));
    }
  }, [orderId]);

  useEffect(() => {
    setOrder(null);
    setAction(null);
    setActionError('');
    setActiveTab('info');
    void load(false);
  }, [load]);

  useEffect(() => {
    const interval = setInterval(() => void load(true), 4000);
    const handleFocus = () => void load(true);
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [load]);

  const done = () => {
    setAction(null);
    void load(false);
    onChanged?.();
  };

  async function handleCreateRefund() {
    if (!order) return;
    const remainingRefundable = order.paidAmount - order.refundedAmount;
    const reason = window.prompt(`Nhập lý do hoàn tiền cho đơn #${order.invoiceId} (tối đa ${formatVnd(remainingRefundable)}):`) ?? '';
    if (!reason.trim()) return;
    try {
      await paymentService.createRefund({ invoiceId: order.invoiceId, amount: remainingRefundable, reason });
      window.alert('Đã tạo yêu cầu hoàn tiền thành công.');
      done();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  /** Xác nhận / giao hàng: không popup; lỗi hiện ngay dưới nút, nút khóa khi đang xử lý để tránh bấm đúp. */
  async function runAction(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await fn();
      done();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const handleConfirm = () => runAction(() => orderService.confirm(orderId));
  const handleDeliver = () => runAction(() => orderService.deliver(orderId));

  if (error) return <p className="form-error">{error}</p>;
  if (!order) return <p className="muted">Đang tải…</p>;

  const s = order.orderStatus;
  const payments = order.payments ?? [];
  const methods = [...new Set(payments.filter((p) => p.status !== 'FAILED').map((p) => p.methodName))].join(', ');
  const history = order.history.filter((h) => HISTORY_STATUSES.includes(h.newStatus));
  const confirmedBy = order.history?.find((h) => h.newStatus === 'CONFIRMED')?.changedByName;
  const deliveredBy = order.history?.find((h) => h.newStatus === 'DELIVERED')?.changedByName;
  const canAct = s === 'PENDING' || s === 'CONFIRMED' || s === 'SHIPPING' || order.canCancel;
  const isOnline = order.channel === 'ONLINE';
  const address = isOnline ? order.shippingAddress : order.customerAddress;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      {/* Nút thao tác luôn nằm trên cùng */}
      {canAct && (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {s === 'PENDING' && <button className="btn btn--primary btn--small" onClick={handleConfirm} disabled={busy}>Xác nhận đơn</button>}
          {(s === 'CONFIRMED' || s === 'SHIPPING') && <button className="btn btn--primary btn--small" onClick={handleDeliver} disabled={busy}>{busy ? 'Đang xử lý…' : 'Giao hàng thành công'}</button>}
          {order.canCancel && <button className="btn btn--danger btn--small" onClick={() => setAction('cancel')} disabled={busy}>Hủy đơn</button>}
      </div>
      )}
      {actionError && <p className="form-error" role="alert" style={{ margin: 0 }}>{actionError}</p>}

      {order.refundRequired && (
        <div className="notice" style={{ margin: 0 }}>
          <p style={{ margin: 0 }}>Đơn đã thu {formatVnd(order.paidAmount)} trước khi hủy. Cần tạo yêu cầu hoàn tiền.</p>
          <button className="btn btn--danger btn--small" style={{ marginTop: 8 }} onClick={handleCreateRefund}>
            Tạo yêu cầu hoàn tiền ({formatVnd(order.paidAmount - order.refundedAmount)})
          </button>
        </div>
      )}

      {/* Tab Navigation */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', gap: 16 }}>
        <button
          onClick={() => setActiveTab('info')}
          style={{ padding: '8px 4px', background: 'none', border: 'none', borderBottom: activeTab === 'info' ? '2px solid #2563eb' : '2px solid transparent', fontWeight: activeTab === 'info' ? 600 : 400, color: activeTab === 'info' ? '#2563eb' : '#4b5563', cursor: 'pointer' }}
        >
          Thông tin đơn
        </button>
        <button
          onClick={() => setActiveTab('history')}
          style={{ padding: '8px 4px', background: 'none', border: 'none', borderBottom: activeTab === 'history' ? '2px solid #2563eb' : '2px solid transparent', fontWeight: activeTab === 'history' ? 600 : 400, color: activeTab === 'history' ? '#2563eb' : '#4b5563', cursor: 'pointer' }}
        >
          Lịch sử ({history.length})
        </button>
      </div>

      {activeTab === 'info' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
            <h3 style={{ marginBottom: 12 }}>Sản phẩm</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {order.items.map((i) => (
          <div key={i.variantId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 14px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{i.productName}</div>
              <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
                {i.sku} · Size {i.sizeLabel} · {i.colorName} · SL {i.quantity} × {formatVnd(i.salePrice)}
              </div>
            </div>
            <div style={{ fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap' }}>{formatVnd(i.lineTotal)}</div>
          </div>
        ))}
      </div>

          </section>

      {/* Tổng bill + thông tin quan trọng */}
      <div style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <div className="muted" style={{ fontSize: '0.8em', fontWeight: 600 }}>Tổng bill</div>
        <div style={{ fontSize: '1.7em', fontWeight: 700, color: '#2563eb', lineHeight: 1.2, marginBottom: 10 }}>{formatVnd(order.amountPayable)}</div>
        <KeyRow label="Mã đơn">#{order.invoiceId}</KeyRow>
        <KeyRow label="Thời gian">{formatDateTime(order.invoiceDate)} · {isOnline ? 'Đặt online' : 'Bán tại quầy'}</KeyRow>
        <KeyRow label="Khách hàng">{order.customerName ?? 'Khách lẻ'}</KeyRow>
        <KeyRow label="Số điện thoại">{order.customerPhone ?? '—'}</KeyRow>
        <KeyRow label="Hình thức thanh toán">{methods || '—'}</KeyRow>
        <KeyRow label="Địa chỉ">{address || '—'}</KeyRow>
        {confirmedBy && <KeyRow label="NV xác nhận">{confirmedBy}</KeyRow>}
        {deliveredBy && <KeyRow label="NV giao hàng">{deliveredBy}</KeyRow>}
        {order.note && <KeyRow label="Ghi chú">{order.note}</KeyRow>}
        <KeyRow label="Trạng thái"><OrderStatusBadge status={s} /></KeyRow>
      </div>

        </div>
      )}

      {activeTab === 'history' && (
      <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <h3 style={{ marginBottom: 12 }}>Lịch sử trạng thái</h3>
        <ol className="timeline" style={{ margin: 0, paddingLeft: 12 }}>
          {history.map((h) => (
            <li key={h.historyId} style={{ paddingLeft: 16, marginBottom: 14, position: 'relative' }}>
              <div><strong>{ORDER_STATUS_LABEL[h.newStatus]}</strong></div>
              <div className="muted" style={{ fontSize: '0.82em', marginTop: 2 }}>{formatDateTime(h.changedAt)}</div>
            </li>
          ))}
        </ol>
      </section>

      )}

      {action === 'cancel' && (
        <OrderActionModal title="Hủy đơn hàng" label="Lý do hủy" submitText="Hủy đơn" required danger onClose={() => setAction(null)}
          onSubmit={async (t) => {
            const res = await orderService.cancel(orderId, t);
            setOrder(res);
            setAction(null);
            onChanged?.();
          }} />
      )}
    </div>
  );
}

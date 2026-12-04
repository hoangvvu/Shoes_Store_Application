import { useCallback, useEffect, useState } from 'react';
import { invoiceService } from '../../services/invoice.service';
import type { OrderDetail } from '../../types/order';
import { getErrorMessage } from '../../utils/error';
import { formatDateTime, formatVnd } from '../../utils/format';
import { openPrintWindow } from '../../utils/order';
import { AmountSummary } from '../pos/AmountSummary';
import { PaymentBadge } from './InvoiceBadges';

interface Props {
  invoiceId: number;
}

function KeyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: '8px 0', borderTop: '1px solid #e2e8f0', fontSize: '0.9em' }}>
      <span className="muted" style={{ flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', wordBreak: 'break-word', minWidth: 0 }}>{children}</span>
    </div>
  );
}

/** Chi tiết hóa đơn ở ô bên cạnh danh sách: chi tiết hóa đơn trước, thông tin hóa đơn bên dưới (không cần cuộn ngang). */
export function InvoiceDetailPanel({ invoiceId }: Props) {
  const [inv, setInv] = useState<OrderDetail | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (isBackground = false) => {
    if (!isBackground) setError('');
    try {
      setInv(await invoiceService.get(invoiceId));
    } catch (err) {
      if (!isBackground) setError(getErrorMessage(err));
    }
  }, [invoiceId]);

  useEffect(() => {
    setInv(null);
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

  async function print() {
    try {
      openPrintWindow(await invoiceService.printHtml(invoiceId));
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  if (error) return (<div style={{ minWidth: 0 }}><p className="form-error">{error}</p></div>);
  if (!inv) return (<div style={{ minWidth: 0 }}><p className="muted">Đang tải…</p></div>);

  const refunded = inv.refundedAmount;
  const net = inv.paidAmount - refunded;
  const methods = [...new Set(inv.payments.filter((p) => p.status === 'SUCCESS').map((p) => p.methodName))].join(', ');
  const gross = inv.items.reduce((sum, i) => sum + i.salePrice * i.quantity, 0);
  const productDiscount = inv.items.reduce((sum, i) => sum + i.discountAmount, 0);
  const invoicePct = inv.totalAmount > 0 ? Math.round((inv.discountAmount * 1000) / inv.totalAmount) / 10 : 0;
  const invoiceNote = inv.discountAmount > 0
    ? `${invoicePct}% trên tổng tiền hàng sau giảm sản phẩm${inv.voucherCode ? ` · Voucher ${inv.voucherCode}` : inv.promotionName ? ` · ${inv.promotionName}` : ''}`
    : 'Không có giảm giá theo hóa đơn';
  const isOnline = inv.channel === 'ONLINE';
  const address = isOnline ? inv.shippingAddress : inv.customerAddress;
  const confirmedBy = inv.history?.find((h) => h.newStatus === 'CONFIRMED')?.changedByName;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      {refunded > 0 && (
        <p className="notice notice--refund" style={{ margin: 0 }}>
          Hóa đơn này đã được hoàn tiền {formatVnd(refunded)}{inv.paymentStatus === 'REFUNDED' ? ' (toàn bộ số đã thu)' : ' (một phần)'}.
        </p>
      )}

      {/* 1. Chi tiết hóa đơn */}
      <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Chi tiết hóa đơn</h3>
          <button className="btn btn--primary btn--small" onClick={print}>In hóa đơn</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          {inv.items.map((i) => (
            <div key={i.variantId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 14px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{i.productName}</div>
                <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
                  {i.sku} · Size {i.sizeLabel} · {i.colorName}
                </div>
                <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
                  SL {i.quantity} × {formatVnd(i.salePrice)}{i.discountAmount > 0 ? ` · Giảm -${formatVnd(i.discountAmount)}` : ''}
                </div>
              </div>
              <div style={{ fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap' }}>{formatVnd(i.lineTotal)}</div>
            </div>
          ))}
        </div>
        <AmountSummary
          gross={gross}
          productDiscount={productDiscount}
          invoiceDiscount={inv.discountAmount}
          invoiceDiscountNote={invoiceNote}
          payable={inv.amountPayable}
          extra={[
            { label: 'Đã thanh toán', value: formatVnd(inv.paidAmount) },
            { label: 'Đã hoàn tiền', value: refunded > 0 ? `-${formatVnd(refunded)}` : formatVnd(0), tone: refunded > 0 ? 'refund' : undefined },
            { label: 'Thực thu', value: formatVnd(net), tone: 'strong' },
          ]}
        />
      </section>

      {/* 2. Thông tin hóa đơn */}
      <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <h3 style={{ marginBottom: 8 }}>Thông tin hóa đơn</h3>
        <KeyRow label="Mã hóa đơn">#{inv.invoiceId}</KeyRow>
        <KeyRow label="Thời gian">{formatDateTime(inv.invoiceDate)} · {isOnline ? 'Đặt online' : 'Bán tại quầy'}</KeyRow>
        <KeyRow label="Khách hàng">{inv.customerName ?? 'Khách lẻ'}</KeyRow>
        <KeyRow label="Số điện thoại">{inv.customerPhone ?? '—'}</KeyRow>
        <KeyRow label="Hình thức thanh toán">{methods || '—'}</KeyRow>
        <KeyRow label="Địa chỉ">{address || '—'}</KeyRow>
        {confirmedBy && <KeyRow label="NV xác nhận">{confirmedBy}</KeyRow>}
        {inv.note && <KeyRow label="Ghi chú">{inv.note}</KeyRow>}
        <KeyRow label="Trạng thái"><PaymentBadge status={inv.paymentStatus} /></KeyRow>
      </section>
    </div>
  );
}

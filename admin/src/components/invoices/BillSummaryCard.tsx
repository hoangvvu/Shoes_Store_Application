import type { ReactNode } from 'react';
import type { OrderDetail } from '../../types/order';
import { formatVnd } from '../../utils/format';

/** Danh sách từng sản phẩm khách đã mua kèm thành tiền (hiện phía trên Tổng bill). */
export function BillProductList({ items }: { items: OrderDetail['items'] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
      {items.map((i) => (
        <div key={i.variantId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{i.productName}</div>
            <div className="muted" style={{ fontSize: '0.8em', marginTop: 2, wordBreak: 'break-word' }}>
              {i.sku} · Size {i.sizeLabel} · {i.colorName}
            </div>
            <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
              SL {i.quantity} × {formatVnd(i.salePrice)}
            </div>
          </div>
          <div style={{ fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap' }}>{formatVnd(i.lineTotal)}</div>
        </div>
      ))}
    </div>
  );
}

export function KeyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: '8px 0', borderTop: '1px solid #e2e8f0', fontSize: '0.9em' }}>
      <span className="muted" style={{ flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', wordBreak: 'break-word', minWidth: 0 }}>{children}</span>
    </div>
  );
}

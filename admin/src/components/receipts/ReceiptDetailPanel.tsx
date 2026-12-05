import { useState } from 'react';
import { receiptService } from '../../services/inventory.service';
import type { ReceiptLine } from '../../types/inventory';
import { formatDateTime, formatNumber, formatVnd } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { Box, Row } from '../common/MasterDetail';

interface Props {
  receiptId: number;
  /** Đổi giá trị này để tải lại sau khi hủy phiếu. */
  rev: number;
  canDelete: boolean;
  onDelete: (id: number, supplierName: string) => void;
}

/** M5 #4 – Nội dung cột "Chi tiết" của phiếu nhập (thay cho modal chi tiết cũ). */
export function ReceiptDetailPanel({ receiptId, rev, canDelete, onDelete }: Props) {
  const [tab, setTab] = useState<'info' | 'lines'>('lines');
  const { data: r, loading, error } = useAsync(() => receiptService.get(receiptId), [receiptId, rev]);

  if (loading && !r) return <p className="muted md-body">Đang tải…</p>;
  if (error || !r) return <p className="form-error md-body">{error || 'Không tìm thấy phiếu nhập'}</p>;

  const totalQty = r.totalQuantity || r.lines?.reduce((a: number, b: ReceiptLine) => a + b.quantity, 0) || 0;

  return (
    <div className="md-body receipt-print-container">
      <div className="md-top">
        <div className="muted small">Tổng tiền phiếu nhập</div>
        <div className="md-amount" style={r.isDeleted ? { textDecoration: 'line-through', color: '#94a3b8' } : undefined}>
          {formatVnd(r.totalAmount)}
        </div>
        <div className="md-top__name">#{r.receiptId} · {r.supplierName}</div>
        <div className="md-top__sub">
          <span className={`badge ${r.isDeleted ? 'badge--danger' : 'badge--ok'}`}>{r.isDeleted ? 'Đã hủy' : 'Hoàn thành'}</span>
        </div>
      </div>

      <div className="md-actions no-print">
        <button className="btn btn--ghost" onClick={() => window.print()}>In phiếu</button>
        {canDelete && !r.isDeleted && (
          <button className="btn btn--danger" onClick={() => onDelete(r.receiptId, r.supplierName)}>Hủy phiếu</button>
        )}
      </div>

      {r.isDeleted && (
        <p className="form-error">Phiếu đã hủy — tồn kho đã được ghi bút toán hoàn tác (IMPORT_REVERSAL).</p>
      )}

      <div className="md-tabs no-print">
        <button className={tab === 'lines' ? 'is-active' : ''} onClick={() => setTab('lines')}>Sản phẩm ({r.lines?.length ?? 0})</button>
        <button className={tab === 'info' ? 'is-active' : ''} onClick={() => setTab('info')}>Thông tin</button>
      </div>

      {tab === 'info' && (
        <>
          <Box title="Thông tin phiếu">
            <Row label="Mã phiếu">#{r.receiptId}</Row>
            <Row label="Ngày lập">{formatDateTime(r.receiptDate)}</Row>
            <Row label="Người lập">{r.employeeName}</Row>
            <Row label="Số mặt hàng">{r.lines?.length ?? 0} dòng</Row>
            <Row label="Tổng số lượng"><strong>{formatNumber(totalQty)} đôi</strong></Row>
          </Box>
          <Box title="Nhà cung cấp">
            <Row label="Tên"><strong>{r.supplierName}</strong></Row>
            <Row label="Số điện thoại">{r.supplierPhone || '—'}</Row>
            <Row label="Email">{r.supplierEmail || '—'}</Row>
            <Row label="Địa chỉ">{r.supplierAddress || '—'}</Row>
          </Box>
        </>
      )}

      {tab === 'lines' && (
        <Box>
          {r.lines?.map((l: ReceiptLine) => (
            <div key={l.variantId} className="md-card-item">
              <div className="md-card-item__line">
                <strong>{l.productName}</strong>
                <strong>{formatVnd(l.lineTotal)}</strong>
              </div>
              <div className="muted">{l.sku} · {l.sizeLabel} · {l.colorName}</div>
              <div>{formatNumber(l.quantity)} {l.unit} × {formatVnd(l.importPrice)}</div>
            </div>
          ))}
        </Box>
      )}
    </div>
  );
}

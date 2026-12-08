import type { ReactNode } from 'react';
import { receiptService } from '../../services/inventory.service';
import type { ReceiptDetail, ReceiptLine } from '../../types/inventory';
import { formatDateTime, formatNumber, formatVnd } from '../../utils/format';
import { openPrintWindow } from '../../utils/order';
import { useAsync } from '../../utils/useAsync';

interface Props {
  receiptId: number;
  /** Đổi giá trị này để tải lại sau khi hủy phiếu. */
  rev: number;
  canDelete: boolean;
  onDelete: (id: number, supplierName: string) => void;
}

function KeyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 16,
        padding: '8px 0',
        borderTop: '1px solid #e2e8f0',
        fontSize: '0.9em',
      }}
    >
      <span className="muted" style={{ flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', wordBreak: 'break-word', minWidth: 0 }}>{children}</span>
    </div>
  );
}

const escHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Sinh HTML độc lập chỉ chứa phiếu nhập kho đang xem để in qua cửa sổ riêng (giống mẫu in hóa đơn). */
function renderReceiptPrintHtml(r: ReceiptDetail, totalQty: number): string {
  const statusText = r.isDeleted ? 'Đã hủy (đã hoàn tác tồn kho)' : 'Hoàn thành';
  const rowsHtml = (r.lines ?? [])
    .map(
      (l, idx) => `
      <tr>
        <td class="c">${idx + 1}</td>
        <td>
          <div class="pname">${escHtml(l.productName)}</div>
          <div class="psub">${escHtml(l.sku)} · Size ${escHtml(l.sizeLabel)} · ${escHtml(l.colorName)}</div>
        </td>
        <td class="c">${escHtml(l.unit || 'Đôi')}</td>
        <td class="r">${escHtml(formatNumber(l.quantity))}</td>
        <td class="r">${escHtml(formatVnd(l.importPrice))}</td>
        <td class="r"><strong>${escHtml(formatVnd(l.lineTotal))}</strong></td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Phiếu nhập kho #${r.receiptId}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 13px; line-height: 1.5; max-width: 820px; margin: 24px auto; padding: 0 24px; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 16px; }
    .brand { font-size: 28px; font-weight: 800; letter-spacing: 4px; }
    .title { text-align: right; }
    h1 { font-size: 19px; margin: 0 0 2px; }
    .muted { color: #555; font-size: 12px; }
    .cancel-banner { border: 1px solid #dc2626; background: #fef2f2; color: #b91c1c; padding: 8px 12px; border-radius: 6px; margin-bottom: 12px; font-weight: 600; }
    .meta { margin-bottom: 14px; }
    .row { display: flex; gap: 8px; padding: 4px 0; border-bottom: 1px solid #eee; }
    .k { flex: 0 0 155px; font-weight: 700; }
    .v { flex: 1; min-width: 0; word-break: break-word; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
    th { background: #f8fafc; font-weight: 700; text-align: left; }
    .c { text-align: center; }
    .r { text-align: right; white-space: nowrap; }
    .pname { font-weight: 700; }
    .psub { color: #555; font-size: 11.5px; margin-top: 2px; }
    .sumgrid { border-top: 1px solid #999; margin-top: 8px; padding-top: 8px; }
    .srow { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 4px 0; }
    .srow.grand { font-size: 16px; font-weight: 700; padding: 7px 0; border-top: 1px solid #111; border-bottom: 2px solid #111; margin-top: 4px; }
    .strike { text-decoration: line-through; color: #64748b; }
    .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 36px; text-align: center; }
    .sign b { display: block; }
    .sign i { display: block; color: #666; font-size: 12px; }
    .sign .space { height: 70px; }
    .foot { margin-top: 28px; padding-top: 10px; border-top: 1px dashed #bbb; text-align: center; color: #666; font-size: 12px; }
    @media print {
      body { margin: 0 auto; }
      @page { size: A4 portrait; margin: 12mm; }
    }
  </style>
</head>
<body>
  <div class="head">
    <div class="brand">OURAN</div>
    <div class="title">
      <h1>PHIẾU NHẬP KHO</h1>
      <div class="muted">Mã phiếu: #${r.receiptId}</div>
    </div>
  </div>
  ${r.isDeleted ? '<div class="cancel-banner">PHIẾU NHẬP ĐÃ HỦY — Tồn kho đã được ghi bút toán hoàn tác (IMPORT_REVERSAL).</div>' : ''}
  <div class="meta">
    <div class="row"><span class="k">Ngày lập phiếu:</span><span class="v">${escHtml(formatDateTime(r.receiptDate))}</span></div>
    <div class="row"><span class="k">Người lập phiếu:</span><span class="v">${escHtml(r.employeeName || '—')}</span></div>
    <div class="row"><span class="k">Trạng thái:</span><span class="v">${escHtml(statusText)}</span></div>
    <div class="row"><span class="k">Nhà cung cấp:</span><span class="v"><strong>${escHtml(r.supplierName)}</strong></span></div>
    <div class="row"><span class="k">Số điện thoại:</span><span class="v">${escHtml(r.supplierPhone || '—')}</span></div>
    <div class="row"><span class="k">Email:</span><span class="v">${escHtml(r.supplierEmail || '—')}</span></div>
    <div class="row"><span class="k">Địa chỉ:</span><span class="v">${escHtml(r.supplierAddress || '—')}</span></div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="c" style="width:42px">#</th>
        <th>Sản phẩm</th>
        <th class="c" style="width:60px">ĐVT</th>
        <th class="r" style="width:65px">SL</th>
        <th class="r" style="width:120px">Đơn giá nhập</th>
        <th class="r" style="width:130px">Thành tiền</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="6" class="c muted">Không có sản phẩm.</td></tr>'}
    </tbody>
  </table>
  <div class="sumgrid">
    <div class="srow"><span>Số mặt hàng</span><span>${r.lines?.length ?? 0} dòng</span></div>
    <div class="srow"><span>Tổng số lượng nhập</span><span><strong>${escHtml(formatNumber(totalQty))} đôi</strong></span></div>
    <div class="srow grand">
      <span>Tổng tiền phiếu nhập</span>
      <span class="${r.isDeleted ? 'strike' : ''}">${escHtml(formatVnd(r.totalAmount))}</span>
    </div>
  </div>
  <div class="sign">
    <div><b>Người lập phiếu</b><i>(Ký, ghi rõ họ tên)</i><div class="space"></div></div>
    <div><b>Đại diện nhà cung cấp</b><i>(Ký, ghi rõ họ tên)</i><div class="space"></div></div>
  </div>
  <div class="foot">Hệ thống quản lý kho OURAN · In lúc ${escHtml(formatDateTime(new Date().toISOString()))}</div>
</body>
</html>`;
}

/** M5 #4 – Nội dung cột "Chi tiết" của phiếu nhập: danh sách sản phẩm & tổng tiền ở trên, thông tin phiếu ở dưới (giống hóa đơn). */
export function ReceiptDetailPanel({ receiptId, rev, canDelete, onDelete }: Props) {
  const { data: r, loading, error } = useAsync(() => receiptService.get(receiptId), [receiptId, rev]);

  if (loading && !r) return <p className="muted md-body">Đang tải…</p>;
  if (error || !r) return <p className="form-error md-body">{error || 'Không tìm thấy phiếu nhập'}</p>;

  const totalQty = r.totalQuantity || r.lines?.reduce((a: number, b: ReceiptLine) => a + b.quantity, 0) || 0;

  function handlePrint() {
    if (!r) return;
    openPrintWindow(renderReceiptPrintHtml(r, totalQty));
  }

  return (
    <div className="md-body" style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      {r.isDeleted && (
        <p className="form-error" style={{ margin: 0 }}>
          Phiếu đã hủy — tồn kho đã được ghi bút toán hoàn tác (IMPORT_REVERSAL).
        </p>
      )}

      {/* 1. Chi tiết sản phẩm nhập + Tổng tiền ở dưới (giống InvoiceDetailPanel) */}
      <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Chi tiết phiếu nhập</h3>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn--primary btn--small" onClick={handlePrint}>In phiếu</button>
            {canDelete && !r.isDeleted && (
              <button
                type="button"
                className="btn btn--danger btn--small"
                onClick={() => onDelete(r.receiptId, r.supplierName)}
              >
                Hủy phiếu
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          {r.lines?.map((l: ReceiptLine) => (
            <div
              key={l.variantId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '10px 14px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{l.productName}</div>
                <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
                  {l.sku} · Size {l.sizeLabel} · {l.colorName}
                </div>
                <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
                  SL {formatNumber(l.quantity)} {l.unit} × {formatVnd(l.importPrice)}
                </div>
              </div>
              <div style={{ fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap' }}>{formatVnd(l.lineTotal)}</div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.92em' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span className="muted">Số mặt hàng</span>
            <span>{r.lines?.length ?? 0} dòng</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span className="muted">Tổng số lượng</span>
            <strong>{formatNumber(totalQty)} đôi</strong>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 12,
              borderTop: '2px solid #0f172a',
              paddingTop: 14,
              marginTop: 8,
            }}
          >
            <strong style={{ fontSize: '1.1em' }}>Tổng tiền phiếu nhập</strong>
            <strong
              style={{
                fontSize: '1.7em',
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                ...(r.isDeleted
                  ? { textDecoration: 'line-through', color: '#94a3b8' }
                  : { color: '#2563eb' }),
              }}
            >
              {formatVnd(r.totalAmount)}
            </strong>
          </div>
        </div>
      </section>

      {/* 2. Thông tin phiếu nhập & Nhà cung cấp */}
      <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <h3 style={{ marginBottom: 8 }}>Thông tin phiếu nhập</h3>
        <KeyRow label="Mã phiếu">#{r.receiptId}</KeyRow>
        <KeyRow label="Ngày lập">{formatDateTime(r.receiptDate)}</KeyRow>
        <KeyRow label="Người lập">{r.employeeName}</KeyRow>
        <KeyRow label="Trạng thái">
          <span className={`badge ${r.isDeleted ? 'badge--danger' : 'badge--ok'}`}>
            {r.isDeleted ? 'Đã hủy' : 'Hoàn thành'}
          </span>
        </KeyRow>
        <KeyRow label="Nhà cung cấp">{r.supplierName}</KeyRow>
        <KeyRow label="Số điện thoại">{r.supplierPhone || '—'}</KeyRow>
        <KeyRow label="Email">{r.supplierEmail || '—'}</KeyRow>
        <KeyRow label="Địa chỉ">{r.supplierAddress || '—'}</KeyRow>
      </section>
    </div>
  );
}

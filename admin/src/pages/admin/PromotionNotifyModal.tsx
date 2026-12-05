import { useEffect, useState } from 'react';
import { customerService } from '../../services/customer.service';
import { promotionService } from '../../services/promotion.service';
import type { Promotion, PromotionProduct } from '../../types/promotion';
import { EMPTY_FILTERS } from '../../utils/customerSearch';
import { getErrorMessage } from '../../utils/error';

interface Props {
  /** Chọn sẵn 1 chương trình khi mở (không bắt buộc). */
  defaultPromotionId?: number;
  onClose: () => void;
  onSent: () => void;
}

interface CustomerOption {
  customerId: number;
  name: string;
  phone: string | null;
}

const TYPE_LABEL: Record<string, string> = { PRODUCT: 'Theo sản phẩm', INVOICE: 'Bậc hóa đơn', VOUCHER: 'Mã voucher' };

/** Nội dung gợi ý theo loại khuyến mãi (admin có thể sửa lại). */
function suggest(p: Promotion): { title: string; content: string } {
  if (p.promoType === 'VOUCHER') {
    return {
      title: 'Bạn nhận được voucher mới!',
      content: `Chương trình "${p.promotionName}" đang có mã giảm giá dành cho bạn. Dùng ngay khi thanh toán nhé!`,
    };
  }
  if (p.promoType === 'INVOICE') {
    return {
      title: 'Ưu đãi giảm giá theo hóa đơn!',
      content: `Chương trình "${p.promotionName}" đang diễn ra: hóa đơn càng lớn, ưu đãi càng cao. Mua sắm ngay!`,
    };
  }
  return {
    title: 'Khuyến mãi mới dành cho bạn!',
    content: `Chương trình "${p.promotionName}" đang diễn ra với mức giảm hấp dẫn. Xem ngay kẻo lỡ!`,
  };
}

export default function PromotionNotifyModal({ defaultPromotionId, onClose, onSent }: Props) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [promotionId, setPromotionId] = useState<number | ''>(defaultPromotionId ?? '');
  const [products, setProducts] = useState<PromotionProduct[]>([]);
  const [productId, setProductId] = useState<number | ''>('');

  const [targetType, setTargetType] = useState<'ALL' | 'SELECTED'>('ALL');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [edited, setEdited] = useState(false); // admin đã tự sửa tiêu đề/nội dung → không ghi đè bằng gợi ý nữa

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [customerError, setCustomerError] = useState('');
  const [selected, setSelected] = useState<Map<number, CustomerOption>>(new Map());
  const [sending, setSending] = useState(false);

  const promo = promotions.find((p) => p.promotionId === promotionId);

  // Danh sách chương trình để chọn
  useEffect(() => {
    promotionService
      .list({ page: 1, size: 100 })
      .then((res) => setPromotions(res.items))
      .catch((err) => alert(getErrorMessage(err)));
  }, []);

  // Đổi chương trình: điền gợi ý + tải danh sách sản phẩm (loại PRODUCT) để đính kèm
  useEffect(() => {
    setProductId('');
    setProducts([]);
    if (!promo) return;
    if (!edited) {
      const s = suggest(promo);
      setTitle(s.title);
      setContent(s.content);
    }
    if (promo.promoType === 'PRODUCT') {
      promotionService
        .get(promo.promotionId)
        .then((d) => setProducts(d.products ?? []))
        .catch(() => setProducts([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promotionId, promotions]);

  // Tìm khách hàng (debounce 300ms) — dùng đúng customerService.list(filters, page, size) của trang Khách hàng
  useEffect(() => {
    if (targetType !== 'SELECTED') return;
    const t = setTimeout(async () => {
      try {
        const res = await customerService.list({ ...EMPTY_FILTERS, q: search.trim() }, 1, 20);
        setCustomerError('');
        // Chỉ khách có tài khoản mới nhận được thông báo trong app
        setResults(
          res.items
            .filter((c) => c.hasAccount)
            .map((c) => ({ customerId: c.customerId, name: c.fullName, phone: c.phone })),
        );
      } catch (err) {
        setResults([]);
        setCustomerError(getErrorMessage(err));
      }
    }, 300);
    return () => clearTimeout(t);
  }, [search, targetType]);

  const toggle = (c: CustomerOption) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(c.customerId)) next.delete(c.customerId);
      else next.set(c.customerId, c);
      return next;
    });

  const canSend =
    !sending && !!promo && title.trim() !== '' && content.trim() !== '' && (targetType === 'ALL' || selected.size > 0);

  const handleSend = async () => {
    if (!canSend || !promo) return;
    setSending(true);
    try {
      await promotionService.notifyPromotion(promo.promotionId, {
        title: title.trim(),
        content: content.trim(),
        targetType,
        customerIds: targetType === 'SELECTED' ? [...selected.keys()] : undefined,
        productId: productId === '' ? undefined : productId,
        channels: ['IN_APP'],
      });
      alert('Đã lưu & gửi thông báo thành công!');
      onSent();
      onClose();
    } catch (err) {
      alert(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ maxWidth: '620px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 className="modal__title" style={{ margin: 0 }}>Gửi thông báo khuyến mãi</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 0, fontSize: '18px', cursor: 'pointer', color: '#8a93a7' }}>✕</button>
        </div>

        <div className="form">
          <div className="field">
            <label>Chương trình khuyến mãi:</label>
            <select
              className="select"
              value={promotionId}
              onChange={(e) => setPromotionId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">-- Chọn chương trình --</option>
              {promotions.map((p) => (
                <option key={p.promotionId} value={p.promotionId}>
                  #{p.promotionId} · {p.promotionName} ({TYPE_LABEL[p.promoType] ?? p.promoType})
                </option>
              ))}
            </select>
          </div>

          {promo?.promoType === 'PRODUCT' && (
            <div className="field">
              <label>Đính kèm sản phẩm (khách bấm thông báo sẽ mở trang sản phẩm):</label>
              <select
                className="select"
                value={productId}
                onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">-- Không đính kèm --</option>
                {products.map((p) => (
                  <option key={p.productId} value={p.productId}>{p.productName} (-{p.discountPercent}%)</option>
                ))}
              </select>
              {products.length === 0 && (
                <small style={{ color: '#8a93a7' }}>Chương trình này chưa có sản phẩm nào.</small>
              )}
            </div>
          )}

          <div className="field">
            <label>Đối tượng nhận:</label>
            <div style={{ display: 'flex', gap: '16px' }}>
              <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <input type="radio" checked={targetType === 'ALL'} onChange={() => setTargetType('ALL')} />
                Tất cả khách hàng
              </label>
              <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <input type="radio" checked={targetType === 'SELECTED'} onChange={() => setTargetType('SELECTED')} />
                Chọn khách hàng
              </label>
            </div>
          </div>

          {targetType === 'SELECTED' && (
            <div className="field">
              <label>Khách hàng ({selected.size} đã chọn):</label>
              <input type="text" placeholder="Tên, SĐT hoặc email…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid #e3e8f2', borderRadius: '8px', marginTop: '8px' }}>
                {customerError ? (
                  <div style={{ padding: '12px', color: '#c92a2a', fontSize: '13px' }}>{customerError}</div>
                ) : results.length === 0 ? (
                  <div style={{ padding: '12px', color: '#8a93a7', fontSize: '13px' }}>Không có khách hàng (có tài khoản) phù hợp</div>
                ) : (
                  results.map((c) => (
                    <label key={c.customerId} style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #f0f2f8', cursor: 'pointer' }}>
                      <input type="checkbox" checked={selected.has(c.customerId)} onChange={() => toggle(c)} />
                      <span style={{ flex: 1 }}>{c.name}</span>
                      <span style={{ color: '#8a93a7', fontSize: '12.5px' }}>{c.phone ?? ''}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="field">
            <label>Kênh gửi:</label>
            <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <input type="checkbox" checked disabled />
              Thông báo trong app
            </label>
          </div>

          <div className="field">
            <label>Tiêu đề:</label>
            <input type="text" maxLength={150} value={title} onChange={(e) => { setTitle(e.target.value); setEdited(true); }} />
          </div>

          <div className="field">
            <label>Nội dung ngắn:</label>
            <textarea rows={3} value={content} onChange={(e) => { setContent(e.target.value); setEdited(true); }} />
          </div>

          <div className="form__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>Hủy</button>
            <button type="button" className="btn btn--primary" disabled={!canSend} onClick={handleSend}>
              {sending ? 'Đang gửi...' : 'Lưu & Gửi thông báo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

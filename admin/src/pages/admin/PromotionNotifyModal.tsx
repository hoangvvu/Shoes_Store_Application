import { useEffect, useRef, useState } from 'react';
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
  hasAccount: boolean;
}

/** Số khách tải mỗi lần (giống kiểu phân trang của trang Khách hàng). */
const CUSTOMER_PAGE_SIZE = 20;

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
  const [listPage, setListPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [selected, setSelected] = useState<Map<number, CustomerOption>>(new Map());
  const [sending, setSending] = useState(false);
  const requestSeq = useRef(0); // bỏ qua kết quả của request cũ khi gõ tìm kiếm nhanh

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

  /** Tải 1 trang khách hàng (giống CustomerManager). append=true → nối thêm vào danh sách hiện có. */
  async function loadCustomers(pageNum: number, append: boolean) {
    const seq = ++requestSeq.current;
    setLoadingList(true);
    try {
      const res = await customerService.list({ ...EMPTY_FILTERS, q: search.trim() }, pageNum, CUSTOMER_PAGE_SIZE);
      if (seq !== requestSeq.current) return;
      const mapped: CustomerOption[] = res.items.map((c) => ({
        customerId: c.customerId,
        name: c.fullName,
        phone: c.phone,
        hasAccount: !!c.hasAccount,
      }));
      setCustomerError('');
      setResults((prev) => (append ? [...prev, ...mapped.filter((m) => !prev.some((p) => p.customerId === m.customerId))] : mapped));
      setListPage(res.page ?? pageNum);
      setTotalPages(res.totalPages ?? 1);
      setTotalCustomers(res.total ?? mapped.length);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      if (!append) setResults([]);
      setCustomerError(getErrorMessage(err));
    } finally {
      if (seq === requestSeq.current) setLoadingList(false);
    }
  }

  // Tìm khách hàng (debounce 300ms) — luôn bắt đầu lại từ trang 1
  useEffect(() => {
    if (targetType !== 'SELECTED') return;
    const t = setTimeout(() => void loadCustomers(1, false), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, targetType]);

  const toggle = (c: CustomerOption) => {
    if (!c.hasAccount) return; // khách tại quầy không có app → không nhận được thông báo
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(c.customerId)) next.delete(c.customerId);
      else next.set(c.customerId, c);
      return next;
    });
  };

  const selectableResults = results.filter((c) => c.hasAccount);
  const allShownSelected = selectableResults.length > 0 && selectableResults.every((c) => selected.has(c.customerId));

  const toggleAllShown = () =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (allShownSelected) selectableResults.forEach((c) => next.delete(c.customerId));
      else selectableResults.forEach((c) => next.set(c.customerId, c));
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
      {/* Khung modal giới hạn 90% chiều cao màn hình: tiêu đề & nút gửi luôn hiện, phần giữa cuộn được */}
      <div
        className="modal"
        style={{ maxWidth: '620px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexShrink: 0 }}>
          <h2 className="modal__title" style={{ margin: 0 }}>Gửi thông báo khuyến mãi</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 0, fontSize: '18px', cursor: 'pointer', color: '#8a93a7' }}>✕</button>
        </div>

        <div className="form" style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: '6px' }}>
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ margin: 0 }}>Khách hàng ({selected.size} đã chọn):</label>
                {selectableResults.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAllShown}
                    style={{ background: 'none', border: 0, color: '#3b5bdb', cursor: 'pointer', fontSize: '13px' }}
                  >
                    {allShownSelected ? 'Bỏ chọn danh sách đang hiện' : 'Chọn tất cả đang hiện'}
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="Tên, SĐT hoặc email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ marginTop: '6px' }}
              />
              <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #e3e8f2', borderRadius: '8px', marginTop: '8px' }}>
                {customerError ? (
                  <div style={{ padding: '12px', color: '#c92a2a', fontSize: '13px' }}>{customerError}</div>
                ) : results.length === 0 ? (
                  <div style={{ padding: '12px', color: '#8a93a7', fontSize: '13px' }}>
                    {loadingList ? 'Đang tải…' : 'Không có khách hàng phù hợp'}
                  </div>
                ) : (
                  <>
                    {results.map((c) => (
                      <label
                        key={c.customerId}
                        style={{
                          display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 12px',
                          borderBottom: '1px solid #f0f2f8',
                          cursor: c.hasAccount ? 'pointer' : 'not-allowed',
                          opacity: c.hasAccount ? 1 : 0.55,
                        }}
                        title={c.hasAccount ? undefined : 'Khách tại quầy chưa có tài khoản app nên không nhận được thông báo'}
                      >
                        <input
                          type="checkbox"
                          disabled={!c.hasAccount}
                          checked={selected.has(c.customerId)}
                          onChange={() => toggle(c)}
                        />
                        <span style={{ flex: 1 }}>{c.name}</span>
                        {!c.hasAccount && <span style={{ color: '#8a93a7', fontSize: '12px' }}>Tại quầy</span>}
                        <span style={{ color: '#8a93a7', fontSize: '12.5px' }}>{c.phone ?? ''}</span>
                      </label>
                    ))}
                    {listPage < totalPages && (
                      <button
                        type="button"
                        disabled={loadingList}
                        onClick={() => void loadCustomers(listPage + 1, true)}
                        style={{ width: '100%', padding: '10px', background: '#f7f8fc', border: 0, cursor: 'pointer', color: '#3b5bdb', fontSize: '13px' }}
                      >
                        {loadingList ? 'Đang tải…' : 'Tải thêm khách hàng'}
                      </button>
                    )}
                  </>
                )}
              </div>
              {!customerError && results.length > 0 && (
                <small style={{ color: '#8a93a7' }}>
                  Đang hiện {results.length}/{totalCustomers} khách. Khách “Tại quầy” chưa có tài khoản nên không thể nhận thông báo trong app.
                </small>
              )}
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
            <textarea
              rows={3}
              value={content}
              style={{ width: '100%', resize: 'vertical', boxSizing: 'border-box' }}
              onChange={(e) => { setContent(e.target.value); setEdited(true); }}
            />
          </div>
        </div>

        <div className="form__actions" style={{ flexShrink: 0, marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #f0f2f8' }}>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Hủy</button>
          <button type="button" className="btn btn--primary" disabled={!canSend} onClick={handleSend}>
            {sending ? 'Đang gửi...' : 'Lưu & Gửi thông báo'}
          </button>
        </div>
      </div>
    </div>
  );
}

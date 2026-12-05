import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { productService } from '../../services/product.service';
import type { ProductDetail } from '../../types/product';
import { getErrorMessage } from '../../utils/error';
import { formatNumber, formatVnd, parseImageUrls } from '../../utils/format';
import { ColorDot } from '../common/Widgets';

interface Props {
  productId: number;
  /** Không còn dùng (đã bỏ trang chi tiết). */
  basePath?: string;
  canEdit?: boolean;
  refreshKey?: number;
  onEdit?: (product: ProductDetail) => void;
  onAddVariants?: (product: ProductDetail) => void;
  onToggleActive?: (product: ProductDetail) => void;
  onDelete?: (product: ProductDetail) => void;
}

const stockClass = (n: number) => (n <= 0 ? 'badge--danger' : n <= 5 ? 'badge--warning' : 'badge--ok');

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: '7px 0' }}>
      <span className="muted" style={{ flexShrink: 0 }}>{label}</span>
      <span style={{ textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  );
}

/** Main–Subform: khung "Chi tiết" bên phải danh sách sản phẩm (cùng phong cách Hóa đơn). */
export function ProductDetailPanel({
  productId,
  canEdit = true,
  refreshKey = 0,
  onEdit,
  onAddVariants,
  onToggleActive,
  onDelete,
}: Props) {
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [error, setError] = useState('');
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      setProduct(await productService.get(productId));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [productId]);

  useEffect(() => {
    setProduct(null);
    setActiveImgIdx(0);
    void load();
  }, [load, refreshKey]);

  const images = useMemo(() => parseImageUrls(product?.imageUrl), [product?.imageUrl]);
  const mainImage = images[activeImgIdx] ?? images[0] ?? '';

  const box: React.CSSProperties = {
    background: '#fff',
    border: '1px solid #e2e8f0',
    borderRadius: 14,
    padding: 18,
    minWidth: 0,
  };

  if (error) {
    return <div style={box}><p className="form-error">{error}</p></div>;
  }
  if (!product) {
    return <div style={box}><p className="muted">Đang tải chi tiết sản phẩm…</p></div>;
  }

  const totalStock = product.variants.reduce((sum, v) => sum + v.stockQuantity, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
      {/* ===== Chi tiết sản phẩm (hiện đầu tiên) ===== */}
      <section style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1.05em' }}>Chi tiết sản phẩm</h3>
          {canEdit && (
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {onEdit && (
                <button type="button" className="btn btn--primary" onClick={() => onEdit(product)}>Sửa</button>
              )}
              {onToggleActive && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => onToggleActive(product)}
                  title={product.isActive ? 'Chuyển sang ngừng kinh doanh' : 'Bật lại kinh doanh'}
                >
                  {product.isActive ? 'Ẩn' : 'Hiện'}
                </button>
              )}
              {onDelete && (
                <button type="button" className="btn btn--danger" onClick={() => onDelete(product)}>Xóa</button>
              )}
            </div>
          )}
        </div>

        {/* Ảnh */}
        {mainImage ? (
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 190,
              borderRadius: 10,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <img src={mainImage} alt={product.productName} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
            {images.length > 1 && (
              <span
                style={{
                  position: 'absolute', right: 8, bottom: 8, background: 'rgba(15,23,42,0.72)',
                  color: '#fff', fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999,
                }}
              >
                Ảnh {activeImgIdx + 1} / {images.length}
              </span>
            )}
          </div>
        ) : (
          <div
            style={{
              width: '100%', height: 90, borderRadius: 10, border: '1px dashed #cbd5e1',
              background: '#f8fafc', display: 'grid', placeItems: 'center', color: '#94a3b8', fontSize: 13,
            }}
          >
            Chưa có hình ảnh sản phẩm
          </div>
        )}
        {images.length > 1 && (
          <div style={{ display: 'flex', gap: 8, marginTop: 8, overflowX: 'auto', paddingBottom: 2 }}>
            {images.map((imgUrl, idx) => (
              <button
                key={`${imgUrl}-${idx}`}
                type="button"
                onClick={() => setActiveImgIdx(idx)}
                style={{
                  padding: 2, borderRadius: 8, flexShrink: 0, width: 50, height: 50, overflow: 'hidden',
                  border: idx === activeImgIdx ? '2px solid #2563eb' : '1px solid #e2e8f0',
                  background: '#fff', cursor: 'pointer',
                }}
                title={idx === 0 ? 'Ảnh đại diện mặc định' : `Ảnh #${idx + 1}`}
              >
                <img src={imgUrl} alt={`${product.productName} ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 5 }} />
              </button>
            ))}
          </div>
        )}

        {/* Tên + giá lớn */}
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700, fontSize: '1.05em' }}>{product.productName}</div>
          <div className="muted small" style={{ marginTop: 2 }}>Mã SP #{product.productId} · ĐVT: {product.unit}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 12, paddingTop: 12, borderTop: '2px solid #0f172a' }}>
          <span style={{ fontWeight: 700 }}>Giá bán</span>
          <span style={{ fontWeight: 800, fontSize: '1.6em', color: '#2563eb' }}>{formatVnd(product.currentPrice)}</span>
        </div>

        {/* Biến thể dạng thẻ */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 10px' }}>
          <strong>Biến thể ({product.variants.length})</strong>
          {canEdit && onAddVariants && (
            <button type="button" className="btn btn--ghost" onClick={() => onAddVariants(product)}>
              + Thêm biến thể
            </button>
          )}
        </div>
        {product.variants.length === 0 ? (
          <p className="muted center">Sản phẩm chưa có biến thể nào.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {product.variants.map((v) => (
              <div
                key={v.variantId}
                style={{
                  background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10,
                  padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    Size {v.sizeLabel} · <ColorDot hex={v.hexCode} name={v.colorName} />
                  </div>
                  <div className="muted small" style={{ marginTop: 3, overflowWrap: 'anywhere' }}>
                    <code>{v.sku}</code>
                  </div>
                </div>
                <span className={`badge ${stockClass(v.stockQuantity)}`} style={{ flexShrink: 0 }}>
                  Tồn: {formatNumber(v.stockQuantity)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ===== Thông tin sản phẩm (bên dưới) ===== */}
      <section style={box}>
        <h3 style={{ margin: '0 0 6px', fontSize: '1.05em' }}>Thông tin sản phẩm</h3>
        <Row label="Trạng thái">
          <span className={`badge ${product.isActive ? 'badge--ok' : 'badge--muted'}`}>
            {product.isActive ? 'Đang bán' : 'Ẩn / Ngừng bán'}
          </span>
        </Row>
        <Row label="Danh mục">{product.categoryName || '—'}</Row>
        <Row label="Thương hiệu">{product.brandName || '—'}</Row>
        <Row label="Nhà cung cấp">{product.supplierName || '—'}</Row>
        <Row label="Số biến thể">{formatNumber(product.variants.length)} biến thể</Row>
        <Row label="Tổng tồn kho">
          <span className={`badge ${stockClass(totalStock)}`}>{formatNumber(totalStock)} {product.unit}</span>
        </Row>
        {product.description && <Row label="Mô tả">{product.description}</Row>}
      </section>
    </div>
  );
}

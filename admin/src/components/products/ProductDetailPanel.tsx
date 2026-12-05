import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { productService } from '../../services/product.service';
import type { ProductDetail } from '../../types/product';
import { getErrorMessage } from '../../utils/error';
import { formatNumber, formatVnd, parseImageUrls } from '../../utils/format';
import { InfoGrid, InfoItem } from '../common/InfoGrid';
import { ColorDot } from '../common/Widgets';

interface Props {
  productId: number;
  basePath: string;
  canEdit?: boolean;
  refreshKey?: number;
  onEdit?: (product: ProductDetail) => void;
  onAddVariants?: (product: ProductDetail) => void;
  onClose: () => void;
}

/** Main–Subform: Chi tiết sản phẩm hiển thị ở khung bên phải danh sách giống bên Hóa đơn. */
export function ProductDetailPanel({
  productId,
  basePath,
  canEdit = true,
  refreshKey = 0,
  onEdit,
  onAddVariants,
  onClose,
}: Props) {
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'info' | 'variants'>('info');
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

  if (error) {
    return (
      <div className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <p className="form-error">{error}</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="card" style={{ marginBottom: 0, minWidth: 0 }}>
        <p className="muted">Đang tải chi tiết sản phẩm…</p>
      </div>
    );
  }

  const totalStock = product.variants.reduce((sum, v) => sum + v.stockQuantity, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      {/* Top Action Bar giống bên Hóa đơn */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          background: '#f8fafc',
          padding: '10px 14px',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: '0.95em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {product.productName}
          </div>
          <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>
            Mã SP #{product.productId} · ĐVT: {product.unit}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {canEdit && onEdit && (
            <button
              type="button"
              className="btn btn--primary"
              style={{ padding: '5px 12px', fontSize: 13 }}
              onClick={() => onEdit(product)}
            >
              Sửa
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost"
            style={{ padding: '5px 10px', fontSize: 13 }}
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tab Navigation giống bên Hóa đơn */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', gap: 16 }}>
        <button
          type="button"
          onClick={() => setActiveTab('info')}
          style={{
            padding: '8px 4px',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'info' ? '2px solid #2563eb' : '2px solid transparent',
            fontWeight: activeTab === 'info' ? 600 : 400,
            color: activeTab === 'info' ? '#2563eb' : '#4b5563',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Thông tin sản phẩm
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('variants')}
          style={{
            padding: '8px 4px',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'variants' ? '2px solid #2563eb' : '2px solid transparent',
            fontWeight: activeTab === 'variants' ? 600 : 400,
            color: activeTab === 'variants' ? '#2563eb' : '#4b5563',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Biến thể ({product.variants.length})
        </button>
      </div>

      {/* Tab 1: Thông tin sản phẩm & Ảnh */}
      {activeTab === 'info' && (
        <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
          {/* Gallery ảnh sản phẩm (mặc định hiển thị ảnh đầu tiên) */}
          <div style={{ marginBottom: 16 }}>
            {mainImage ? (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 220,
                  borderRadius: 10,
                  overflow: 'hidden',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={mainImage}
                  alt={product.productName}
                  style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                />
                {images.length > 1 && (
                  <span
                    style={{
                      position: 'absolute',
                      right: 8,
                      bottom: 8,
                      background: 'rgba(15, 23, 42, 0.72)',
                      color: '#fff',
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 999,
                    }}
                  >
                    Ảnh {activeImgIdx + 1} / {images.length}
                  </span>
                )}
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  height: 120,
                  borderRadius: 10,
                  border: '1px dashed #cbd5e1',
                  background: '#f8fafc',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#94a3b8',
                  fontSize: 13,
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
                      padding: 2,
                      borderRadius: 8,
                      border: idx === activeImgIdx ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      background: '#fff',
                      cursor: 'pointer',
                      flexShrink: 0,
                      width: 54,
                      height: 54,
                      overflow: 'hidden',
                    }}
                    title={idx === 0 ? 'Ảnh đại diện mặc định' : `Ảnh #${idx + 1}`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.productName} ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 5 }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <InfoGrid>
            <InfoItem label="Giá bán">
              <strong style={{ color: '#059669' }}>{formatVnd(product.currentPrice)}</strong>
            </InfoItem>
            <InfoItem label="Trạng thái">
              <span className={`badge ${product.isActive ? 'badge--ok' : 'badge--muted'}`}>
                {product.isActive ? 'Đang bán' : 'Ẩn / Ngừng bán'}
              </span>
            </InfoItem>
            <InfoItem label="Danh mục">{product.categoryName || '—'}</InfoItem>
            <InfoItem label="Thương hiệu">{product.brandName || '—'}</InfoItem>
            <InfoItem label="Nhà cung cấp" wide>{product.supplierName || '—'}</InfoItem>
            <InfoItem label="Số biến thể">{formatNumber(product.variants.length)} biến thể</InfoItem>
            <InfoItem label="Tổng tồn kho">
              <span className={`badge ${totalStock <= 0 ? 'badge--danger' : totalStock <= 5 ? 'badge--warning' : 'badge--ok'}`}>
                {formatNumber(totalStock)} {product.unit}
              </span>
            </InfoItem>
            {product.description && <InfoItem label="Mô tả" wide>{product.description}</InfoItem>}
          </InfoGrid>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #eef2f6', display: 'flex', justifyContent: 'flex-end' }}>
            <Link to={`${basePath}/${product.productId}`} className="link" style={{ fontSize: 13.5 }}>
              Mở trang chi tiết đầy đủ →
            </Link>
          </div>
        </section>
      )}

      {/* Tab 2: Danh sách biến thể */}
      {activeTab === 'variants' && (
        <section className="card" style={{ marginBottom: 0, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Danh sách biến thể</h3>
            {canEdit && onAddVariants && (
              <button
                type="button"
                className="btn btn--ghost"
                style={{ padding: '4px 10px', fontSize: 12.5 }}
                onClick={() => onAddVariants(product)}
              >
                + Thêm biến thể
              </button>
            )}
          </div>

          {product.variants.length === 0 ? (
            <p className="muted center">Sản phẩm chưa có biến thể nào.</p>
          ) : (
            <div className="table-wrap" style={{ overflowX: 'auto', minWidth: 0 }}>
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Size</th>
                    <th>Màu</th>
                    <th className="num">Tồn</th>
                  </tr>
                </thead>
                <tbody>
                  {product.variants.map((v) => (
                    <tr key={v.variantId}>
                      <td><code>{v.sku}</code></td>
                      <td>{v.sizeLabel}</td>
                      <td><ColorDot hex={v.hexCode} name={v.colorName} /></td>
                      <td className="num">
                        <span className={`badge ${v.stockQuantity <= 0 ? 'badge--danger' : v.stockQuantity <= 5 ? 'badge--warning' : 'badge--ok'}`}>
                          {formatNumber(v.stockQuantity)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

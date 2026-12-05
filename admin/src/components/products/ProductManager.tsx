import { useState } from 'react';
import { catalogService, productService } from '../../services/product.service';
import type { Brand, Category, ProductDetail, ProductListItem } from '../../types/product';
import { getErrorMessage } from '../../utils/error';
import { formatNumber, formatVnd } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { FilterPanel } from '../common/FilterPanel';
import { LoadState, Thumb } from '../common/Widgets';
import { BulkVariantModal } from './BulkVariantModal';
import { ProductDetailPanel } from './ProductDetailPanel';
import { ProductFormModal } from './ProductFormModal';

const SIZE = 15;
const HEADER_H = 38;
/** Bảng và khung chi tiết cùng chiều cao, kéo dài theo màn hình. */
const PANEL_HEIGHT = 'calc(100vh - 48px)';

interface Props {
  /** Không còn dùng (đã bỏ trang chi tiết), giữ lại để nơi gọi cũ không lỗi. */
  basePath?: string;
  canEdit?: boolean;
}

interface ProductFilters {
  q: string;
  categoryId: string;
  brandId: string;
  isActive: string;
}

const EMPTY_FILTERS: ProductFilters = { q: '', categoryId: '', brandId: '', isActive: '' };

/** Dãy số trang bấm được (có dấu …), căn giữa. Trang đầu tiên của API là 1. */
function PageNumbers({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  const last = Math.max(1, totalPages);
  const items: (number | '…')[] = [];
  const near = new Set([1, last, page - 1, page, page + 1]);
  for (let i = 1; i <= last; i++) {
    if (near.has(i)) items.push(i);
    else if (items[items.length - 1] !== '…') items.push('…');
  }
  const btn = (active: boolean, disabled = false): React.CSSProperties => ({
    minWidth: 32, height: 32, padding: '0 8px', borderRadius: 8, cursor: disabled ? 'default' : 'pointer',
    border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
    background: active ? '#2563eb' : '#fff',
    color: active ? '#fff' : disabled ? '#cbd5e1' : '#334155',
    fontWeight: active ? 600 : 400,
  });
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, padding: '10px 0 2px' }}>
      <button type="button" style={btn(false, page <= 1)} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước">‹</button>
      {items.map((it, i) =>
        it === '…' ? (
          <span key={`d${i}`} className="muted" style={{ padding: '0 4px' }}>…</span>
        ) : (
          <button key={it} type="button" style={btn(it === page)} onClick={() => onChange(it)}>{it}</button>
        ),
      )}
      <button type="button" style={btn(false, page >= last)} disabled={page >= last} onClick={() => onChange(page + 1)} aria-label="Trang sau">›</button>
    </div>
  );
}

/** Quản lý danh sách sản phẩm dạng Main–Subform: bấm vào dòng để xem chi tiết ở cột "Chi tiết" bên phải. */
export function ProductManager({ canEdit = true }: Props) {
  const [draft, setDraft] = useState<ProductFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ProductFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);

  const [modal, setModal] = useState<{ product?: ProductDetail } | null>(null);
  const [bulkModal, setBulkModal] = useState<{ productId: number; productName: string } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

  const { data: categories } = useAsync(() => catalogService.list('categories'), []);
  const { data: brands } = useAsync(() => catalogService.list('brands'), []);

  const { data, loading, error, reload } = useAsync(
    () =>
      productService.list({
        q: applied.q.trim() || undefined,
        categoryId: applied.categoryId ? Number(applied.categoryId) : undefined,
        brandId: applied.brandId ? Number(applied.brandId) : undefined,
        isActive: applied.isActive === '' ? undefined : applied.isActive === 'true',
        page,
        size: SIZE,
      }),
    [applied, page],
  );

  const setField = (key: keyof ProductFilters) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  function applyFilters() {
    setApplied(draft);
    setPage(1);
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  }

  async function toggleActive(productId: number, isActive: boolean) {
    try {
      await productService.setActive(productId, !isActive);
      await reload();
      setDetailRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  async function remove(productId: number, productName: string) {
    if (!window.confirm(`Xóa mềm sản phẩm "${productName}" và toàn bộ biến thể? Các đơn hàng cũ vẫn được bảo lưu.`)) return;
    try {
      await productService.remove(productId);
      if (selectedId === productId) setSelectedId(null);
      await reload();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  return (
    <>
      {canEdit && (
        <div className="list-actions">
          <button className="btn btn--primary" onClick={() => setModal({})}>+ Thêm sản phẩm</button>
        </div>
      )}

      {/* ===== Khung tìm kiếm riêng (FilterPanel) ===== */}
      <FilterPanel
        placeholder="Tìm theo tên sản phẩm…"
        value={draft.q}
        onChange={(v) => setDraft((d) => ({ ...d, q: v }))}
        onSearch={applyFilters}
        onClear={clearFilters}
        summary={
          <span className="muted">
            Tổng của bộ lọc: <strong style={{ color: '#0f172a' }}>{formatNumber(data?.total ?? 0)}</strong> sản phẩm
          </span>
        }
        advanced={
          <>
            <select className="select" value={draft.categoryId} onChange={setField('categoryId')} aria-label="Lọc danh mục">
              <option value="">Tất cả danh mục</option>
              {categories?.map((c: Category) => (
                <option key={c.categoryId} value={String(c.categoryId)}>{c.categoryName}</option>
              ))}
            </select>
            <select className="select" value={draft.brandId} onChange={setField('brandId')} aria-label="Lọc thương hiệu">
              <option value="">Tất cả thương hiệu</option>
              {brands?.map((b: Brand) => (
                <option key={b.brandId} value={String(b.brandId)}>{b.brandName}</option>
              ))}
            </select>
            <select className="select" value={draft.isActive} onChange={setField('isActive')} aria-label="Lọc trạng thái">
              <option value="">Tất cả trạng thái</option>
              <option value="true">Đang kinh doanh</option>
              <option value="false">Ngừng kinh doanh</option>
            </select>
          </>
        }
      />

      {/* ===== Bảng + cột Chi tiết ===== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: selectedId !== null ? 'minmax(0, 1fr) 460px' : 'minmax(0, 1fr)',
          gap: 20,
          alignItems: 'stretch',
        }}
      >
        <div
          className="card"
          style={{ marginBottom: 0, minWidth: 0, display: 'flex', flexDirection: 'column', height: PANEL_HEIGHT, minHeight: 420 }}
        >
          <LoadState loading={loading} error={error} empty={!loading && data?.items.length === 0} emptyText="Không tìm thấy sản phẩm nào" />

          {data && data.items.length > 0 && (
            <div className="table-wrap" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              <table className="table">
                <thead>
                  <tr style={{ height: HEADER_H }}>
                    <th style={{ width: 64 }}>Ảnh</th>
                    <th>Tên sản phẩm</th>
                    <th className="num" style={{ paddingRight: 48 }}>Giá bán</th>
                    <th>Loại sản phẩm</th>
                    <th className="num">Biến thể</th>
                    <th className="num">Tổng tồn</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((p: ProductListItem) => (
                    <tr
                      key={p.productId}
                      onClick={() => setSelectedId((cur) => (cur === p.productId ? null : p.productId))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setSelectedId(p.productId);
                      }}
                      tabIndex={0}
                      style={{ cursor: 'pointer', background: selectedId === p.productId ? '#eef2ff' : undefined }}
                    >
                      <td><Thumb src={p.imageUrl} alt={p.productName} /></td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#2563eb' }}>{p.productName}</div>
                        <div className="muted small">#{p.productId} · ĐVT: {p.unit}</div>
                      </td>
                      <td className="num font-bold" style={{ paddingRight: 48 }}>{formatVnd(p.currentPrice)}</td>
                      <td>
                        <div>{p.categoryName || '—'}</div>
                        <small className="muted">{p.brandName || '—'}</small>
                        {p.supplierName && (
                          <div style={{ fontSize: '11px', color: '#4338CA', marginTop: 2 }}>NCC: {p.supplierName}</div>
                        )}
                      </td>
                      <td className="num">{formatNumber(p.variantCount)}</td>
                      <td className="num">
                        <span className={`badge ${p.totalStock <= 0 ? 'badge--danger' : p.totalStock <= 5 ? 'badge--warning' : 'badge--ok'}`}>
                          {formatNumber(p.totalStock)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${p.isActive ? 'badge--ok' : 'badge--muted'}`}>
                          {p.isActive ? 'Đang bán' : 'Ẩn / Ngừng bán'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Luôn hiện số trang, kể cả khi chỉ có 1 trang */}
          <PageNumbers page={data?.page ?? page} totalPages={data?.totalPages ?? 1} onChange={setPage} />
        </div>

        {selectedId !== null && (
          <aside
            className="card"
            style={{
              marginBottom: 0,
              padding: 0,
              minWidth: 0,
              height: PANEL_HEIGHT,
              minHeight: 420,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Dòng tiêu đề "Chi tiết" cao bằng dòng tiêu đề của bảng */}
            <div
              style={{
                height: HEADER_H,
                flexShrink: 0,
                boxSizing: 'border-box',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0 10px 0 16px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <span className="muted" style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.6, textTransform: 'uppercase' }}>
                Chi tiết
              </span>
              <button
                type="button"
                className="btn btn--ghost"
                style={{ padding: 0, width: 26, height: 26, fontSize: 12, lineHeight: 1 }}
                onClick={() => setSelectedId(null)}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 14 }}>
              <ProductDetailPanel
                productId={selectedId}
                canEdit={canEdit}
                refreshKey={detailRefreshKey}
                onEdit={(prod) => setModal({ product: prod })}
                onAddVariants={(prod) => setBulkModal({ productId: prod.productId, productName: prod.productName })}
                onToggleActive={(prod) => void toggleActive(prod.productId, prod.isActive)}
                onDelete={(prod) => void remove(prod.productId, prod.productName)}
              />
            </div>
          </aside>
        )}
      </div>

      {modal && (
        <ProductFormModal
          product={modal.product}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            void reload();
            setDetailRefreshKey((k) => k + 1);
          }}
        />
      )}

      {bulkModal && (
        <BulkVariantModal
          productId={bulkModal.productId}
          productName={bulkModal.productName}
          onClose={() => setBulkModal(null)}
          onSaved={() => {
            setBulkModal(null);
            void reload();
            setDetailRefreshKey((k) => k + 1);
          }}
        />
      )}
    </>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogService, productService } from '../../services/product.service';
import type { Brand, Category, ProductDetail, ProductListItem } from '../../types/product';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { getErrorMessage } from '../../utils/error';
import { formatNumber, formatVnd } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { PageHeader } from '../common/PageHeader';
import { SearchBar } from '../common/SearchBar';
import { LoadState, Thumb } from '../common/Widgets';
import { Pagination } from '../tables/Pagination';
import { BulkVariantModal } from './BulkVariantModal';
import { ProductDetailPanel } from './ProductDetailPanel';
import { ProductFormModal } from './ProductFormModal';

const SIZE = 10;

interface Props {
  basePath: string;
  canEdit?: boolean;
}

interface ProductFilters {
  q: string;
  categoryId: string;
  brandId: string;
  isActive: string;
}

const EMPTY_FILTERS: ProductFilters = { q: '', categoryId: '', brandId: '', isActive: '' };

/** Quản lý danh sách sản phẩm dạng Main–Subform: bấm vào vùng trống của dòng sản phẩm để xem chi tiết bên phải. */
export function ProductManager({ basePath, canEdit = true }: Props) {
  const { draft, applied, page, setPage, set, apply } = useSearchFilters<ProductFilters>(EMPTY_FILTERS);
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

  async function toggleActive(p: ProductListItem) {
    try {
      await productService.setActive(p.productId, !p.isActive);
      await reload();
      if (selectedId === p.productId) setDetailRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  async function remove(p: ProductListItem) {
    if (!window.confirm(`Xóa mềm sản phẩm "${p.productName}" và toàn bộ biến thể? Các đơn hàng cũ vẫn được bảo lưu.`)) return;
    try {
      await productService.remove(p.productId);
      if (selectedId === p.productId) setSelectedId(null);
      await reload();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Sản phẩm"
        actions={canEdit ? (
          <button className="btn btn--primary" onClick={() => setModal({})}>+ Thêm sản phẩm</button>
        ) : undefined}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: selectedId ? 'minmax(0, 1fr) 460px' : 'minmax(0, 1fr)',
          gap: 20,
          alignItems: 'start',
        }}
      >
        <div className="card" style={{ marginBottom: 0, minWidth: 0 }}>
          <SearchBar onSearch={apply}>
            <input
              className="search"
              placeholder="Tìm theo tên sản phẩm…"
              value={draft.q}
              onChange={set('q')}
            />
            <select
              className="select"
              value={draft.categoryId}
              onChange={set('categoryId')}
              aria-label="Lọc danh mục"
            >
              <option value="">Tất cả danh mục</option>
              {categories?.map((c: Category) => (
                <option key={c.categoryId} value={String(c.categoryId)}>{c.categoryName}</option>
              ))}
            </select>
            <select
              className="select"
              value={draft.brandId}
              onChange={set('brandId')}
              aria-label="Lọc thương hiệu"
            >
              <option value="">Tất cả thương hiệu</option>
              {brands?.map((b: Brand) => (
                <option key={b.brandId} value={String(b.brandId)}>{b.brandName}</option>
              ))}
            </select>
            <select
              className="select"
              value={draft.isActive}
              onChange={set('isActive')}
              aria-label="Lọc trạng thái"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="true">Đang kinh doanh</option>
              <option value="false">Ngừng kinh doanh</option>
            </select>
          </SearchBar>

          <LoadState loading={loading} error={error} empty={!loading && data?.items.length === 0} emptyText="Không tìm thấy sản phẩm nào" />

          {data && data.items.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>Ảnh</th>
                    <th>Tên sản phẩm</th>
                    <th>Loại sản phẩm</th>
                    <th className="num">Giá bán</th>
                    <th className="num">Biến thể</th>
                    <th className="num">Tổng tồn</th>
                    <th>Trạng thái</th>
                    <th className="actions-col" style={{ textAlign: 'right', minWidth: selectedId ? 210 : 260 }}>Thao tác</th>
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
                      style={{
                        cursor: 'pointer',
                        background: selectedId === p.productId ? '#eef2ff' : undefined,
                      }}
                    >
                      <td><Thumb src={p.imageUrl} alt={p.productName} /></td>
                      <td>
                        <Link
                          to={`${basePath}/${p.productId}`}
                          className="link"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {p.productName}
                        </Link>
                        <div className="muted small">#{p.productId} · ĐVT: {p.unit}</div>
                      </td>
                      <td>
                        <div>{p.categoryName || '—'}</div>
                        <small className="muted">{p.brandName || '—'}</small>
                        {p.supplierName && (
                          <div style={{ fontSize: '11px', color: '#4338CA', marginTop: 2 }}>
                            NCC: {p.supplierName}
                          </div>
                        )}
                      </td>
                      <td className="num font-bold">{formatVnd(p.currentPrice)}</td>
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
                      <td className="actions" onClick={(e) => e.stopPropagation()}>
                        <div className="actions-group">
                          <Link to={`${basePath}/${p.productId}`} className="btn btn--ghost">Chi tiết</Link>
                          {canEdit && (
                            <>
                              <button
                                className="btn btn--ghost"
                                onClick={() => setBulkModal({ productId: p.productId, productName: p.productName })}
                                title="Tạo tổ hợp biến thể Size × Màu cho sản phẩm"
                              >
                                Biến thể
                              </button>
                              <button
                                className="btn btn--ghost"
                                onClick={() => toggleActive(p)}
                                title={p.isActive ? 'Chuyển sang ngừng kinh doanh' : 'Bật lại kinh doanh'}
                              >
                                {p.isActive ? 'Ẩn' : 'Hiện'}
                              </button>
                              <button className="btn btn--danger" onClick={() => remove(p)}>Xóa</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
        </div>

        {selectedId !== null && (
          <aside
            style={{
              position: 'sticky',
              top: 16,
              maxHeight: 'calc(100vh - 32px)',
              overflowY: 'auto',
              minWidth: 0,
              width: '100%',
            }}
          >
            <ProductDetailPanel
              productId={selectedId}
              basePath={basePath}
              canEdit={canEdit}
              refreshKey={detailRefreshKey}
              onEdit={(prod) => setModal({ product: prod })}
              onAddVariants={(prod) => setBulkModal({ productId: prod.productId, productName: prod.productName })}
              onClose={() => setSelectedId(null)}
            />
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

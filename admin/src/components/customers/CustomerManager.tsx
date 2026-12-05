import { useEffect, useState } from 'react';
import { customerService } from '../../services/customer.service';
import type { CustomerFilters, CustomerDetail } from '../../types/customer';
import {
  ACCOUNT_FILTER_OPTIONS, AGE_GROUPS, EMPTY_FILTERS, GENDER_FILTER_OPTIONS, SORT_OPTIONS, SPEND_RANGES,
} from '../../utils/customerSearch';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { getErrorMessage } from '../../utils/error';
import { formatVnd } from '../../utils/format';
import { genderText } from '../../utils/person';
import { useAsync } from '../../utils/useAsync';
import { FilterPanel } from '../common/FilterPanel';
import { DetailColumn, PagerNumbers } from '../common/MasterDetail';
import { CreateAccountModal } from './CreateAccountModal';
import { CustomerDetailPanel } from './CustomerDetailPanel';
import { CustomerFormModal } from './CustomerFormModal';

/** Số dòng mỗi trang (đủ lấp đầy bảng). */
const SIZE = 15;

interface Props {
  /** Giữ lại để không phải sửa router; trang chi tiết riêng đã bỏ nên không còn dùng. */
  basePath?: string;
  /** Chỉ Admin được xóa mềm khách. */
  canDelete: boolean;
}

type SetFn = (k: keyof CustomerFilters) => (e: { target: { value: string } }) => void;

/** Trang "Khách hàng": danh sách bên trái, cột "Chi tiết" bên phải (không còn trang chi tiết riêng). */
export function CustomerManager({ canDelete }: Props) {
  const { draft, applied, page, setPage, set, apply } = useSearchFilters<CustomerFilters>(EMPTY_FILTERS);
  const setField = set as unknown as SetFn;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rev, setRev] = useState(0); // tăng lên để panel chi tiết tải lại
  const [clearing, setClearing] = useState(false);
  const [modal, setModal] = useState<{ customer?: CustomerDetail } | null>(null);
  const [accountFor, setAccountFor] = useState<CustomerDetail | null>(null);

  const { data, loading, error, reload } = useAsync(() => customerService.list(applied, page, SIZE), [applied, page]);

  // "Xóa lọc": đưa bản nháp về mặc định rồi áp dụng ở lượt render kế tiếp (khi draft đã cập nhật)
  useEffect(() => {
    if (!clearing) return;
    apply();
    setClearing(false);
  }, [clearing, apply]);

  function clearFilters() {
    (Object.keys(EMPTY_FILTERS) as (keyof CustomerFilters)[]).forEach((k) =>
      setField(k)({ target: { value: String(EMPTY_FILTERS[k]) } }));
    setClearing(true);
  }

  async function remove(id: number, name: string) {
    if (!window.confirm(`Xóa mềm khách "${name}"? Tài khoản liên kết cũng sẽ bị xóa, lịch sử đơn được giữ nguyên.`)) return;
    try {
      await customerService.remove(id);
      setSelectedId(null);
      await reload();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  async function openEdit(id: number) {
    try {
      setModal({ customer: await customerService.get(id) });
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  return (
    <>
      <div className="list-actions"><button className="btn btn--primary" onClick={() => setModal({})}>+ Thêm khách tại quầy</button></div>

      <FilterPanel
        placeholder="Tên, SĐT hoặc email…"
        value={draft.q}
        onChange={(v) => setField('q')({ target: { value: v } })}
        onSearch={() => { setSelectedId(null); apply(); }}
        onClear={clearFilters}
        summary={<>Tổng của bộ lọc: <strong>{data ? data.total : '…'}</strong> khách hàng</>}
        advanced={
          <>
            <select className="select" value={draft.gender} onChange={set('gender')} aria-label="Giới tính">
              {GENDER_FILTER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="select" value={draft.ageGroup} onChange={set('ageGroup')} aria-label="Độ tuổi">
              {AGE_GROUPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="select" value={draft.spend} onChange={set('spend')} aria-label="Mức mua hàng">
              {SPEND_RANGES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="select" value={draft.hasAccount} onChange={set('hasAccount')} aria-label="Tài khoản">
              {ACCOUNT_FILTER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="select" value={draft.sort} onChange={set('sort')} aria-label="Sắp xếp">
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>Sắp xếp: {o.label}</option>)}
            </select>
          </>
        }
      />

      <div className={`md-layout${selectedId === null ? ' md-layout--solo' : ''}`}>
        <section className="card md-col">
          {error && <p className="form-error" style={{ margin: 12 }}>{error}</p>}
          <div className="md-scroll">
            <table className="table md-table md-table--fixed">
              <colgroup>
                <col style={{ width: '5%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} />
                <col style={{ width: '20%' }} /><col style={{ width: '20%' }} /><col style={{ width: '15%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>STT</th><th>Họ tên</th><th>Tổng đã mua</th>
                  <th>Số điện thoại</th><th>Giới tính</th><th>Tài khoản</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={6} className="muted center">Đang tải…</td></tr>}
                {!loading && data?.items.length === 0 && <tr><td colSpan={6} className="muted center">Không có khách hàng nào phù hợp</td></tr>}
                {!loading &&
                  data?.items.map((c, i) => (
                    <tr key={c.customerId} className={c.customerId === selectedId ? 'is-selected' : ''} onClick={() => setSelectedId(c.customerId)}>
                      <td>{(data.page - 1) * SIZE + i + 1}</td>
                      <td><strong>{c.fullName}</strong></td>
                      <td>{formatVnd(c.totalPurchased)}</td>
                      <td>{c.phone ?? '—'}</td>
                      <td>{genderText(c.gender)}</td>
                      <td><span className={`badge ${c.hasAccount ? 'badge--ok' : 'badge--muted'}`}>{c.hasAccount ? 'Có tài khoản' : 'Tại quầy'}</span></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <PagerNumbers page={data?.page ?? page} totalPages={data?.totalPages ?? 1} onChange={setPage} />
        </section>

        {selectedId !== null && (
        <DetailColumn onClose={() => setSelectedId(null)}>
          {(
            <CustomerDetailPanel
              customerId={selectedId}
              rev={rev}
              canDelete={canDelete}
              onEdit={(c) => setModal({ customer: c })}
              onCreateAccount={setAccountFor}
              onDelete={remove}
            />
          )}
        </DetailColumn>
      )}
      </div>

      {modal && (
        <CustomerFormModal
          customer={modal.customer}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setRev((r) => r + 1);
            void reload();
          }}
        />
      )}

      {accountFor && (
        <CreateAccountModal
          customer={accountFor}
          onClose={() => setAccountFor(null)}
          onSaved={() => {
            setAccountFor(null);
            setRev((r) => r + 1); // tải lại panel chi tiết -> badge "Có tài khoản"
            void reload(); // tải lại bảng danh sách
          }}
        />
      )}
    </>
  );
}

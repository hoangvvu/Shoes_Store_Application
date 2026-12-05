import { useEffect, useState } from 'react';
import { EMPLOYEE_ROLES, ROLE_LABEL } from '../../config/roles';
import { employeeService } from '../../services/employee.service';
import type { EmployeeRole } from '../../types/auth';
import type { EmployeeDetail } from '../../types/employee';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { getErrorMessage } from '../../utils/error';
import { useAsync } from '../../utils/useAsync';
import { FilterPanel } from '../common/FilterPanel';
import { DetailColumn, PagerNumbers } from '../common/MasterDetail';
import { EmployeeDetailPanel } from './EmployeeDetailPanel';
import { EmployeeFormModal } from './EmployeeFormModal';
import { ResetPasswordModal } from './ResetPasswordModal';
import { RoleBadge } from './RoleBadge';

/** Số dòng mỗi trang (đủ lấp đầy bảng). */
const SIZE = 15;

interface EmployeeFilters {
  q: string;
  role: EmployeeRole | '';
  status: '' | 'ACTIVE' | 'LOCKED';
}
const EMPTY_FILTERS: EmployeeFilters = { q: '', role: '', status: '' };
type SetFn = (k: keyof EmployeeFilters) => (e: { target: { value: string } }) => void;

/** M3 #1 – Danh sách nhân viên (chỉ ADMIN): danh sách bên trái, cột "Chi tiết" bên phải. */
export function EmployeeManager(_props: { basePath?: string }) {
  const { draft, applied, page, setPage, set, apply } = useSearchFilters<EmployeeFilters>(EMPTY_FILTERS);
  const setField = set as unknown as SetFn;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rev, setRev] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [modal, setModal] = useState<{ employee?: EmployeeDetail } | null>(null);
  const [resetTarget, setResetTarget] = useState<{
    employeeId: number;
    fullName: string;
    username?: string | null;
    userId?: number | null;
  } | null>(null);

  const { data, loading, error, reload } = useAsync(
    () => {
      const params = {
        q: applied.q.trim() || undefined,
        role: applied.role || undefined,
        status: applied.status || undefined,
        page,
        size: SIZE,
      };
      return employeeService.list(params);
    },
    [applied, page],
  );

  useEffect(() => {
    if (!clearing) return;
    apply();
    setClearing(false);
  }, [clearing, apply]);

  function clearFilters() {
    setField('q')({ target: { value: '' } });
    setField('role')({ target: { value: '' } });
    setField('status')({ target: { value: '' } });
    setClearing(true);
  }

  async function refresh() {
    setRev((r) => r + 1);
    await reload();
  }

  async function remove(id: number, name: string) {
    if (!window.confirm(`Xóa mềm nhân viên "${name}"? Tài khoản đăng nhập cũng bị xóa mềm; lịch sử đơn, phiếu nhập vẫn được giữ.`)) return;
    try {
      await employeeService.remove(id);
      setSelectedId(null);
      await reload();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  async function toggleLock(userId: number, locked: boolean) {
    try {
      await employeeService.setLocked(userId, !locked);
      await refresh();
    } catch (err) {
      window.alert(getErrorMessage(err));
    }
  }

  return (
    <>
      <div className="list-actions"><button className="btn btn--primary" onClick={() => setModal({})}>+ Thêm nhân viên</button></div>

      <FilterPanel
        placeholder="Tìm theo tên hoặc số điện thoại…"
        value={draft.q}
        onChange={(v) => setField('q')({ target: { value: v } })}
        onSearch={() => { setSelectedId(null); apply(); }}
        onClear={clearFilters}
        summary={<>Tổng của bộ lọc: <strong>{data ? data.total : '…'}</strong> nhân viên</>}
        advanced={
          <>
            <select className="select" value={draft.role} onChange={set('role')} aria-label="Lọc vai trò">
              <option value="">Tất cả vai trò</option>
              {EMPLOYEE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <select className="select" value={draft.status} onChange={set('status')} aria-label="Lọc trạng thái">
              <option value="">Tất cả trạng thái</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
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
                <tr><th>STT</th><th>Họ tên</th><th>Số điện thoại</th><th>Vai trò</th><th>Tài khoản</th><th>Trạng thái</th></tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={6} className="muted center">Đang tải…</td></tr>}
                {!loading && data?.items.length === 0 && <tr><td colSpan={6} className="muted center">Không có nhân viên nào</td></tr>}
                {!loading &&
                  data?.items.map((e, i) => (
                    <tr key={e.employeeId} className={e.employeeId === selectedId ? 'is-selected' : ''} onClick={() => setSelectedId(e.employeeId)}>
                      <td>{(data.page - 1) * SIZE + i + 1}</td>
                      <td><strong>{e.fullName}</strong></td>
                      <td>{e.phone ?? <span className="muted">Chưa có</span>}</td>
                      <td>{e.role ? <RoleBadge role={e.role} /> : '—'}</td>
                      <td>{e.username ?? <span className="muted">Chưa có</span>}</td>
                      <td><span className={`badge ${e.isLocked ? 'badge--danger' : 'badge--ok'}`}>{e.isLocked ? 'Đã khóa' : 'Hoạt động'}</span></td>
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
            <EmployeeDetailPanel
              employeeId={selectedId}
              rev={rev}
              onEdit={(emp) => setModal({ employee: emp })}
              onResetPassword={(emp) =>
                setResetTarget({ employeeId: emp.employeeId, fullName: emp.fullName, username: emp.username, userId: emp.userId })}
              onToggleLock={toggleLock}
              onDelete={remove}
            />
          )}
        </DetailColumn>
      )}
      </div>

      {modal && (
        <EmployeeFormModal
          employee={modal.employee}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            void refresh();
          }}
        />
      )}

      {resetTarget && (
        <ResetPasswordModal
          employee={resetTarget}
          onClose={() => setResetTarget(null)}
          onSuccess={() => void refresh()}
        />
      )}
    </>
  );
}

import { ROLE_LABEL } from '../../config/roles';
import { employeeService } from '../../services/employee.service';
import type { EmployeeDetail } from '../../types/employee';
import { formatDateTime } from '../../utils/format';
import { useAsync } from '../../utils/useAsync';
import { formatYmdVn } from '../../utils/validators';
import { Box, Row } from '../common/MasterDetail';
import { RoleBadge } from './RoleBadge';

interface Props {
  employeeId: number;
  /** Đổi giá trị này để tải lại sau khi sửa / khóa / cấp lại mật khẩu. */
  rev: number;
  onEdit: (e: EmployeeDetail) => void;
  onResetPassword: (e: EmployeeDetail) => void;
  onToggleLock: (userId: number, locked: boolean) => void;
  onDelete: (id: number, name: string) => void;
}

/** Nội dung cột "Chi tiết" của nhân viên (thay cho trang chi tiết cũ). */
export function EmployeeDetailPanel({ employeeId, rev, onEdit, onResetPassword, onToggleLock, onDelete }: Props) {
  const { data: emp, loading, error } = useAsync(() => employeeService.get(employeeId), [employeeId, rev]);

  if (loading && !emp) return <p className="muted md-body">Đang tải…</p>;
  if (error || !emp) return <p className="form-error md-body">{error || 'Không tìm thấy nhân viên'}</p>;

  return (
    <div className="md-body">
      <div className="md-top">
        <div className="md-top__name">{emp.fullName}</div>
        <div className="md-top__sub">
          {emp.role ? <RoleBadge role={emp.role} /> : null}
          <span className={`badge ${emp.isLocked ? 'badge--danger' : 'badge--ok'}`}>{emp.isLocked ? 'Đã khóa' : 'Hoạt động'}</span>
        </div>
      </div>

      <div className="md-actions">
        <button className="btn btn--primary" onClick={() => onEdit(emp)}>Sửa</button>
        {emp.userId && (
          <>
            <button className="btn btn--ghost" onClick={() => onResetPassword(emp)}>Cấp lại MK</button>
            <button className="btn btn--ghost" onClick={() => onToggleLock(emp.userId!, emp.isLocked)}>{emp.isLocked ? 'Mở khóa' : 'Khóa'}</button>
          </>
        )}
        <button className="btn btn--danger" onClick={() => onDelete(emp.employeeId, emp.fullName)}>Xóa</button>
      </div>

      {(
        <>
          <Box title="Thông tin cá nhân">
            <Row label="Mã nhân viên">#{emp.employeeId}</Row>
            <Row label="Họ và tên"><strong>{emp.fullName}</strong></Row>
            <Row label="Số điện thoại">{emp.phone || '—'}</Row>
            <Row label="Ngày sinh">{formatYmdVn(emp.dateOfBirth)}</Row>
            <Row label="Địa chỉ">{emp.address || '—'}</Row>
          </Box>
          <Box title="Tài khoản hệ thống">
            <Row label="Tên đăng nhập">{emp.username ? <code>{emp.username}</code> : <span className="muted">Chưa liên kết</span>}</Row>
            <Row label="Vai trò">{emp.role ? ROLE_LABEL[emp.role] : '—'}</Row>
            <Row label="Trạng thái">{emp.isLocked ? 'Tài khoản bị khóa' : 'Đang hoạt động'}</Row>
            <Row label="Ngày tạo">{emp.createdAt ? formatDateTime(emp.createdAt) : '—'}</Row>
          </Box>
        </>
      )}

    </div>
  );
}

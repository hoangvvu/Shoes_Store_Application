import { customerService } from '../../services/customer.service';
import type { CustomerDetail } from '../../types/customer';
import { ADDRESS_LABEL, formatVnd, joinAddress } from '../../utils/format';
import { genderText } from '../../utils/person';
import { useAsync } from '../../utils/useAsync';
import { Box, Row } from '../common/MasterDetail';

interface Props {
  customerId: number;
  /** Đổi giá trị này để tải lại sau khi sửa. */
  rev: number;
  canDelete: boolean;
  onEdit: (c: CustomerDetail) => void;
  /** Mở modal tạo tài khoản (chỉ hiện với khách chưa có tài khoản). */
  onCreateAccount: (c: CustomerDetail) => void;
  onDelete: (id: number, name: string) => void;
}

/** Nội dung cột "Chi tiết" của khách hàng (thay cho trang chi tiết cũ). */
export function CustomerDetailPanel({ customerId, rev, canDelete, onEdit, onCreateAccount, onDelete }: Props) {
  const { data, loading, error } = useAsync(() => customerService.get(customerId), [customerId, rev]);

  if (loading && !data) return <p className="muted md-body">Đang tải…</p>;
  if (error || !data) return <p className="form-error md-body">{error || 'Không tìm thấy khách hàng'}</p>;

  return (
    <div className="md-body">
      <div className="md-top">
        <div className="muted small">Tổng tiền đã mua</div>
        <div className="md-amount">{formatVnd(data.totalPurchased)}</div>
        <div className="md-top__name">{data.fullName}</div>
        <div className="md-top__sub">
          <span className={`badge ${data.hasAccount ? 'badge--ok' : 'badge--muted'}`}>{data.hasAccount ? 'Có tài khoản' : 'Tại quầy'}</span>
        </div>
      </div>

      <div className="md-actions">
        <button className="btn btn--primary" onClick={() => onEdit(data)}>Sửa thông tin</button>
        {!data.hasAccount && <button className="btn btn--ghost" onClick={() => onCreateAccount(data)}>Tạo tài khoản</button>}
        {canDelete && <button className="btn btn--danger" onClick={() => onDelete(data.customerId, data.fullName)}>Xóa mềm</button>}
      </div>

      {(
        <>
          <Box title="Thông tin khách hàng">
            <Row label="Họ">{data.lastName}</Row>
            <Row label="Tên">{data.firstName}</Row>
            <Row label="Số điện thoại">{data.phone ?? '—'}</Row>
            <Row label="Email">{data.email ?? '—'}</Row>
            <Row label="Giới tính">{genderText(data.gender)}</Row>
            <Row label="Ngày sinh">{data.dateOfBirth ? data.dateOfBirth.slice(0, 10).split('-').reverse().join('/') : '—'}</Row>
            <Row label="Tài khoản">{data.hasAccount ? 'Có tài khoản (app/web)' : 'Khách tại quầy'}</Row>
          </Box>
          <Box title={`Địa chỉ giao hàng (${data.addresses.length})`}>
            {data.addresses.length === 0 && <p className="muted">Chưa có địa chỉ.</p>}
            {data.addresses.map((a) => (
              <div key={a.addressId} className="md-card-item">
                <div className="md-card-item__line">
                  <strong>{a.receiverName}</strong>
                  <span>
                    <span className="badge badge--muted">{ADDRESS_LABEL[a.label]}</span>
                    {a.isDefault && <span className="badge badge--ok">Mặc định</span>}
                  </span>
                </div>
                <div>{a.receiverPhone}</div>
                <div className="muted">{joinAddress(a)}</div>
              </div>
            ))}
          </Box>
        </>
      )}

    </div>
  );
}

import { type FormEvent, useState } from 'react';
import { customerService } from '../../services/customer.service';
import type { CustomerListItem } from '../../types/customer';
import { EMPTY_ACCOUNT, validateAccount, type AccountDraft } from '../../utils/account';
import { getErrorMessage } from '../../utils/error';
import { GENDER_OPTIONS, todayYmd, validateCustomerBirthDate, validateEmail, type Gender } from '../../utils/person';
import { Modal } from '../common/Modal';
import { AccountFields } from './AccountFields';

interface Props {
  /** Không truyền = thêm khách tại quầy; có truyền = sửa. */
  customer?: Pick<CustomerListItem, 'customerId' | 'lastName' | 'firstName' | 'phone' | 'gender' | 'dateOfBirth' | 'email'>;
  onClose: () => void;
  onSaved: () => void;
}

export function CustomerFormModal({ customer, onClose, onSaved }: Props) {
  const [lastName, setLastName] = useState(customer?.lastName ?? '');
  const [firstName, setFirstName] = useState(customer?.firstName ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [gender, setGender] = useState<'' | Gender>(customer?.gender ?? '');
  const [dob, setDob] = useState(customer?.dateOfBirth ? customer.dateOfBirth.slice(0, 10) : '');
  const [email, setEmail] = useState(customer?.email ?? '');
  // Chỉ dùng khi thêm mới: tùy chọn tạo luôn tài khoản cho khách (không bắt buộc)
  const [createAccount, setCreateAccount] = useState(false);
  const [account, setAccount] = useState<AccountDraft>(EMPTY_ACCOUNT);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!lastName.trim()) return setError('Vui lòng nhập họ');
    if (lastName.trim().length > 50) return setError('Họ tối đa 50 ký tự');
    if (!firstName.trim()) return setError('Vui lòng nhập tên');
    if (firstName.trim().length > 50) return setError('Tên tối đa 50 ký tự');
    if (!/^(0|\+84)\d{9}$/.test(phone.trim())) return setError('Số điện thoại không hợp lệ');
    // Bắt buộc nhập đầy đủ để tránh thiếu thông tin khách hàng
    if (!gender) return setError('Vui lòng chọn giới tính');
    if (!dob) return setError('Vui lòng nhập ngày sinh');
    if (!email.trim()) return setError('Vui lòng nhập email');
    const msg = validateCustomerBirthDate(dob) || validateEmail(email);
    if (msg) return setError(msg);
    if (!customer && createAccount) {
      const accMsg = validateAccount(account);
      if (accMsg) return setError(accMsg);
    }

    setSaving(true);
    try {
      // Tất cả thông tin đều bắt buộc (đã kiểm tra ở trên)
      const values = {
        lastName: lastName.trim(),
        firstName: firstName.trim(),
        phone: phone.trim(),
        gender: gender as Gender,
        dateOfBirth: dob,
        email: email.trim(),
      };
      if (customer) await customerService.update(customer.customerId, values);
      else {
        await customerService.create({
          ...values,
          ...(createAccount ? { account: { username: account.username.trim(), password: account.password } } : {}),
        });
      }
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={customer ? 'Sửa thông tin khách hàng' : 'Thêm khách tại quầy'} onClose={onClose}>
      <form onSubmit={submit} className="form" noValidate>
        <div className="form__row">
          <label className="field">
            <span>Họ và tên đệm *</span>
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={50} placeholder="Nguyễn Văn" autoFocus />
          </label>
          <label className="field">
            <span>Tên *</span>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={50} placeholder="An" />
          </label>
        </div>
        <label className="field">
          <span>Số điện thoại *</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </label>
        <div className="form__row">
          <label className="field">
            <span>Giới tính *</span>
            <select className="select" value={gender} onChange={(e) => setGender(e.target.value as '' | Gender)}>
              <option value="">-- Chọn giới tính --</option>
              {GENDER_OPTIONS.filter((o) => o.value !== '').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Ngày sinh *</span>
            <input type="date" value={dob} max={todayYmd()} min="1900-01-01" onChange={(e) => setDob(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Email *</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ten@example.com" maxLength={100} />
        </label>
        {!customer && (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={createAccount}
                onChange={(e) => setCreateAccount(e.target.checked)}
                style={{ width: 'auto', margin: 0 }}
              />
              <span>Tạo tài khoản đăng nhập cho khách này <span className="muted">(không bắt buộc)</span></span>
            </label>
            {createAccount && <AccountFields value={account} onChange={setAccount} autoFocus />}
          </>
        )}
        <p className="muted">Vui lòng nhập đầy đủ tất cả thông tin (*).{!customer && !createAccount && ' Khách mua trực tiếp không cần tài khoản đăng nhập.'}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  );
}

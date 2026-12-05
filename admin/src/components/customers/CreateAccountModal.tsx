import { type FormEvent, useState } from 'react';
import { customerService } from '../../services/customer.service';
import { EMPTY_ACCOUNT, validateAccount, type AccountDraft } from '../../utils/account';
import { getErrorMessage } from '../../utils/error';
import { Modal } from '../common/Modal';
import { AccountFields } from './AccountFields';

interface Props {
  customer: { customerId: number; fullName: string };
  onClose: () => void;
  onSaved: () => void;
}

/** Tạo tài khoản đăng nhập cho khách đã có sẵn (đang là "Tại quầy") và chuyển họ sang "Có tài khoản". */
export function CreateAccountModal({ customer, onClose, onSaved }: Props) {
  const [account, setAccount] = useState<AccountDraft>(EMPTY_ACCOUNT);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const msg = validateAccount(account);
    if (msg) return setError(msg);

    setSaving(true);
    try {
      await customerService.createAccount(customer.customerId, {
        username: account.username.trim(),
        password: account.password,
      });
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Tạo tài khoản cho khách" onClose={onClose}>
      <form onSubmit={submit} className="form" noValidate>
        <p className="muted">Khách hàng: <strong>{customer.fullName}</strong></p>
        <AccountFields value={account} onChange={setAccount} autoFocus />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? 'Đang tạo…' : 'Tạo tài khoản'}</button>
        </div>
      </form>
    </Modal>
  );
}

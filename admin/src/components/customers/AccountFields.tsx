import type { ChangeEvent } from 'react';
import type { AccountDraft } from '../../utils/account';

interface Props {
  value: AccountDraft;
  onChange: (v: AccountDraft) => void;
  autoFocus?: boolean;
}

/** Khối nhập tài khoản (tên đăng nhập + mật khẩu) dùng chung cho modal thêm khách và modal "Tạo tài khoản". */
export function AccountFields({ value, onChange, autoFocus }: Props) {
  const set = (k: keyof AccountDraft) => (e: ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });

  return (
    <>
      <label className="field">
        <span>Tên đăng nhập *</span>
        <input value={value.username} onChange={set('username')} maxLength={50} placeholder="4–50 ký tự" autoComplete="off" autoFocus={autoFocus} />
      </label>
      <div className="form__row">
        <label className="field">
          <span>Mật khẩu *</span>
          <input type="password" value={value.password} onChange={set('password')} autoComplete="new-password" />
        </label>
        <label className="field">
          <span>Nhập lại mật khẩu *</span>
          <input type="password" value={value.confirm} onChange={set('confirm')} autoComplete="new-password" />
        </label>
      </div>
      <p className="muted small">
        Tên đăng nhập: chữ cái, số, dấu _ hoặc -, không khoảng trắng. Mật khẩu: tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số.
        Hệ thống không tự gửi thông tin này cho khách, vui lòng báo trực tiếp.
      </p>
    </>
  );
}

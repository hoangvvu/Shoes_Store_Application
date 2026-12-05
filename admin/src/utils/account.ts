import { validateConfirmPassword, validatePassword, validateUsername } from './validators';

/** Bản nháp form tài khoản (admin nhập khi thêm khách / tạo tài khoản cho khách). */
export interface AccountDraft {
  username: string;
  password: string;
  confirm: string;
}

export const EMPTY_ACCOUNT: AccountDraft = { username: '', password: '', confirm: '' };

/** Trả về thông báo lỗi đầu tiên, hoặc '' nếu hợp lệ. Quy tắc nằm ở utils/validation. */
export function validateAccount(d: AccountDraft): string {
  return validateUsername(d.username) || validatePassword(d.password) || validateConfirmPassword(d.confirm, d.password);
}

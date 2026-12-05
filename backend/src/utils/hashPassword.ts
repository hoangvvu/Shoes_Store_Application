import bcrypt from 'bcryptjs';

/**
 * Băm mật khẩu bằng bcrypt. NẾU luồng đăng ký/đăng nhập hiện tại đã có hàm băm (và thư viện khác, vd `bcrypt`),
 * hãy xóa file này và đổi import trong customer.service.ts sang hàm đó để hai nơi băm giống nhau.
 */
export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, 10);

import { ROLES } from '../constants/auth.constant';
import { withTransaction, type Executor } from '../config/database';
import { AppError } from '../errors/AppError';
import { addressRepository } from '../repositories/address.repository';
import { customerRepository } from '../repositories/customer.repository';
import { invoiceRepository } from '../repositories/invoice.repository';
import { userRepository } from '../repositories/user.repository';
import type { AuthUser } from '../types/express';
import { yearsAgo } from '../utils/age';
import { hashPassword } from '../utils/hashPassword';
import { toPaged } from '../utils/pagination';
import { normalizePhone } from '../utils/phone';
import { setActor } from '../utils/session';
import { isDuplicateKey } from '../utils/sqlError';
import type {
  CreateCustomerAccountInput, CreateCustomerInput, CustomerListQuery, UpdateCustomerInput,
} from '../validators/customer.validator';

import { searchCache, SEARCH_TTL, invalidateAfter } from './cache.service';
const PHONE_TAKEN = () => AppError.conflict('Số điện thoại đã được đăng ký', 'PHONE_TAKEN');
const NOT_FOUND = () => AppError.notFound('Không tìm thấy khách hàng', 'CUSTOMER_NOT_FOUND');
const USERNAME_TAKEN = () => AppError.conflict('Tên đăng nhập đã được sử dụng', 'USERNAME_TAKEN');
const ALREADY_HAS_ACCOUNT = () => AppError.conflict('Khách hàng này đã có tài khoản', 'CUSTOMER_HAS_ACCOUNT');

/** Tạo user gắn với khách (gọi trong transaction đang mở). `passwordHash` đã băm sẵn ngoài transaction. */
async function addAccount(customerId: number, username: string, passwordHash: string, tx: Executor) {
  if (await userRepository.usernameExists(username, tx)) throw USERNAME_TAKEN();
  const role = await userRepository.findRoleByName(ROLES.CUSTOMER, tx);
  if (!role) throw AppError.notFound('Không tìm thấy vai trò khách hàng', 'ROLE_NOT_FOUND');
  await userRepository.insert({ username, passwordHash, roleId: role.roleId, userType: role.userType, customerId }, tx);
}

export const customerService = {
  async list(q: CustomerListQuery) {
    const filter = {
      q: q.q || undefined,
      gender: q.gender,
      hasAccount: q.hasAccount,
      bornOnOrBefore: q.ageMin !== undefined ? yearsAgo(q.ageMin) : undefined,
      bornAfter: q.ageMax !== undefined ? yearsAgo(q.ageMax + 1) : undefined,
      minPurchased: q.minPurchased,
      maxPurchased: q.maxPurchased,
      sort: q.sort,
      page: q.page,
      size: q.size,
    };
    return searchCache.getOrLoad('customers', { fn: 'customer.list', ...filter }, SEARCH_TTL.customers, async () => {
      const { rows, total } = await customerRepository.list(filter);
      return toPaged(rows, total, q.page, q.size);
    });
  },

  async getDetail(customerId: number) {
    const customer = await customerRepository.findById(customerId);
    if (!customer) throw NOT_FOUND();
    const [hasAccount, addresses, recentOrders] = await Promise.all([
      customerRepository.hasAccount(customerId),
      addressRepository.listByCustomer(customerId),
      invoiceRepository.findRecentByCustomer(customerId, 5),
    ]);
    return { ...customer, hasAccount, addresses, recentOrders };
  },

  /** Thêm khách tại quầy; nếu có `account` thì tạo luôn tài khoản đăng nhập (cùng một transaction). */
  async create(actor: AuthUser, input: CreateCustomerInput) {
    const phone = normalizePhone(input.phone);
    const passwordHash = input.account ? await hashPassword(input.account.password) : null; // băm ngoài transaction
    try {
      const id = await withTransaction(async (tx) => {
        await setActor(tx, actor.userId);
        if (await customerRepository.phoneExists(phone, null, tx)) throw PHONE_TAKEN();
        const customerId = await customerRepository.insert(
          {
            lastName: input.lastName, firstName: input.firstName, phone, gender: input.gender,
            dateOfBirth: input.dateOfBirth, email: input.email,
          },
          tx,
        );
        if (input.account && passwordHash) await addAccount(customerId, input.account.username, passwordHash, tx);
        return customerId;
      });
      return this.getDetail(id);
    } catch (err) {
      if (isDuplicateKey(err, 'uq_customers_phone')) throw PHONE_TAKEN();
      if (isDuplicateKey(err, 'uq_users_username')) throw USERNAME_TAKEN();
      throw err;
    }
  },

  /** Tạo tài khoản cho khách đã có (đang "Tại quầy"): sau đó hasAccount = true. */
  async createAccount(actor: AuthUser, customerId: number, input: CreateCustomerAccountInput) {
    const passwordHash = await hashPassword(input.password);
    try {
      await withTransaction(async (tx) => {
        await setActor(tx, actor.userId);
        if (!(await customerRepository.findById(customerId, tx))) throw NOT_FOUND();
        if (await customerRepository.hasAccount(customerId, tx)) throw ALREADY_HAS_ACCOUNT();
        await addAccount(customerId, input.username, passwordHash, tx);
      });
    } catch (err) {
      if (isDuplicateKey(err, 'uq_users_username')) throw USERNAME_TAKEN();
      throw err;
    }
    return this.getDetail(customerId);
  },

  /** Khách chỉ sửa hồ sơ của chính mình; NV/Admin sửa được mọi khách. */
  async update(actor: AuthUser, customerId: number, input: UpdateCustomerInput) {
    if (actor.role === ROLES.CUSTOMER && actor.customerId !== customerId) throw AppError.forbidden();
    const phone = input.phone ? normalizePhone(input.phone) : undefined;
    try {
      await withTransaction(async (tx) => {
        await setActor(tx, actor.userId);
        if (!(await customerRepository.findById(customerId, tx))) throw NOT_FOUND();
        if (phone && (await customerRepository.phoneExists(phone, customerId, tx))) throw PHONE_TAKEN();
        await customerRepository.update(
          customerId,
          {
            lastName: input.lastName, firstName: input.firstName, phone, gender: input.gender,
            dateOfBirth: input.dateOfBirth, email: input.email,
          },
          tx,
        );
      });
    } catch (err) {
      if (isDuplicateKey(err, 'uq_customers_phone')) throw PHONE_TAKEN();
      throw err;
    }
    return this.getDetail(customerId);
  },

  /** Xóa mềm khách + tài khoản liên kết; lịch sử đơn giữ nguyên. Chỉ Admin. */
  async remove(actor: AuthUser, customerId: number) {
    await withTransaction(async (tx) => {
      await setActor(tx, actor.userId);
      if (!(await customerRepository.findById(customerId, tx))) throw NOT_FOUND();
      if (await invoiceRepository.hasActiveByCustomer(customerId, tx)) {
        throw AppError.conflict('Khách còn đơn đang xử lý, hãy hoàn tất hoặc hủy đơn trước', 'CUSTOMER_HAS_ACTIVE_ORDERS');
      }
      await customerRepository.softDelete(customerId, tx);
      await userRepository.softDeleteByCustomerId(customerId, tx);
    });
  },
};

// Sau khi ghi thành công thì invalidate cache tìm kiếm liên quan
invalidateAfter(customerService, {
  create: ['customers'],
  createAccount: ['customers'],
  update: ['customers', 'orders', 'reviews'],
  remove: ['customers', 'orders', 'reviews'],
});

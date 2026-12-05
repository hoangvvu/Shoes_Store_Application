import type {
  AccountValues, CustomerCreateValues, CustomerDetail, CustomerFilters, CustomerFormValues, CustomerListItem, Paged,
} from '../types/customer';
import { toApiParams } from '../utils/customerSearch';
import { api } from './api';

export const customerService = {
  /** `filters` là bộ lọc ĐÃ ÁP DỤNG (sau khi bấm "Tìm kiếm"). */
  async list(filters: CustomerFilters, page: number, size: number): Promise<Paged<CustomerListItem>> {
    const { data } = await api.get<Paged<CustomerListItem>>('/customers', { params: { ...toApiParams(filters), page, size } });
    return data;
  },
  async get(id: number): Promise<CustomerDetail> {
    const { data } = await api.get<CustomerDetail>(`/customers/${id}`);
    return data;
  },
  /** Thêm khách tại quầy; truyền `account` để tạo luôn tài khoản (không bắt buộc). */
  async create(v: CustomerCreateValues): Promise<CustomerDetail> {
    const { data } = await api.post<CustomerDetail>('/customers', v);
    return data;
  },
  async update(id: number, v: Partial<CustomerFormValues>): Promise<CustomerDetail> {
    const { data } = await api.put<CustomerDetail>(`/customers/${id}`, v);
    return data;
  },
  /** Tạo tài khoản cho khách đã có (đang "Tại quầy"); backend đặt hasAccount = true. */
  async createAccount(id: number, v: AccountValues): Promise<CustomerDetail> {
    const { data } = await api.post<CustomerDetail>(`/customers/${id}/account`, v);
    return data;
  },
  async remove(id: number): Promise<void> {
    await api.delete(`/customers/${id}`);
  },
};

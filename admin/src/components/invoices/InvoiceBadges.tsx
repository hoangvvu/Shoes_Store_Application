import type { OrderStatus } from '../../types/order';
import { ORDER_STATUS_LABEL } from '../../utils/format';
import { PAYMENT_STATUS_LABEL } from '../../utils/order';

/** Trạng thái HOÀN THÀNH (xử lý đơn). */
export function CompletionBadge({ status }: { status: OrderStatus }) {
  const label = status === 'DELIVERED' ? 'Hoàn thành' : (ORDER_STATUS_LABEL[status] ?? status);
  return <span className={`badge status status--${status.toLowerCase()}`}>{label}</span>;
}

const PAY_CLASS: Record<string, string> = {
  PAID: 'pay--paid',
};

/** Trạng thái thanh toán: Chưa thanh toán · Thanh toán một phần · Đã thanh toán. */
export function PaymentBadge({ status }: { status: string }) {
  return <span className={`badge ${PAY_CLASS[status] ?? 'badge--muted'}`}>{PAYMENT_STATUS_LABEL[status] ?? status}</span>;
}
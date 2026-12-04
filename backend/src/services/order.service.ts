import { withTransaction, type Executor } from '../config/database';
import { ROLES } from '../constants/auth.constant';
import { CANCELLABLE, ORDER_STATUS_LABEL, type OrderStatus } from '../constants/order.constant';
import { AppError } from '../errors/AppError';
import { addressRepository } from '../repositories/address.repository';
import { cartRepository } from '../repositories/cart.repository';
import { notificationRepository } from '../repositories/notification.repository';
import { orderRepository } from '../repositories/order.repository';
import { orderPaymentRepository } from '../repositories/orderPayment.repository';
import { orderPromotionRepository } from '../repositories/orderPromotion.repository';
import type { AuthUser } from '../types/express';
import { toPaged } from '../utils/pagination';
import { setActor } from '../utils/session';
import { isDuplicateKey } from '../utils/sqlError';
import type { CreateOrderInput, LineInput, MyOrdersQuery, OrderListQuery, PosOrderInput, PosPreviewInput } from '../validators/order.validator';
import { cartService } from './cart.service';
import { renderOrderHtml } from './orderPrint.service';
import {
  VOUCHER_MESSAGE,
  calculateVoucherDiscountAmount,
  computeInvoiceDiscount,
  formatVoucherAppliedMessage,
  priceLines,
  type PricedLine,
} from './pricing.service';

import { searchCache, SEARCH_TTL, invalidateAfter } from './cache.service';
const NOT_FOUND = () => AppError.notFound('Không tìm thấy đơn hàng', 'ORDER_NOT_FOUND');

/** Gửi thông báo trong app cho khách khi nhân viên/admin đổi trạng thái đơn (chạy chung transaction với việc đổi trạng thái). */
async function notifyOrderStatus(
  auth: AuthUser,
  customerId: number | null,
  invoiceId: number,
  title: string,
  content: string,
  tx: Executor,
) {
  if (!customerId || !auth.employeeId) return; // đơn khách vãng lai (POS) hoặc người thao tác không phải nhân viên thì bỏ qua
  await notificationRepository.createForCustomer(
    { title, content, notificationType: 'ORDER', linkUrl: `/orders/${invoiceId}`, customerId, createdByEmployeeId: auth.employeeId },
    tx,
  );
}
const isStaff = (a: AuthUser) => a.role === ROLES.ADMIN || a.role === ROLES.SALES;

function customerIdOf(auth: AuthUser): number {
  if (!auth.customerId) throw AppError.forbidden();
  return auth.customerId;
}

const joinAddress = (a: { streetDetail: string; ward: string; district: string; province: string }) =>
  [a.streetDetail, a.ward, a.district, a.province].filter(Boolean).join(', ');

const stateError = (status: OrderStatus, action: string) =>
  AppError.conflict(`Đơn đang ở trạng thái "${ORDER_STATUS_LABEL[status]}", không thể ${action}`, 'INVALID_ORDER_STATE');

/** Ghi các dòng chi tiết + giảm giá hóa đơn theo đúng thứ tự: chi tiết trước, giảm giá hóa đơn sau. */
async function writeLinesAndDiscount(
  tx: Parameters<typeof orderRepository.insertDetail>[2],
  invoiceId: number,
  priced: PricedLine[],
  voucherCode: string | undefined,
  { strictVoucher, customerId }: { strictVoucher: boolean; customerId?: number | null },
) {
  for (const l of priced) {
    await orderRepository.insertDetail(
      invoiceId,
      { variantId: l.variantId, quantity: l.quantity, salePrice: l.unitPrice, discountAmount: l.lineDiscount },
      tx,
    ); // trigger tự cộng total_amount
  }
  const total = await orderRepository.getTotal(invoiceId, tx);
  const disc = await computeInvoiceDiscount(total, voucherCode, customerId, tx);
  if (
    strictVoucher &&
    voucherCode &&
    (disc.voucherStatus === 'NOT_FOUND' || disc.voucherStatus === 'EXHAUSTED' || disc.voucherStatus === 'ALREADY_USED')
  ) {
    throw AppError.badRequest(
      VOUCHER_MESSAGE[disc.voucherStatus],
      disc.voucherStatus === 'ALREADY_USED' ? 'VOUCHER_ALREADY_USED' : 'VOUCHER_INVALID',
    );
  }
  if (disc.voucherCode && !(await orderPromotionRepository.consumeVoucher(disc.voucherCode, tx))) {
    throw AppError.conflict(VOUCHER_MESSAGE.EXHAUSTED, 'VOUCHER_EXHAUSTED'); // vừa có người dùng hết lượt
  }
  await orderRepository.setInvoiceDiscount(
    invoiceId,
    { discountAmount: disc.amount, promotionId: disc.promotionId, voucherCode: disc.voucherCode },
    tx,
  );
  return { total, discount: disc, payable: total - disc.amount };
}

export const orderService = {
  /* ===================== KHÁCH ===================== */

  /** Xem trước: tính giá, khuyến mãi, voucher từ giỏ hiện tại, không ghi gì vào CSDL. */
  async preview(auth: AuthUser, voucherCode?: string) {
    const customerId = customerIdOf(auth);
    const cartId = await cartRepository.findActiveCartId(customerId);
    const cartItems = cartId ? await cartRepository.listItems(cartId) : [];
    const usable = cartItems.filter((i) => i.availability !== 'UNAVAILABLE');
    const { priced } = await priceLines(usable.map((i) => ({ variantId: i.variantId, quantity: i.quantity })));

    const total = priced.reduce((s, l) => s + l.lineTotal, 0);
    const disc = await computeInvoiceDiscount(total, voucherCode, customerId);
    const voucherMsg =
      disc.voucherStatus === 'OK' && disc.voucherDetail
        ? formatVoucherAppliedMessage(
            {
              discountType: disc.voucherDetail.discountType,
              percent: disc.voucherDetail.discountPercent,
              discountAmount: disc.voucherDetail.discountAmount,
              maxDiscountAmount: disc.voucherDetail.maxDiscountAmount,
            },
            disc.amount,
          )
        : VOUCHER_MESSAGE[disc.voucherStatus];
    const issues = [
      ...cartItems.filter((i) => i.availability === 'UNAVAILABLE').map((i) => ({ variantId: i.variantId, productName: i.productName, availability: i.availability, message: 'Sản phẩm không còn kinh doanh, sẽ bị bỏ khỏi đơn' })),
      ...priced
        .filter((l) => l.stockQuantity < l.quantity)
        .map((l) => ({ variantId: l.variantId, productName: l.productName, availability: l.stockQuantity === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK', message: l.stockQuantity === 0 ? 'Sản phẩm đã hết hàng' : `Kho chỉ còn ${l.stockQuantity} sản phẩm` })),
    ];
    return {
      items: priced.map((l) => ({
        variantId: l.variantId, productId: l.productId, productName: l.productName, imageUrl: l.imageUrl, sku: l.sku,
        sizeLabel: l.sizeLabel, colorName: l.colorName, quantity: l.quantity, unitPrice: l.unitPrice,
        discountPercent: l.discountPercent, lineDiscount: l.lineDiscount, lineTotal: l.lineTotal,
      })),
      totalAmount: total,
      invoiceDiscountPercent: disc.percent,
      invoiceDiscountSource: disc.source,
      discountAmount: disc.amount,
      amountPayable: total - disc.amount,
      voucher: voucherCode ? { code: voucherCode, status: disc.voucherStatus, message: voucherMsg } : null,
      issues,
      canPlaceOrder: priced.length > 0 && issues.every((i) => i.availability === 'UNAVAILABLE'),
    };
  },

  /** Đặt hàng online: 1 transaction duy nhất. Lỗi ở bước nào cũng ROLLBACK toàn bộ. */
  async create(auth: AuthUser, input: CreateOrderInput) {
    const customerId = customerIdOf(auth);
    const orderId = await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);

      const cartId = await orderRepository.lockActiveCartId(customerId, tx); // gửi lặp: lần 2 không còn giỏ ACTIVE
      if (!cartId) throw AppError.badRequest('Giỏ hàng đang trống', 'CART_EMPTY');
      const cartItems = await cartRepository.listItems(cartId, tx);
      const usable = cartItems.filter((i) => i.availability !== 'UNAVAILABLE'); // bỏ sản phẩm ngừng bán
      if (!usable.length) throw AppError.badRequest('Giỏ hàng không có sản phẩm hợp lệ', 'CART_EMPTY');

      const short = usable.filter((i) => i.availability !== 'OK'); // kiểm tồn (chưa trừ kho, kho trừ khi xác nhận)
      if (short.length) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Một số sản phẩm không đủ hàng', short.map((i) => ({
          variantId: i.variantId, productName: i.productName, quantity: i.quantity, stockQuantity: i.stockQuantity,
        })));
      }

      const addr = await addressRepository.findOwned(input.addressId, customerId, tx); // chống IDOR
      if (!addr) throw AppError.notFound('Địa chỉ giao hàng không tồn tại', 'ADDRESS_NOT_FOUND');
      const method = await orderPaymentRepository.findMethod(input.methodCode, tx);
      if (!method) throw AppError.badRequest('Phương thức thanh toán không hợp lệ', 'PAYMENT_METHOD_INVALID');

      const { priced, unavailable } = await priceLines(usable.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), tx);
      if (unavailable.length) throw AppError.conflict('Một số sản phẩm vừa ngừng kinh doanh, vui lòng kiểm tra lại giỏ', 'CART_CHANGED');

      const invoiceId = await orderRepository.insertInvoice(
        {
          channel: 'ONLINE', customerId, addressId: addr.addressId,
          receiverName: addr.receiverName, receiverPhone: addr.receiverPhone, shippingAddress: joinAddress(addr), // chụp lại địa chỉ
          note: input.note ?? null,
        },
        tx,
      );
      const { payable } = await writeLinesAndDiscount(tx, invoiceId, priced, input.voucherCode, {
        strictVoucher: true,
        customerId,
      });
      if (payable > 0) await orderPaymentRepository.createPending(invoiceId, method.methodId, payable, tx);
      await cartRepository.markCheckedOut(cartId, tx);
      return invoiceId;
    });
    return this.getOrder(auth, orderId);
  },

  async listMine(auth: AuthUser, q: MyOrdersQuery) {
    const { rows, total } = await orderRepository.list({ customerId: customerIdOf(auth), status: q.status, page: q.page, size: q.size });
    const lines = await Promise.all(rows.map((r) => orderRepository.listLines(r.invoiceId)));
    const items = rows.map((r, i) => ({
      ...r,
      items: lines[i].map((l) => ({
        variantId: l.variantId,
        productId: l.productId,
        productName: l.productName,
        imageUrl: l.imageUrl,
        sizeLabel: l.sizeLabel,
        colorName: l.colorName,
        quantity: l.quantity,
      })),
    }));
    return toPaged(items, total, q.page, q.size);
  },

  /** Mua lại: thêm sản phẩm của đơn cũ vào giỏ (chỉ còn bán và còn hàng; số lượng giảm xuống bằng tồn nếu thiếu). */
  async reorder(auth: AuthUser, invoiceId: number) {
    const customerId = customerIdOf(auth);
    const order = await orderRepository.findOrder(invoiceId);
    if (!order || order.customerId !== customerId) throw NOT_FOUND();

    const lines = await orderRepository.listLines(invoiceId);
    const variants = await orderRepository.getSaleVariants(lines.map((l) => l.variantId));
    const byId = new Map(variants.map((v) => [v.variantId, v]));

    const added: { variantId: number; productName: string; quantity: number; requested: number }[] = [];
    const skipped: { variantId: number; productName: string; reason: string }[] = [];
    for (const l of lines) {
      const v = byId.get(l.variantId);
      if (!v || !v.sellable) skipped.push({ variantId: l.variantId, productName: l.productName, reason: 'Sản phẩm không còn kinh doanh' });
      else if (v.stockQuantity <= 0) skipped.push({ variantId: l.variantId, productName: l.productName, reason: 'Sản phẩm đã hết hàng' });
      else added.push({ variantId: l.variantId, productName: l.productName, quantity: Math.min(l.quantity, v.stockQuantity), requested: l.quantity });
    }

    if (added.length) {
      const run = () =>
        withTransaction(async (tx) => {
          await setActor(tx, auth.userId);
          const cartId = (await cartRepository.findActiveCartId(customerId, tx)) ?? (await cartRepository.createCart(customerId, tx));
          for (const a of added) await cartRepository.upsertItem(cartId, a.variantId, a.quantity, tx);
          await cartRepository.touch(cartId, tx);
        });
      try {
        await run();
      } catch (err) {
        if (!isDuplicateKey(err, 'uq_cart_active')) throw err;
        await run(); // 2 request cùng tạo giỏ: thử lại 1 lần
      }
    }
    return { added, skipped, cart: await cartService.getCart(auth) };
  },

  /* ===================== CHUNG (khách / nhân viên) ===================== */

  /** Chi tiết đơn + timeline lịch sử trạng thái. Khách chỉ xem đơn của mình (đơn người khác trả 404). */
  async getOrder(auth: AuthUser, invoiceId: number) {
    const order = await orderRepository.findOrder(invoiceId);
    if (!order) throw NOT_FOUND();
    if (auth.role === ROLES.CUSTOMER && order.customerId !== auth.customerId) throw NOT_FOUND();
    if (auth.role !== ROLES.CUSTOMER && !isStaff(auth)) throw AppError.forbidden();

    const [items, history, payments, refunds] = await Promise.all([
      orderRepository.listLines(invoiceId),
      orderRepository.listHistory(invoiceId),
      orderPaymentRepository.listByInvoice(invoiceId),
      orderPaymentRepository.listRefundsByInvoice(invoiceId),
    ]);
    const isCustomer = auth.role === ROLES.CUSTOMER;
    return {
      ...order,
      employeeName: isCustomer ? null : order.employeeName,
      employeeId: isCustomer ? null : order.employeeId,
      items,
      history,
      payments,
      refunds: isCustomer ? [] : refunds, // lý do/người xử lý hoàn tiền chỉ dành cho nhân viên
      canCancel: isCustomer ? order.orderStatus === 'PENDING' : CANCELLABLE.includes(order.orderStatus),
      canEdit: !isCustomer && order.orderStatus === 'PENDING',
    };
  },

  /** Khách: chỉ hủy khi PENDING. Nhân viên/Admin: bắt buộc lý do; hoàn kho nếu đã trừ; hoàn lượt voucher. */
  async cancel(auth: AuthUser, invoiceId: number, reason?: string) {
    const customer = auth.role === ROLES.CUSTOMER;
    if (!customer && !reason?.trim()) throw AppError.badRequest('Bắt buộc nhập lý do hủy đơn', 'REASON_REQUIRED');

    const { paidAmount, shouldRestoreCart, customerId: cancelledCustomerId } = await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      const row = await orderRepository.lock(invoiceId, tx);
      if (!row || (customer && row.customerId !== auth.customerId)) throw NOT_FOUND();

      if (customer && row.orderStatus !== 'PENDING') {
        throw AppError.conflict('Đơn đã được cửa hàng xử lý, vui lòng liên hệ cửa hàng để hủy đơn', 'ORDER_NOT_CANCELLABLE');
      }
      if (!CANCELLABLE.includes(row.orderStatus)) throw stateError(row.orderStatus, 'hủy');

      // sp: UPDATE + lịch sử + hoàn kho (nếu stock_deducted = 1) + audit ORDER_CANCEL do trigger
      await orderRepository.changeStatus(
        { invoiceId, newStatus: 'CANCELLED', userId: auth.userId, note: reason?.trim() || 'Khách tự hủy đơn' },
        tx,
      );

      // ============================================================
      // TÍCH HỢP M13: NẾU ADMIN/NHÂN VIÊN HỦY ĐƠN -> TỰ ĐỘNG GỬI THÔNG BÁO CHO KHÁCH
      // ============================================================
      if (!customer && row.customerId && auth.employeeId) {
        const cancelReason = reason?.trim() || 'Không có lý do cụ thể';
        await notificationRepository.createForCustomer(
          {
            title: `Đơn hàng #${invoiceId} đã bị hủy`,
            content: `Đơn hàng #${invoiceId} của bạn đã bị hủy bởi cửa hàng.\nLý do: ${cancelReason}`,
            notificationType: 'ORDER',
            linkUrl: `/orders/${invoiceId}`,
            customerId: row.customerId,
            createdByEmployeeId: auth.employeeId,
          },
          tx,
        );
      }

      await setActor(tx, auth.userId);
      if (row.voucherCode) await orderPromotionRepository.releaseVoucher(row.voucherCode, tx); // hoàn lượt voucher
      await orderPaymentRepository.failPending(invoiceId, 'Đơn hàng đã bị hủy', tx);
      const paid = await orderRepository.paidAmount(invoiceId, tx);

      // Khôi phục giỏ hàng nếu: khách tự hủy, đơn ONLINE, chưa có thanh toán thành công
      const shouldRestore = customer && row.channel === 'ONLINE' && paid === 0 && !!row.customerId;
      return { paidAmount: paid, shouldRestoreCart: shouldRestore, customerId: row.customerId };
    });

    // Khôi phục giỏ CHECKED_OUT → ACTIVE (ngoài transaction chính để không làm nặng lock)
    if (shouldRestoreCart && cancelledCustomerId) {
      const checkedOutCartId = await cartRepository.findLastCheckedOutId(cancelledCustomerId);
      if (checkedOutCartId) {
        await cartRepository.restoreCheckedOut(checkedOutCartId);
      }
    }

    // Đã thu tiền: việc tạo yêu cầu hoàn tiền thuộc M9, ở đây chỉ báo để giao diện nhắc nhân viên.
    return { ...(await this.getOrder(auth, invoiceId)), refundRequired: paidAmount > 0, paidAmount };
  },

  /* ===================== NHÂN VIÊN / ADMIN ===================== */

  async list(q: OrderListQuery) {
    return searchCache.getOrLoad('orders', { fn: 'order.list', ...q }, SEARCH_TTL.orders, async () => {
      const { rows, total } = await orderRepository.list(q);
      return toPaged(rows, total, q.page, q.size);
    });
  },

  confirm(auth: AuthUser, id: number, note?: string) {
    return this.transition(auth, id, 'PENDING', 'CONFIRMED', 'xác nhận', note);
  },

  /**
   * Giả lập giao hàng thành công (không còn module giao hàng riêng): CONFIRMED -> SHIPPING -> DELIVERED trong 1 transaction
   * (CSDL vẫn bắt buộc đi qua SHIPPING). Thu tiền theo ĐÚNG phương thức khách chọn lúc đặt: giao dịch đang chờ được chốt
   * SUCCESS; nếu vẫn thiếu so với số phải trả thì bù 1 giao dịch tiền mặt. Đơn SHIPPING cũ (còn sót) cũng hoàn tất được.
   */
  async deliver(auth: AuthUser, id: number, note?: string) {
    await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      const row = await orderRepository.lock(id, tx);
      if (!row) throw NOT_FOUND();
      if (row.orderStatus !== 'CONFIRMED' && row.orderStatus !== 'SHIPPING') {
        throw stateError(row.orderStatus, 'giao hàng');
      }

      if (row.orderStatus === 'CONFIRMED') {
        // Ghi chú này được giao diện admin dùng để ẩn bước trung gian khỏi tab Lịch sử (xem AUTO_SHIP_NOTE)
        await orderRepository.changeStatus({ invoiceId: id, newStatus: 'SHIPPING', userId: auth.userId, note: 'Bắt đầu giao hàng' }, tx);
        await setActor(tx, auth.userId); // sp đổi trạng thái có thể làm mất actor của phiên
      }

      await orderRepository.settlePending(id, tx);
      const paid = await orderRepository.paidAmount(id, tx);
      if (paid < row.amountPayable) {
        const cash = await orderPaymentRepository.findMethod('CASH', tx);
        if (!cash) throw AppError.badRequest('Chưa cấu hình phương thức thanh toán tiền mặt', 'PAYMENT_METHOD_INVALID');
        await orderPaymentRepository.createSuccess(id, cash.methodId, row.amountPayable - paid, tx, null);
      }

      await orderRepository.changeStatus({ invoiceId: id, newStatus: 'DELIVERED', userId: auth.userId, note: note ?? 'Giao hàng thành công' }, tx);
      if (row.customerId) await orderRepository.addTotalPurchased(row.customerId, row.amountPayable, tx); // cộng total_purchased

      await notifyOrderStatus(
        auth, row.customerId, id,
        `Đơn hàng #${id} đã giao thành công`,
        `Đơn hàng #${id} của bạn đã được giao thành công. Cảm ơn bạn đã mua sắm, đừng quên đánh giá sản phẩm nhé!`,
        tx,
      );
    });
    return this.getOrder(auth, id);
  },

  /** Mỗi lần đổi trạng thái đi qua sp_change_order_status; gửi lặp lần 2 → lỗi 51070, không trừ kho trùng. */
  async transition(auth: AuthUser, id: number, from: OrderStatus, to: OrderStatus, action: string, note?: string) {
    await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      const row = await orderRepository.lock(id, tx);
      if (!row) throw NOT_FOUND();
      if (row.orderStatus !== from) throw stateError(row.orderStatus, action);

      await orderRepository.changeStatus({ invoiceId: id, newStatus: to, userId: auth.userId, note: note ?? null }, tx);

      if (to === 'CONFIRMED') {
        await notifyOrderStatus(
          auth, row.customerId, id,
          `Đơn hàng #${id} đã được xác nhận`,
          `Cửa hàng đã xác nhận đơn hàng #${id} của bạn và đang chuẩn bị hàng để giao.`,
          tx,
        );
      }
    });
    return this.getOrder(auth, id);
  },

  /** Sửa chi tiết khi còn PENDING: tính lại giá/khuyến mãi/giảm giá hóa đơn và số tiền giao dịch đang chờ. */
  async editItems(auth: AuthUser, id: number, lines: LineInput[]) {
    await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      const row = await orderRepository.lock(id, tx);
      if (!row) throw NOT_FOUND();
      if (row.orderStatus !== 'PENDING') {
        throw AppError.conflict('Chỉ sửa được đơn đang chờ xác nhận (sau xác nhận CSDL chặn sửa chi tiết)', 'ORDER_NOT_EDITABLE');
      }

      const { priced, unavailable } = await priceLines(lines, tx);
      if (unavailable.length) {
        throw new AppError(400, 'VARIANT_UNAVAILABLE', 'Có sản phẩm không tồn tại hoặc đã ngừng kinh doanh', unavailable);
      }

      await orderRepository.clearInvoiceDiscountAmount(id, tx); // tránh vi phạm ck_inv_discount khi total tụt về 0
      await orderRepository.deleteDetails(id, tx);
      for (const l of priced) {
        await orderRepository.insertDetail(id, { variantId: l.variantId, quantity: l.quantity, salePrice: l.unitPrice, discountAmount: l.lineDiscount }, tx);
      }
      const total = await orderRepository.getTotal(id, tx);

      // Voucher đã giữ lượt: giữ nguyên nếu vẫn là mức giảm (VNĐ) cao nhất, ngược lại hoàn lượt và dùng mức theo tổng tiền.
      const tier = await orderPromotionRepository.bestInvoiceTier(total, tx);
      const keep = row.voucherCode ? await orderPromotionRepository.findVoucherAny(row.voucherCode, tx) : null;
      const tierAmount = tier?.computedAmount ?? 0;
      const keepAmount = keep ? calculateVoucherDiscountAmount(total, keep) : 0;
      let discountAmount = 0;
      let promotionId: number | null = null;
      let voucherCode: string | null = null;
      if (keep && keepAmount > 0 && keepAmount >= tierAmount) {
        discountAmount = keepAmount;
        promotionId = keep.promotionId;
        voucherCode = row.voucherCode;
      } else {
        if (row.voucherCode) await orderPromotionRepository.releaseVoucher(row.voucherCode, tx);
        if (tier && tierAmount > 0) {
          discountAmount = tierAmount;
          promotionId = tier.promotionId;
        }
      }
      await orderRepository.setInvoiceDiscount(id, { discountAmount, promotionId, voucherCode }, tx);

      const payable = total - discountAmount;
      const paid = await orderRepository.paidAmount(id, tx);
      if (paid > payable) {
        throw AppError.conflict('Đơn đã thanh toán nhiều hơn tổng mới, cần hoàn tiền trước khi sửa', 'PAID_EXCEEDS_TOTAL');
      }
      await orderPaymentRepository.updatePendingAmount(id, payable - paid, tx);
    });
    return this.getOrder(auth, id);
  },

  /** Xóa mềm (Admin): chỉ PENDING hoặc CANCELLED; đơn đã trừ kho phải hủy trước. */
  async remove(auth: AuthUser, id: number) {
    await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      const row = await orderRepository.lock(id, tx);
      if (!row) throw NOT_FOUND();
      if (row.orderStatus !== 'PENDING' && row.orderStatus !== 'CANCELLED') {
        throw AppError.conflict('Chỉ xóa được đơn đang chờ xác nhận hoặc đã hủy; đơn đã xử lý phải hủy trước', 'ORDER_NOT_DELETABLE');
      }
      if (row.stockDeducted) throw AppError.conflict('Đơn đã xuất kho: hãy hủy đơn (hoàn kho) trước khi xóa', 'ORDER_NOT_DELETABLE');
      if (row.orderStatus === 'PENDING') {
        if (row.voucherCode) await orderPromotionRepository.releaseVoucher(row.voucherCode, tx); // đơn CANCELLED đã hoàn lượt khi hủy
        await orderPaymentRepository.discardPending(id, tx);
      }
      await orderRepository.softDelete(id, tx);
    });
  },

  /** In hóa đơn / phiếu giao: trả HTML sẵn sàng in (Lưu dưới dạng PDF ở hộp thoại in). */
  async renderPrint(auth: AuthUser, id: number, type: 'invoice' | 'delivery') {
    const o = await this.getOrder(auth, id);
    return renderOrderHtml(o, type);
  },

  /* ===================== POS ===================== */

  /** Xem trước giỏ POS: giá, khuyến mãi sản phẩm, giảm giá hóa đơn/voucher, cảnh báo tồn kho; không ghi gì vào CSDL. */
  async previewPos(input: PosPreviewInput) {
    const { priced, unavailable } = await priceLines(input.items);
    const total = priced.reduce((sum, l) => sum + l.lineTotal, 0);
    const disc = await computeInvoiceDiscount(total, input.voucherCode, input.customerId ?? null);
    const voucherMsg =
      disc.voucherStatus === 'OK' && disc.voucherDetail
        ? formatVoucherAppliedMessage(
            {
              discountType: disc.voucherDetail.discountType,
              percent: disc.voucherDetail.discountPercent,
              discountAmount: disc.voucherDetail.discountAmount,
              maxDiscountAmount: disc.voucherDetail.maxDiscountAmount,
            },
            disc.amount,
          )
        : VOUCHER_MESSAGE[disc.voucherStatus];
    const issues = [
      ...unavailable.map((u) => ({ variantId: u.variantId, productName: null as string | null, availability: 'UNAVAILABLE', message: 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh' })),
      ...priced
        .filter((l) => l.stockQuantity < l.quantity)
        .map((l) => ({
          variantId: l.variantId, productName: l.productName,
          availability: l.stockQuantity === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
          message: l.stockQuantity === 0 ? 'Sản phẩm đã hết hàng' : `Kho chỉ còn ${l.stockQuantity} sản phẩm`,
        })),
    ];
    return {
      items: priced.map((l) => ({
        variantId: l.variantId, productId: l.productId, productName: l.productName, imageUrl: l.imageUrl, sku: l.sku,
        sizeLabel: l.sizeLabel, colorName: l.colorName, quantity: l.quantity, unitPrice: l.unitPrice,
        discountPercent: l.discountPercent, lineDiscount: l.lineDiscount, lineTotal: l.lineTotal, stockQuantity: l.stockQuantity,
      })),
      totalAmount: total,
      invoiceDiscountPercent: disc.percent,
      invoiceDiscountSource: disc.source,
      discountAmount: disc.amount,
      amountPayable: total - disc.amount,
      voucher: input.voucherCode ? { code: input.voucherCode, status: disc.voucherStatus, message: voucherMsg } : null,
      issues,
      canCheckout:
        priced.length > 0 &&
        issues.length === 0 &&
        !(
          input.voucherCode &&
          (disc.voucherStatus === 'NOT_FOUND' || disc.voucherStatus === 'EXHAUSTED' || disc.voucherStatus === 'ALREADY_USED')
        ),
    };
  },

  /** Bán tại quầy: tạo đơn POS, thu tiền, rồi PENDING → DELIVERED (trừ kho) trong 1 transaction. */
  async createPos(auth: AuthUser, input: PosOrderInput) {
    if (!auth.employeeId) throw AppError.forbidden();
    const employeeId = auth.employeeId;
    let change: number | null = null;

    const invoiceId = await withTransaction(async (tx) => {
      await setActor(tx, auth.userId);
      if (input.customerId && !(await orderRepository.customerExists(input.customerId, tx))) {
        throw AppError.notFound('Không tìm thấy khách hàng', 'CUSTOMER_NOT_FOUND');
      }
      const method = await orderPaymentRepository.findMethod(input.methodCode, tx);
      if (!method) throw AppError.badRequest('Phương thức thanh toán không hợp lệ', 'PAYMENT_METHOD_INVALID');

      const { priced, unavailable } = await priceLines(input.items, tx);
      if (unavailable.length) throw new AppError(400, 'VARIANT_UNAVAILABLE', 'Có sản phẩm không tồn tại hoặc đã ngừng kinh doanh', unavailable);
      const short = priced.filter((l) => l.stockQuantity < l.quantity);
      if (short.length) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Một số sản phẩm không đủ hàng', short.map((l) => ({
          variantId: l.variantId, productName: l.productName, quantity: l.quantity, stockQuantity: l.stockQuantity,
        })));
      }

      const invoiceId = await orderRepository.insertInvoice(
        { channel: 'POS', employeeId, customerId: input.customerId ?? null, note: input.note ?? null },
        tx,
      );
      const { payable } = await writeLinesAndDiscount(tx, invoiceId, priced, input.voucherCode, {
        strictVoucher: true,
        customerId: input.customerId ?? null,
      });

      // Tiền thừa chỉ có nghĩa với tiền mặt; phương thức khác thu đúng số phải trả
      if (method.methodCode === 'CASH' && input.amountReceived !== undefined) {
        if (input.amountReceived < payable) throw AppError.badRequest('Tiền khách đưa chưa đủ', 'AMOUNT_RECEIVED_TOO_LOW');
        change = input.amountReceived - payable;
      }
      if (payable > 0) {
        try {
          const txnCode = method.methodCode === 'CASH' ? null : (input.transactionCode ?? null);
          await orderPaymentRepository.createSuccess(invoiceId, method.methodId, payable, tx, txnCode);
        } catch (err) {
          if (isDuplicateKey(err, 'uq_payments_txn')) {
            throw AppError.conflict('Mã giao dịch này đã được dùng cho một thanh toán khác', 'TRANSACTION_CODE_DUPLICATE');
          }
          throw err;
        }
      }

      // Chuyển thẳng PENDING → DELIVERED (chỉ kênh POS được phép); trigger trừ kho, thiếu hàng thì ROLLBACK cả đơn
      await orderRepository.changeStatus({ invoiceId, newStatus: 'DELIVERED', userId: auth.userId, note: 'Bán tại quầy' }, tx);
      if (input.customerId) await orderRepository.addTotalPurchased(input.customerId, payable, tx);
      return invoiceId;
    });
    return { ...(await this.getOrder(auth, invoiceId)), change };
  },
};

// Sau khi ghi thành công thì invalidate cache tìm kiếm liên quan
invalidateAfter(orderService, {
  create: ['orders'],
  cancel: ['orders', 'products', 'inventory', 'customers'],
  confirm: ['orders', 'products', 'inventory'],
  deliver: ['orders', 'products', 'inventory', 'customers'],
  transition: ['orders', 'products', 'inventory'],
  editItems: ['orders'],
  remove: ['orders'],
  createPos: ['orders', 'products', 'inventory', 'customers'],
});

import type { Executor } from '../config/database';
import { orderPromotionRepository, type VoucherRow } from '../repositories/orderPromotion.repository';
import { orderRepository, type SaleVariantRow } from '../repositories/order.repository';
import { computeRuleDiscountAmount, type DiscountRule } from '../types/orderPromotion.types';

export interface PricedLine extends SaleVariantRow {
  quantity: number;
  discountPercent: number;
  lineGross: number;
  lineDiscount: number;
  lineTotal: number;
}

export interface UnavailableLine {
  variantId: number;
  reason: 'NOT_FOUND' | 'UNAVAILABLE';
}

export type VoucherStatus = 'NONE' | 'OK' | 'NOT_FOUND' | 'EXHAUSTED' | 'ALREADY_USED' | 'NOT_APPLIED';

export interface InvoiceDiscount {
  percent: number;
  amount: number;
  source: 'VOUCHER' | 'TIER' | null;
  promotionId: number | null;
  /** Chỉ có giá trị khi voucher thực sự được áp dụng (và sẽ bị trừ 1 lượt). */
  voucherCode: string | null;
  voucherStatus: VoucherStatus;
  voucherDetail?: {
    discountType: 'PERCENT' | 'FIXED';
    discountPercent: number;
    discountAmount: number | null;
    maxDiscountAmount: number | null;
  } | null;
  /** Nếu khách đang áp voucher nhưng bậc hóa đơn giảm cao hơn -> gợi ý khách có thể bấm "Bỏ áp dụng voucher". */
  betterTierAmount?: number;
}

export interface ResolvedOrderPricing {
  /** Danh sách dòng hàng (giữ nguyên giá đã giảm theo sản phẩm). */
  items: PricedLine[];
  /** Tổng tiền hàng sau giảm giá sản phẩm (= invoices.total_amount). */
  totalAmount: number;
  /** Tổng giá gốc trước giảm sản phẩm. */
  grossTotal: number;
  hasProductPromo: boolean;
  appliedPromoType: 'PRODUCT' | 'TIER' | 'VOUCHER' | null;
  /** Ghi chú gợi ý cho khách (VD: voucher đang áp giảm ít hơn bậc hóa đơn -> gợi ý bỏ áp dụng voucher). */
  promoNote: string | null;
  discount: InvoiceDiscount;
  amountPayable: number;
}

export const VOUCHER_MESSAGE: Record<VoucherStatus, string> = {
  NONE: '',
  OK: 'Đã áp dụng voucher',
  NOT_FOUND: 'Mã voucher không tồn tại hoặc đã hết hạn',
  EXHAUSTED: 'Mã voucher đã hết lượt sử dụng',
  ALREADY_USED: 'Bạn đã sử dụng mã voucher này rồi (mỗi tài khoản chỉ được dùng 1 lần)',
  NOT_APPLIED: 'Chưa áp dụng voucher',
};

function fmtVnd(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')} đ`;
}

/**
 * Tính số tiền giảm (VNĐ) theo quy tắc % (có thể có trần tối đa) hoặc số tiền cố định.
 */
export function calculateDiscountAmount(totalAmount: number, rule: DiscountRule): number {
  return computeRuleDiscountAmount(totalAmount, rule);
}

/** Alias giữ tương thích cho các nơi gọi voucher. */
export function calculateVoucherDiscountAmount(
  totalAmount: number,
  voucher: Pick<VoucherRow, 'discountType' | 'percent' | 'discountAmount' | 'maxDiscountAmount'>,
): number {
  return computeRuleDiscountAmount(totalAmount, voucher);
}

/** Tạo thông báo dễ hiểu cho voucher vừa áp dụng (hiển thị % + tối đa hoặc số tiền cố định). */
export function formatVoucherAppliedMessage(
  voucher: Pick<VoucherRow, 'discountType' | 'percent' | 'discountAmount' | 'maxDiscountAmount'>,
  appliedAmount: number,
): string {
  if (voucher.discountType === 'FIXED') {
    return `Đã áp dụng voucher giảm ${fmtVnd(voucher.discountAmount ?? appliedAmount)}`;
  }
  if (voucher.maxDiscountAmount !== null && voucher.maxDiscountAmount !== undefined) {
    return `Đã áp dụng voucher giảm ${voucher.percent}% (tối đa ${fmtVnd(voucher.maxDiscountAmount)}) — Giảm ${fmtVnd(appliedAmount)}`;
  }
  return `Đã áp dụng voucher giảm ${voucher.percent}% — Giảm ${fmtVnd(appliedAmount)}`;
}

/**
 * Tính giá từng dòng: giá = products.current_price tại thời điểm đặt (không lấy giá từ client),
 * giảm theo khuyến mãi sản phẩm có mức giảm (VNĐ/sản phẩm) cao nhất đang hiệu lực (không cộng dồn).
 * Hỗ trợ cả giảm % (kèm giới hạn tối đa) và giảm tiền cố định.
 */
export async function priceLines(
  lines: { variantId: number; quantity: number }[],
  exec?: Executor,
): Promise<{ priced: PricedLine[]; unavailable: UnavailableLine[] }> {
  const rows = await orderRepository.getSaleVariants(lines.map((l) => l.variantId), exec);
  const byId = new Map(rows.map((r) => [r.variantId, r]));
  const sellable = rows.filter((r) => r.sellable);

  const uniqueProducts = new Map<number, number>();
  for (const r of sellable) uniqueProducts.set(r.productId, r.unitPrice);
  const bestDiscounts = await orderPromotionRepository.bestProductDiscounts(
    [...uniqueProducts.entries()].map(([productId, unitPrice]) => ({ productId, unitPrice })),
    exec,
  );

  const priced: PricedLine[] = [];
  const unavailable: UnavailableLine[] = [];
  for (const l of lines) {
    const v = byId.get(l.variantId);
    if (!v) unavailable.push({ variantId: l.variantId, reason: 'NOT_FOUND' });
    else if (!v.sellable) unavailable.push({ variantId: l.variantId, reason: 'UNAVAILABLE' });
    else {
      const best = bestDiscounts.get(v.productId);
      const unitDiscount = best?.unitDiscount ?? 0;
      const pct = best?.effectivePercent ?? 0;
      const gross = l.quantity * v.unitPrice;
      const discount = Math.min(gross, unitDiscount * l.quantity);
      priced.push({
        ...v,
        quantity: l.quantity,
        discountPercent: pct,
        lineGross: gross,
        lineDiscount: discount,
        lineTotal: gross - discount,
      });
    }
  }
  return { priced, unavailable };
}

/**
 * Giảm giá cấp hóa đơn (tính trên `totalAmount` — tổng tiền hàng sau giảm giá sản phẩm):
 * - Nếu khách NHẬP voucher hợp lệ: áp dụng Voucher và BỎ giảm giá theo bậc hóa đơn (khách có thể bấm "Bỏ áp dụng" để quay về bậc hóa đơn).
 * - Nếu khách KHÔNG nhập voucher: tự động áp dụng Bậc hóa đơn tốt nhất (nếu đủ điều kiện).
 * - Kiểm tra mỗi tài khoản (customerId) chỉ được dùng mỗi mã voucher 1 lần (bỏ qua đơn đã hủy).
 */
export async function computeInvoiceDiscount(
  totalAmount: number,
  voucherCode: string | undefined,
  customerId?: number | null,
  exec?: Executor,
): Promise<InvoiceDiscount> {
  const cleanCode = voucherCode?.trim().toUpperCase();
  const tier = await orderPromotionRepository.bestInvoiceTier(totalAmount, exec);
  const voucher = cleanCode ? await orderPromotionRepository.findVoucher(cleanCode, exec) : null;

  let voucherStatus: VoucherStatus = 'NONE';
  if (cleanCode) {
    if (!voucher) {
      voucherStatus = 'NOT_FOUND';
    } else if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) {
      voucherStatus = 'EXHAUSTED';
    } else if (customerId && (await orderPromotionRepository.hasCustomerUsedVoucher(customerId, voucher.voucherCode, exec))) {
      voucherStatus = 'ALREADY_USED';
    } else {
      voucherStatus = 'OK';
    }
  }

  const voucherAmount = voucherStatus === 'OK' && voucher ? calculateVoucherDiscountAmount(totalAmount, voucher) : 0;
  const tierAmount = tier?.computedAmount ?? 0;

  let source: InvoiceDiscount['source'] = null;
  let percent = 0;
  let amount = 0;
  let promotionId: number | null = null;
  let appliedVoucher: string | null = null;
  let voucherDetail: InvoiceDiscount['voucherDetail'] = null;
  let betterTierAmount = 0;

  if (voucherStatus === 'OK' && voucher && voucherAmount > 0) {
    // Khách nhập voucher hợp lệ -> ưu tiên áp voucher khách chọn, bỏ giảm giá theo bậc hóa đơn
    source = 'VOUCHER';
    amount = voucherAmount;
    percent = voucher.discountType === 'PERCENT' ? voucher.percent : 0;
    promotionId = voucher.promotionId;
    appliedVoucher = voucher.voucherCode;
    voucherDetail = {
      discountType: voucher.discountType,
      discountPercent: voucher.percent,
      discountAmount: voucher.discountAmount,
      maxDiscountAmount: voucher.maxDiscountAmount,
    };
    if (tierAmount > voucherAmount) {
      betterTierAmount = tierAmount;
    }
  } else if (!cleanCode && tierAmount > 0 && tier) {
    // Không nhập voucher -> tự động áp giảm giá theo bậc hóa đơn (nếu đủ điều kiện)
    source = 'TIER';
    amount = tierAmount;
    percent = tier.discountType === 'PERCENT' ? tier.percent : 0;
    promotionId = tier.promotionId;
  } else if (cleanCode && voucherStatus !== 'OK' && tierAmount > 0 && tier) {
    // Mã voucher nhập bị sai/hết lượt/đã dùng -> vẫn giữ giảm bậc hóa đơn để hiển thị, nhưng frontend sẽ báo lỗi mã voucher
    source = 'TIER';
    amount = tierAmount;
    percent = tier.discountType === 'PERCENT' ? tier.percent : 0;
    promotionId = tier.promotionId;
  }

  return {
    percent,
    amount,
    source,
    promotionId,
    voucherCode: appliedVoucher,
    voucherStatus,
    voucherDetail,
    betterTierAmount,
  };
}

/**
 * Tổng hợp giá đơn hàng theo quy tắc 2 tầng:
 * 1. Tầng sản phẩm: giữ nguyên giá đã giảm theo sản phẩm trên từng dòng (`lineTotal`).
 * 2. Tầng hóa đơn (tính trên `totalAmount = SUM(lineTotal)`):
 *    - Nếu không nhập voucher: tự động áp Bậc hóa đơn nếu `totalAmount` đủ điều kiện.
 *    - Nếu nhập voucher hợp lệ: áp Voucher và bỏ Bậc hóa đơn (gửi kèm `promoNote` nhắc nếu Bậc hóa đơn giảm cao hơn để khách bấm "Bỏ áp dụng voucher").
 */
export async function resolveOrderPricing(
  priced: PricedLine[],
  voucherCode: string | undefined,
  customerId?: number | null,
  exec?: Executor,
): Promise<ResolvedOrderPricing> {
  const grossTotal = priced.reduce((s, l) => s + l.lineGross, 0);
  const productDiscountTotal = priced.reduce((s, l) => s + l.lineDiscount, 0);
  const totalAmount = priced.reduce((s, l) => s + l.lineTotal, 0);
  const discount = await computeInvoiceDiscount(totalAmount, voucherCode, customerId, exec);

  let promoNote: string | null = null;
  if (discount.source === 'VOUCHER' && discount.betterTierAmount && discount.betterTierAmount > discount.amount) {
    promoNote = `Lưu ý: Giảm theo bậc hóa đơn đang cao hơn (-${fmtVnd(discount.betterTierAmount)}). Bạn có thể bấm "Bỏ áp dụng" để dùng lại giảm theo hóa đơn.`;
  }

  return {
    items: priced,
    totalAmount,
    grossTotal,
    hasProductPromo: productDiscountTotal > 0,
    appliedPromoType: discount.source ?? (productDiscountTotal > 0 ? 'PRODUCT' : null),
    promoNote,
    discount,
    amountPayable: Math.max(0, totalAmount - discount.amount),
  };
}

export type DiscountType = 'PERCENT' | 'FIXED';
export type VoucherDiscountType = DiscountType;

export interface DiscountRule {
  discountType: DiscountType;
  percent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
}

export interface ProductPromoRule extends DiscountRule {
  productId: number;
  promotionId: number;
}

export interface InvoiceTierRule extends DiscountRule {
  promotionId: number;
  minInvoiceAmount: number;
}

export interface VoucherRow extends DiscountRule {
  voucherCode: string;
  promotionId: number;
  usageLimit: number | null;
  usedCount: number;
}

/**
 * Tính số tiền giảm (VNĐ) theo quy tắc chung cho Sản phẩm, Bậc hóa đơn và Voucher:
 * - PERCENT: giảm theo %, nếu có `maxDiscountAmount` thì không vượt quá trần đó (VD: 50% tối đa 100.000đ).
 * - FIXED: giảm thẳng số tiền cố định `discountAmount`.
 * Luôn giới hạn trong [0, baseAmount].
 */
export function computeRuleDiscountAmount(baseAmount: number, rule: DiscountRule): number {
  if (baseAmount <= 0) return 0;
  let amount = 0;
  if (rule.discountType === 'FIXED') {
    amount = Math.round(rule.discountAmount ?? 0);
  } else {
    const raw = Math.round((baseAmount * rule.percent) / 100);
    amount =
      rule.maxDiscountAmount !== null && rule.maxDiscountAmount !== undefined
        ? Math.min(raw, Math.round(rule.maxDiscountAmount))
        : raw;
  }
  return Math.max(0, Math.min(amount, baseAmount));
}

import { query, sql, type Executor } from '../config/database';
import {
  computeRuleDiscountAmount,
  type DiscountType,
  type InvoiceTierRule,
  type ProductPromoRule,
  type VoucherRow,
} from '../types/orderPromotion.types';

/** Giữ re-export để các file cũ import kiểu từ repository vẫn chạy; có thể bỏ sau khi đổi import. */
export type { VoucherRow, ProductPromoRule, InvoiceTierRule } from '../types/orderPromotion.types';

/**
 * Chỉ các truy vấn khuyến mãi mà luồng đặt hàng (M8) cần. Quản lý khuyến mãi là phần M11.
 * "Hôm nay" tính theo GMT+7 vì start_date/end_date là DATE theo giờ địa phương.
 * 1 chương trình khuyến mãi (promotions) có thể chứa đồng thời SP, Bậc hóa đơn và Voucher.
 */
const TODAY = `CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATE)`;
const ACTIVE = `p.is_active = 1 AND p.is_deleted = 0 AND ${TODAY} BETWEEN p.start_date AND p.end_date`;

function parseDiscountType(val?: string): DiscountType {
  return val === 'FIXED' ? 'FIXED' : 'PERCENT';
}

function mapVoucherRow(row: {
  voucherCode: string;
  promotionId: number;
  discountType?: string;
  percent: number;
  discountAmount?: number | null;
  maxDiscountAmount?: number | null;
  usageLimit: number | null;
  usedCount: number;
}): VoucherRow {
  return {
    voucherCode: row.voucherCode,
    promotionId: Number(row.promotionId),
    discountType: parseDiscountType(row.discountType),
    percent: Number(row.percent ?? 0),
    discountAmount: row.discountAmount !== null && row.discountAmount !== undefined ? Number(row.discountAmount) : null,
    maxDiscountAmount:
      row.maxDiscountAmount !== null && row.maxDiscountAmount !== undefined ? Number(row.maxDiscountAmount) : null,
    usageLimit: row.usageLimit !== null && row.usageLimit !== undefined ? Number(row.usageLimit) : null,
    usedCount: Number(row.usedCount ?? 0),
  };
}

export interface BestProductDiscount {
  unitDiscount: number;
  effectivePercent: number;
  rule: ProductPromoRule;
}

export interface BestInvoiceTier extends InvoiceTierRule {
  computedAmount: number;
}

export const orderPromotionRepository = {
  /** Toàn bộ rule KM sản phẩm đang hiệu lực cho danh sách productIds. */
  async activeProductRules(productIds: number[], exec?: Executor): Promise<Map<number, ProductPromoRule[]>> {
    const map = new Map<number, ProductPromoRule[]>();
    if (!productIds.length) return map;
    const uniqueIds = [...new Set(productIds.map((n) => Math.trunc(Number(n))).filter((n) => n > 0))];
    if (!uniqueIds.length) return map;

    const r = await query<{
      productId: number;
      promotionId: number;
      discountType: string;
      percent: number;
      discountAmount: number | null;
      maxDiscountAmount: number | null;
    }>(
      `SELECT pp.product_id AS productId,
              pp.promotion_id AS promotionId,
              pp.discount_type AS discountType,
              pp.discount_percent AS [percent],
              pp.discount_amount AS discountAmount,
              pp.max_discount_amount AS maxDiscountAmount
       FROM promotion_products pp
       JOIN promotions p ON p.promotion_id = pp.promotion_id
       WHERE ${ACTIVE} AND pp.product_id IN (${uniqueIds.join(',')})`,
      {},
      exec,
    );

    for (const row of r.recordset) {
      const rule: ProductPromoRule = {
        productId: Number(row.productId),
        promotionId: Number(row.promotionId),
        discountType: parseDiscountType(row.discountType),
        percent: Number(row.percent ?? 0),
        discountAmount: row.discountAmount !== null && row.discountAmount !== undefined ? Number(row.discountAmount) : null,
        maxDiscountAmount:
          row.maxDiscountAmount !== null && row.maxDiscountAmount !== undefined ? Number(row.maxDiscountAmount) : null,
      };
      const arr = map.get(rule.productId) ?? [];
      arr.push(rule);
      map.set(rule.productId, arr);
    }
    return map;
  },

  /**
   * Mức giảm thực tế (VNĐ / 1 sản phẩm) tốt nhất đang hiệu lực cho từng sản phẩm
   * (hỗ trợ cả giảm % kèm tối đa và giảm tiền cố định; nhiều KM trùng thì chọn mức giảm VNĐ cao nhất, không cộng dồn).
   */
  async bestProductDiscounts(
    products: { productId: number; unitPrice: number }[],
    exec?: Executor,
  ): Promise<Map<number, BestProductDiscount>> {
    const result = new Map<number, BestProductDiscount>();
    if (!products.length) return result;

    const rulesByProduct = await this.activeProductRules(
      products.map((p) => p.productId),
      exec,
    );

    for (const p of products) {
      const rules = rulesByProduct.get(p.productId);
      if (!rules?.length) continue;

      let best: BestProductDiscount | null = null;
      for (const rule of rules) {
        const unitDiscount = computeRuleDiscountAmount(p.unitPrice, rule);
        if (unitDiscount <= 0) continue;
        if (!best || unitDiscount > best.unitDiscount) {
          let effectivePercent = 0;
          if (p.unitPrice > 0) {
            if (rule.discountType === 'PERCENT') {
              const uncapped = Math.round((p.unitPrice * rule.percent) / 100);
              effectivePercent =
                unitDiscount === uncapped ? rule.percent : Math.round((unitDiscount * 100) / p.unitPrice);
            } else {
              effectivePercent = Math.round((unitDiscount * 100) / p.unitPrice);
            }
          }
          best = { unitDiscount, effectivePercent, rule };
        }
      }

      if (best) result.set(p.productId, best);
    }

    return result;
  },

  /** Mức giảm theo tổng tiền hóa đơn: chọn bậc đạt điều kiện có SỐ TIỀN GIẢM (VNĐ) cao nhất. */
  async bestInvoiceTier(totalAmount: number, exec?: Executor): Promise<BestInvoiceTier | null> {
    if (totalAmount <= 0) return null;
    const r = await query<{
      promotionId: number;
      minInvoiceAmount: number;
      discountType: string;
      percent: number;
      discountAmount: number | null;
      maxDiscountAmount: number | null;
    }>(
      `SELECT pit.promotion_id AS promotionId,
              pit.min_invoice_amount AS minInvoiceAmount,
              pit.discount_type AS discountType,
              pit.discount_percent AS [percent],
              pit.discount_amount AS discountAmount,
              pit.max_discount_amount AS maxDiscountAmount
       FROM promotion_invoice_tiers pit
       JOIN promotions p ON p.promotion_id = pit.promotion_id
       WHERE ${ACTIVE} AND pit.min_invoice_amount <= @total`,
      { total: [sql.Decimal(18, 2), totalAmount] },
      exec,
    );

    let best: BestInvoiceTier | null = null;
    for (const row of r.recordset) {
      const rule: InvoiceTierRule = {
        promotionId: Number(row.promotionId),
        minInvoiceAmount: Number(row.minInvoiceAmount),
        discountType: parseDiscountType(row.discountType),
        percent: Number(row.percent ?? 0),
        discountAmount: row.discountAmount !== null && row.discountAmount !== undefined ? Number(row.discountAmount) : null,
        maxDiscountAmount:
          row.maxDiscountAmount !== null && row.maxDiscountAmount !== undefined ? Number(row.maxDiscountAmount) : null,
      };
      const computedAmount = computeRuleDiscountAmount(totalAmount, rule);
      if (computedAmount <= 0) continue;
      if (
        !best ||
        computedAmount > best.computedAmount ||
        (computedAmount === best.computedAmount && rule.minInvoiceAmount > best.minInvoiceAmount)
      ) {
        best = { ...rule, computedAmount };
      }
    }
    return best;
  },

  /** Voucher còn hiệu lực (KM đang chạy, chưa xóa). Chưa kiểm tra hết lượt / đã dùng bởi khách. */
  async findVoucher(code: string, exec?: Executor): Promise<VoucherRow | null> {
    const r = await query<VoucherRow>(
      `SELECT pv.voucher_code AS voucherCode,
              pv.promotion_id AS promotionId,
              pv.discount_type AS discountType,
              pv.discount_percent AS [percent],
              pv.discount_amount AS discountAmount,
              pv.max_discount_amount AS maxDiscountAmount,
              pv.usage_limit AS usageLimit,
              pv.used_count AS usedCount
       FROM promotion_vouchers pv JOIN promotions p ON p.promotion_id = pv.promotion_id
       WHERE pv.voucher_code = @code AND pv.is_deleted = 0 AND ${ACTIVE}`,
      { code: [sql.VarChar(30), code] },
      exec,
    );
    const row = r.recordset[0];
    return row ? mapVoucherRow(row) : null;
  },

  /** Kiểm tra tài khoản khách hàng đã từng sử dụng mã voucher này ở đơn hàng chưa bị hủy hay chưa (1 lần / tài khoản). */
  async hasCustomerUsedVoucher(customerId: number, code: string, exec?: Executor): Promise<boolean> {
    const r = await query<{ used: number }>(
      `SELECT TOP 1 1 AS used
       FROM invoices
       WHERE customer_id = @customerId
         AND voucher_code = @code
         AND order_status <> 'CANCELLED'
         AND is_deleted = 0`,
      {
        customerId: [sql.Int, customerId],
        code: [sql.VarChar(30), code],
      },
      exec,
    );
    return r.recordset.length > 0;
  },

  /** Voucher của đơn đã tạo (giữ nguyên khi sửa đơn, kể cả KM đã hết hạn). */
  async findVoucherAny(code: string, exec?: Executor): Promise<VoucherRow | null> {
    const r = await query<VoucherRow>(
      `SELECT voucher_code AS voucherCode,
              promotion_id AS promotionId,
              discount_type AS discountType,
              discount_percent AS [percent],
              discount_amount AS discountAmount,
              max_discount_amount AS maxDiscountAmount,
              usage_limit AS usageLimit,
              used_count AS usedCount
       FROM promotion_vouchers
       WHERE voucher_code = @code`,
      { code: [sql.VarChar(30), code] },
      exec,
    );
    const row = r.recordset[0];
    return row ? mapVoucherRow(row) : null;
  },

  /** Giữ tương thích nếu nơi khác gọi tên cũ. */
  async findVoucherPercentAny(code: string, exec?: Executor) {
    return this.findVoucherAny(code, exec);
  },

  /** Giữ chỗ 1 lượt dùng, nguyên tử. Trả false nếu vừa hết lượt (request đồng thời). */
  async consumeVoucher(code: string, exec?: Executor): Promise<boolean> {
    const r = await query(
      `UPDATE promotion_vouchers SET used_count = used_count + 1
       WHERE voucher_code = @code AND is_deleted = 0 AND (usage_limit IS NULL OR used_count < usage_limit)`,
      { code: [sql.VarChar(30), code] },
      exec,
    );
    return (r.rowsAffected[0] ?? 0) > 0;
  },

  async releaseVoucher(code: string, exec?: Executor): Promise<void> {
    await query(
      `UPDATE promotion_vouchers SET used_count = used_count - 1 WHERE voucher_code = @code AND used_count > 0`,
      { code: [sql.VarChar(30), code] },
      exec,
    );
  },
};

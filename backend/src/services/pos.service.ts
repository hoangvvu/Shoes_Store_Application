import { orderPromotionRepository } from '../repositories/orderPromotion.repository';
import { posRepository } from '../repositories/pos.repository';
import { toPaged } from '../utils/pagination';
import type { PosProductQuery } from '../validators/order.validator';

/** Tra cứu cho màn Bán tại quầy. Giá luôn do backend tính lại khi tạo đơn; số ở đây chỉ để hiển thị. */
export const posService = {
  /** Sản phẩm còn bán kèm các biến thể (size × màu), tồn kho, giá gốc và giá sau khuyến mãi sản phẩm. */
  async searchProducts(q: PosProductQuery) {
    const { rows, total } = await posRepository.searchProducts({
      q: q.q || undefined,
      inStock: q.inStock === 'true',
      page: q.page,
      size: q.size,
    });
    const ids = rows.map((r) => r.productId);
    const [variants, discounts] = await Promise.all([
      posRepository.listVariants(ids),
      orderPromotionRepository.bestProductDiscounts(
        rows.map((p) => ({ productId: p.productId, unitPrice: p.unitPrice })),
      ),
    ]);

    const items = rows.map((p) => {
      const best = discounts.get(p.productId);
      const unitDiscount = best?.unitDiscount ?? 0;
      const discountPercent = best?.effectivePercent ?? 0;
      return {
        ...p,
        discountPercent,
        salePrice: Math.max(0, p.unitPrice - unitDiscount),
        variants: variants
          .filter((v) => v.productId === p.productId)
          .map(({ productId: _pid, ...v }) => v),
      };
    });
    return toPaged(items, total, q.page, q.size);
  },

  paymentMethods() {
    return posRepository.listPaymentMethods();
  },
};

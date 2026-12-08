import crypto from 'crypto';
import { withTransaction, type Executor } from '../config/database';
import { AppError } from '../errors/AppError';
import { orderPromotionRepository } from '../repositories/orderPromotion.repository';
import {
  promotionRepository,
  type PromoType,
  type PromotionProductItem,
  type PromotionRow,
  type PromotionTierItem,
  type PromotionVoucherItem,
} from '../repositories/promotion.repository';
import type { AuthUser } from '../types/express';
import { invalidateAfter } from './cache.service';
import { notificationService } from './notification.service';
import type { DiscountType, VoucherDiscountType } from '../types/orderPromotion.types';
import { calculateVoucherDiscountAmount, formatVoucherAppliedMessage } from './pricing.service';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRandomCode(length = 10, prefix = ''): string {
  const bytes = crypto.randomBytes(length);
  const randomStr = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
  const cleanPrefix = prefix.trim().toUpperCase();
  return (cleanPrefix ? `${cleanPrefix}-${randomStr}` : randomStr).slice(0, 30);
}

export const promotionService = {
  async listPromotions(params: {
    page?: number;
    size?: number;
    promoType?: string;
    isActive?: boolean;
    status?: 'UPCOMING' | 'RUNNING' | 'EXPIRED' | 'ALL';
    search?: string;
    fromDate?: string;
    toDate?: string;
    minDiscount?: number;
    maxDiscount?: number;
    sortBy?: 'newest' | 'oldest' | 'start_asc' | 'end_asc' | 'name_asc';
  }): Promise<{ items: PromotionRow[]; total: number; page: number; size: number }> {
    const page = params.page ?? 1;
    const size = params.size ?? 20;
    const res = await promotionRepository.findAll(params);
    return { ...res, page, size };
  },

  /** Main–Subform: luôn trả về chương trình kèm đầy đủ cả 3 subform (Sản phẩm, Bậc hóa đơn, Voucher). */
  async getPromotionDetail(id: number): Promise<{
    promotion: PromotionRow;
    products: PromotionProductItem[];
    tiers: PromotionTierItem[];
    vouchers: { items: PromotionVoucherItem[]; total: number };
  }> {
    const promotion = await promotionRepository.findById(id);
    if (!promotion) throw AppError.notFound('Chương trình khuyến mãi không tồn tại hoặc đã bị xóa');

    const [products, tiers, vouchers] = await Promise.all([
      promotionRepository.getProducts(id),
      promotionRepository.getTiers(id),
      promotionRepository.getVouchers(id, { size: 100 }),
    ]);

    return { promotion, products, tiers, vouchers };
  },

  async createPromotion(data: {
    promotionName: string;
    promoType?: PromoType;
    startDate: string;
    endDate: string;
    isActive?: boolean;
  }): Promise<PromotionRow> {
    const id = await promotionRepository.create({
      ...data,
      promoType: data.promoType ?? 'ALL',
    });
    const created = await promotionRepository.findById(id);
    if (!created) throw new AppError(500, 'CREATE_PROMOTION_FAILED', 'Không thể tạo chương trình khuyến mãi');
    return created;
  },

  async updatePromotion(
    id: number,
    data: {
      promotionName?: string;
      startDate?: string;
      endDate?: string;
      isActive?: boolean;
    },
  ): Promise<PromotionRow> {
    const existing = await promotionRepository.findById(id);
    if (!existing) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    const ok = await promotionRepository.update(id, data);
    if (!ok && Object.keys(data).length > 0) {
      throw AppError.badRequest('Cập nhật chương trình khuyến mãi thất bại');
    }

    const updated = await promotionRepository.findById(id);
    return updated!;
  },

  async toggleStatus(id: number, isActive: boolean): Promise<PromotionRow> {
    return this.updatePromotion(id, { isActive });
  },

  async deletePromotion(id: number): Promise<void> {
    const existing = await promotionRepository.findById(id);
    if (!existing) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    const ok = await promotionRepository.softDelete(id);
    if (!ok) throw new AppError(500, 'DELETE_PROMOTION_FAILED', 'Xóa chương trình khuyến mãi thất bại');
  },

  async syncProducts(
    promoId: number,
    products: {
      productId: number;
      discountType?: DiscountType;
      discountPercent?: number;
      discountAmount?: number | null;
      maxDiscountAmount?: number | null;
    }[],
  ): Promise<PromotionProductItem[]> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    await withTransaction(async (exec: Executor) => {
      await promotionRepository.syncProducts(promoId, products, exec);
    });

    return promotionRepository.getProducts(promoId);
  },

  async syncTiers(
    promoId: number,
    tiers: {
      minInvoiceAmount: number;
      discountType?: DiscountType;
      discountPercent?: number;
      discountAmount?: number | null;
      maxDiscountAmount?: number | null;
    }[],
  ): Promise<PromotionTierItem[]> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    await withTransaction(async (exec: Executor) => {
      await promotionRepository.syncTiers(promoId, tiers, exec);
    });

    return promotionRepository.getTiers(promoId);
  },

  async listVouchers(
    promoId: number,
    params?: { search?: string; page?: number; size?: number },
  ): Promise<{ items: PromotionVoucherItem[]; total: number }> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');
    return promotionRepository.getVouchers(promoId, params);
  },

  /** Hệ thống luôn tự sinh mã voucher ngẫu nhiên hoàn toàn (crypto, không nhận mã/tiền tố tay) để chống dò mã. */
  async createVoucher(
    promoId: number,
    data: {
      codeLength?: number;
      discountType?: VoucherDiscountType;
      discountPercent?: number;
      discountAmount?: number | null;
      maxDiscountAmount?: number | null;
      usageLimit?: number | null;
    },
  ): Promise<{ voucherCode: string }> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    const length = data.codeLength ?? 10;

    for (let retries = 0; retries < 10; retries++) {
      const code = generateRandomCode(length, '');
      const exists = await promotionRepository.checkVoucherExists(code);
      if (!exists) {
        await promotionRepository.createVoucher(promoId, {
          ...data,
          voucherCode: code,
        });
        return { voucherCode: code };
      }
    }

    throw new AppError(
      500,
      'GENERATE_VOUCHER_COLLISION',
      'Không thể sinh mã voucher ngẫu nhiên duy nhất, vui lòng thử lại',
    );
  },

  async generateBatchVouchers(
    promoId: number,
    options: {
      count: number;
      discountType?: VoucherDiscountType;
      discountPercent?: number;
      discountAmount?: number | null;
      maxDiscountAmount?: number | null;
      usageLimit?: number | null;
      prefix?: string;
      codeLength?: number;
    },
  ): Promise<{ generatedCount: number; codes: string[] }> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    const length = options.codeLength ?? 10;
    const prefix = options.prefix ?? '';
    const generatedCodes: string[] = [];

    await withTransaction(async (exec: Executor) => {
      for (let i = 0; i < options.count; i++) {
        let code = '';
        let retries = 0;
        let created = false;

        while (retries < 5 && !created) {
          code = generateRandomCode(length, prefix);
          const exists = await promotionRepository.checkVoucherExists(code, exec);
          if (!exists) {
            try {
              await promotionRepository.createVoucher(
                promoId,
                {
                  voucherCode: code,
                  discountType: options.discountType ?? 'PERCENT',
                  discountPercent: options.discountPercent ?? 0,
                  discountAmount: options.discountAmount ?? null,
                  maxDiscountAmount: options.maxDiscountAmount ?? null,
                  usageLimit: options.usageLimit ?? null,
                },
                exec,
              );
              generatedCodes.push(code);
              created = true;
            } catch {
              retries++;
            }
          } else {
            retries++;
          }
        }

        if (!created) {
          throw new AppError(
            500,
            'GENERATE_VOUCHER_COLLISION',
            'Đụng độ mã voucher quá nhiều lần, vui lòng thử lại với độ dài mã lớn hơn',
          );
        }
      }
    });

    return { generatedCount: generatedCodes.length, codes: generatedCodes };
  },

  async toggleVoucherStatus(code: string, isDeleted: boolean): Promise<void> {
    const ok = await promotionRepository.updateVoucherStatus(code.toUpperCase(), isDeleted);
    if (!ok) throw AppError.notFound('Không tìm thấy mã voucher');
  },

  /**
   * "Lưu & Gửi thông báo" cho 1 chương trình khuyến mãi (PRODUCT / INVOICE / VOUCHER).
   * Đối tượng: ALL hoặc SELECTED. Kênh hiện chỉ hỗ trợ thông báo trong app (IN_APP).
   * Chương trình PRODUCT có thể đính kèm 1 sản phẩm: khách bấm thông báo sẽ mở trang chi tiết sản phẩm đó.
   */
  async notifyPromotion(
    auth: AuthUser,
    promoId: number,
    data: {
      title: string;
      content: string;
      targetType: 'ALL' | 'SELECTED';
      customerIds?: number[];
      productId?: number;
      channels?: string[];
    },
  ): Promise<{ notificationId: number; message: string }> {
    const promo = await promotionRepository.findById(promoId);
    if (!promo) throw AppError.notFound('Chương trình khuyến mãi không tồn tại');

    const channels = data.channels?.length ? data.channels : ['IN_APP'];
    if (channels.some((c) => c !== 'IN_APP')) {
      throw AppError.badRequest('Hiện chỉ hỗ trợ kênh thông báo trong app', 'CHANNEL_NOT_SUPPORTED');
    }

    const title = data.title.trim();
    const content = data.content.trim();
    if (!title || !content) throw AppError.badRequest('Tiêu đề và nội dung không được để trống');

    if (data.targetType === 'SELECTED' && !data.customerIds?.length) {
      throw AppError.badRequest('Vui lòng chọn ít nhất 1 khách hàng nhận thông báo', 'NO_RECIPIENTS');
    }

    // Đính kèm sản phẩm → link tới trang chi tiết sản phẩm trên mobile
    let linkUrl: string | null = null;
    if (data.productId) {
      if (promo.promoType !== 'PRODUCT') {
        throw AppError.badRequest('Chỉ chương trình khuyến mãi theo sản phẩm mới đính kèm được sản phẩm', 'PRODUCT_NOT_ALLOWED');
      }
      const products = await promotionRepository.getProducts(promoId);
      if (!products.some((p) => p.productId === data.productId)) {
        throw AppError.badRequest('Sản phẩm không thuộc chương trình khuyến mãi này', 'PRODUCT_NOT_IN_PROMOTION');
      }
      linkUrl = `/products/${data.productId}`;
    }

    return notificationService.createNotification(auth, {
      title,
      content,
      notificationType: 'PROMOTION',
      targetType: data.targetType,
      customerIds: data.targetType === 'SELECTED' ? data.customerIds : undefined,
      promotionId: promoId,
      linkUrl,
    });
  },

  async getActivePromotions(): Promise<PromotionRow[]> {
    return promotionRepository.findActivePromotions();
  },

  async getPublicVouchers(): Promise<PromotionVoucherItem[]> {
    return promotionRepository.findPublicVouchers();
  },

  async validateVoucher(
    code: string,
    totalAmount = 0,
    customerId?: number | null,
  ): Promise<{
    valid: boolean;
    voucherCode: string;
    discountType: VoucherDiscountType;
    discountPercent: number;
    maxDiscountAmount: number | null;
    discountAmount: number;
    finalAmount: number;
    message: string;
  }> {
    const cleanCode = code.trim().toUpperCase();
    const voucher = await orderPromotionRepository.findVoucher(cleanCode);

    if (!voucher) {
      throw AppError.badRequest('Mã voucher không tồn tại hoặc chương trình khuyến mãi đã hết hạn', 'VOUCHER_INVALID');
    }

    if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) {
      throw AppError.badRequest('Mã voucher này đã hết lượt sử dụng', 'VOUCHER_EXHAUSTED');
    }

    if (customerId && (await orderPromotionRepository.hasCustomerUsedVoucher(customerId, voucher.voucherCode))) {
      throw AppError.badRequest(
        'Bạn đã sử dụng mã voucher này rồi (mỗi tài khoản chỉ được dùng 1 lần)',
        'VOUCHER_ALREADY_USED',
      );
    }

    const discountAmount = calculateVoucherDiscountAmount(totalAmount, voucher);
    const finalAmount = Math.max(0, totalAmount - discountAmount);

    return {
      valid: true,
      voucherCode: cleanCode,
      discountType: voucher.discountType,
      discountPercent: voucher.percent,
      maxDiscountAmount: voucher.maxDiscountAmount,
      discountAmount,
      finalAmount,
      message: formatVoucherAppliedMessage(voucher, discountAmount),
    };
  },
};

// Giá giảm của sản phẩm (finalPrice/discountPercent trong GET /products) được tính từ các bảng khuyến mãi
// và bị cache trong namespace 'products'. Mọi thao tác làm đổi giá giảm phải xóa cache này,
// nếu không danh sách sản phẩm sẽ hiển thị giá cũ cho tới khi cache hết hạn (TTL).
invalidateAfter(promotionService, {
  createPromotion: ['products'],
  updatePromotion: ['products'],
  toggleStatus: ['products'],
  deletePromotion: ['products'],
  syncProducts: ['products'],
});

export type PromoType = 'ALL' | 'PRODUCT' | 'INVOICE' | 'VOUCHER';
export type PromoStatus = 'UPCOMING' | 'RUNNING' | 'EXPIRED' | 'ALL';
export type DiscountType = 'PERCENT' | 'FIXED';
export type VoucherDiscountType = DiscountType;

export interface Promotion {
  promotionId: number;
  promotionName: string;
  promoType: PromoType;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt: string | null;
  itemsCount?: number;
  productsCount?: number;
  tiersCount?: number;
  vouchersCount?: number;
  status: 'UPCOMING' | 'RUNNING' | 'EXPIRED';
}

export interface PromotionProduct {
  promotionId: number;
  productId: number;
  productName: string;
  thumbnail: string | null;
  currentPrice: number;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
  salePrice: number;
}

export interface PromotionTier {
  promotionId: number;
  minInvoiceAmount: number;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
}

export interface SyncPromotionProductInput {
  productId: number;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
}

export interface SyncPromotionTierInput {
  minInvoiceAmount: number;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
}

export interface PromotionVoucher {
  promotionId: number;
  voucherCode: string;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
  usageLimit: number | null;
  usedCount: number;
  isDeleted: boolean;
  deletedAt: string | null;
  isAvailable?: boolean;
}

export interface PromotionDetailResponse {
  promotion: Promotion;
  products: PromotionProduct[];
  tiers: PromotionTier[];
  vouchers: { items: PromotionVoucher[]; total: number };
}

export interface PromotionFormParams {
  promotionName: string;
  promoType?: PromoType;
  startDate: string;
  endDate: string;
  isActive?: boolean;
}

export interface CreateVoucherParams {
  codeLength?: number;
  discountType: DiscountType;
  discountPercent?: number;
  discountAmount?: number | null;
  maxDiscountAmount?: number | null;
  usageLimit?: number | null;
}

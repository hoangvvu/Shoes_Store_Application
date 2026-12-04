export interface ActivePromotion {
  promotionId: number;
  promotionName: string;
  promoType: 'ALL' | 'PRODUCT' | 'INVOICE' | 'VOUCHER';
  startDate: string;
  endDate: string;
  isActive: boolean;
  status: 'RUNNING';
}

export interface PublicVoucher {
  promotionId: number;
  voucherCode: string;
  discountType: 'PERCENT' | 'FIXED';
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
  usageLimit: number | null;
  usedCount: number;
  isDeleted: boolean;
  isAvailable: boolean;
}

export interface ValidateVoucherResult {
  valid: boolean;
  voucherCode: string;
  discountType: 'PERCENT' | 'FIXED';
  discountPercent: number;
  maxDiscountAmount: number | null;
  discountAmount: number;
  finalAmount: number;
  message: string;
}

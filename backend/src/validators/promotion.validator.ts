import { z } from 'zod';

export const PROMO_TYPES = ['ALL', 'PRODUCT', 'INVOICE', 'VOUCHER'] as const;
export type PromoType = (typeof PROMO_TYPES)[number];

export const DISCOUNT_TYPES = ['PERCENT', 'FIXED'] as const;
export const VOUCHER_DISCOUNT_TYPES = DISCOUNT_TYPES;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];
export type VoucherDiscountType = DiscountType;

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const discountRuleFields = {
  discountType: z.enum(DISCOUNT_TYPES).optional().default('PERCENT'),
  discountPercent: z
    .number()
    .min(0, 'Phần trăm giảm không được âm')
    .max(100, 'Phần trăm giảm tối đa 100%')
    .optional()
    .default(0),
  discountAmount: z.number().positive('Số tiền giảm phải lớn hơn 0').nullable().optional(),
  maxDiscountAmount: z.number().positive('Mức giảm tối đa phải lớn hơn 0').nullable().optional(),
};

function makeDiscountRefiner(entityLabel: string) {
  return (
    data: { discountType?: string; discountPercent?: number; discountAmount?: number | null },
    ctx: z.RefinementCtx,
  ) => {
    const type = data.discountType ?? 'PERCENT';
    if (type === 'PERCENT') {
      if (!data.discountPercent || data.discountPercent <= 0 || data.discountPercent > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['discountPercent'],
          message: `Với ${entityLabel} giảm theo %, phần trăm giảm phải từ 0.01% đến 100%`,
        });
      }
    } else if (type === 'FIXED') {
      if (!data.discountAmount || data.discountAmount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['discountAmount'],
          message: `Với ${entityLabel} giảm theo tiền, số tiền giảm phải lớn hơn 0`,
        });
      }
    }
  };
}

export const createPromotionSchema = z
  .object({
    promotionName: z
      .string({ required_error: 'Vui lòng nhập tên chương trình khuyến mãi' })
      .trim()
      .min(2, 'Tên chương trình tối thiểu 2 ký tự')
      .max(150, 'Tên chương trình tối đa 150 ký tự'),
    promoType: z
      .enum(PROMO_TYPES, {
        errorMap: () => ({ message: 'Loại khuyến mãi phải là ALL, PRODUCT, INVOICE hoặc VOUCHER' }),
      })
      .optional()
      .default('ALL'),
    startDate: z
      .string({ required_error: 'Vui lòng chọn ngày bắt đầu' })
      .trim()
      .regex(dateRegex, 'Ngày bắt đầu phải theo định dạng YYYY-MM-DD'),
    endDate: z
      .string({ required_error: 'Vui lòng chọn ngày kết thúc' })
      .trim()
      .regex(dateRegex, 'Ngày kết thúc phải theo định dạng YYYY-MM-DD'),
    isActive: z.boolean().optional().default(true),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu',
    path: ['endDate'],
  });

export const updatePromotionSchema = z
  .object({
    promotionName: z
      .string()
      .trim()
      .min(2, 'Tên chương trình tối thiểu 2 ký tự')
      .max(150, 'Tên chương trình tối đa 150 ký tự')
      .optional(),
    startDate: z
      .string()
      .trim()
      .regex(dateRegex, 'Ngày bắt đầu phải theo định dạng YYYY-MM-DD')
      .optional(),
    endDate: z
      .string()
      .trim()
      .regex(dateRegex, 'Ngày kết thúc phải theo định dạng YYYY-MM-DD')
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) return data.endDate >= data.startDate;
      return true;
    },
    {
      message: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu',
      path: ['endDate'],
    },
  );

export const updatePromotionStatusSchema = z.object({
  isActive: z.boolean({ required_error: 'Vui lòng cung cấp trạng thái isActive' }),
});

const promotionProductItemSchema = z
  .object({
    productId: z.number().int().positive('Mã sản phẩm không hợp lệ'),
    ...discountRuleFields,
  })
  .superRefine(makeDiscountRefiner('sản phẩm'));

export const syncPromotionProductsSchema = z.object({
  products: z.array(promotionProductItemSchema),
});

const promotionTierItemSchema = z
  .object({
    minInvoiceAmount: z
      .number({ required_error: 'Vui lòng nhập mức tiền hóa đơn tối thiểu' })
      .min(0, 'Mức tiền tối thiểu phải lớn hơn hoặc bằng 0'),
    ...discountRuleFields,
  })
  .superRefine(makeDiscountRefiner('bậc hóa đơn'));

export const syncPromotionTiersSchema = z.object({
  tiers: z
    .array(promotionTierItemSchema)
    .refine(
      (items) => {
        const amounts = items.map((i) => i.minInvoiceAmount);
        return new Set(amounts).size === amounts.length;
      },
      {
        message: 'Không được có 2 bậc trùng mức tiền tối thiểu',
      },
    ),
});

export const createVoucherSchema = z
  .object({
    codeLength: z.number().int().min(8).max(16).optional().default(10),
    ...discountRuleFields,
    usageLimit: z.number().int().positive('Giới hạn lượt dùng phải là số nguyên dương').nullable().optional(),
  })
  .superRefine(makeDiscountRefiner('voucher'));

export const generateBatchVouchersSchema = z
  .object({
    count: z
      .number({ required_error: 'Vui lòng nhập số lượng voucher cần sinh' })
      .int()
      .min(1, 'Số lượng tối thiểu là 1')
      .max(500, 'Chỉ sinh tối đa 500 voucher mỗi lần'),
    ...discountRuleFields,
    usageLimit: z.number().int().positive('Giới hạn lượt dùng phải là số nguyên dương').nullable().optional(),
    prefix: z
      .string()
      .trim()
      .max(8, 'Tiền tố voucher tối đa 8 ký tự')
      .regex(/^[A-Za-z0-9]*$/, 'Tiền tố chỉ gồm chữ cái và số')
      .optional(),
    codeLength: z.number().int().min(8).max(16).optional().default(10),
  })
  .superRefine(makeDiscountRefiner('voucher'));

export const validateVoucherSchema = z.object({
  voucherCode: z
    .string({ required_error: 'Vui lòng cung cấp mã voucher' })
    .trim()
    .min(1, 'Vui lòng cung cấp mã voucher'),
  totalAmount: z.number().min(0, 'Tổng tiền phải lớn hơn hoặc bằng 0').optional().default(0),
});

export const voucherCodeParam = z.object({
  code: z.string().trim().min(1, 'Mã voucher không hợp lệ'),
});

/** "Lưu & Gửi thông báo" cho 1 chương trình khuyến mãi (mọi loại). Hiện chỉ hỗ trợ kênh thông báo trong app (IN_APP). */
export const notifyPromotionSchema = z
  .object({
    title: z
      .string({ required_error: 'Vui lòng nhập tiêu đề thông báo' })
      .trim()
      .min(1, 'Tiêu đề không được để trống')
      .max(150, 'Tiêu đề tối đa 150 ký tự'),
    content: z
      .string({ required_error: 'Vui lòng nhập nội dung thông báo' })
      .trim()
      .min(1, 'Nội dung không được để trống')
      .max(1000, 'Nội dung tối đa 1000 ký tự'),
    targetType: z.enum(['ALL', 'SELECTED'], {
      errorMap: () => ({ message: 'Đối tượng nhận phải là ALL hoặc SELECTED' }),
    }),
    customerIds: z.array(z.coerce.number().int().positive()).optional(),
    /** Chỉ dùng cho chương trình loại PRODUCT: đính kèm 1 sản phẩm của chương trình. */
    productId: z.coerce.number().int().positive('Mã sản phẩm không hợp lệ').optional(),
    channels: z
      .array(z.enum(['IN_APP'], { errorMap: () => ({ message: 'Hiện chỉ hỗ trợ kênh thông báo trong app (IN_APP)' }) }))
      .optional()
      .default(['IN_APP']),
  })
  .superRefine((data, ctx) => {
    if (data.targetType === 'SELECTED' && (!data.customerIds || data.customerIds.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vui lòng chọn ít nhất 1 khách hàng khi đối tượng nhận là "Chọn khách hàng"',
        path: ['customerIds'],
      });
    }
  });

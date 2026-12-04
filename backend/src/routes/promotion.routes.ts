import { Router } from 'express';
import { promotionController } from '../controllers/promotion.controller';
import { authenticate, optionalAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';
import { idParam } from '../validators/common';
import {
  createPromotionSchema,
  createVoucherSchema,
  generateBatchVouchersSchema,
  notifyPromotionSchema,
  syncPromotionProductsSchema,
  syncPromotionTiersSchema,
  updatePromotionSchema,
  updatePromotionStatusSchema,
  validateVoucherSchema,
  voucherCodeParam,
} from '../validators/promotion.validator';

export const promotionsRouter = Router();
export const vouchersRouter = Router();

// ================= PUBLIC / CUSTOMER ROUTES =================
promotionsRouter.get('/active', optionalAuth, h(promotionController.getActivePromotions));
vouchersRouter.get('/public', optionalAuth, h(promotionController.getPublicVouchers));
vouchersRouter.post('/validate', optionalAuth, validate(validateVoucherSchema), h(promotionController.validateVoucher));

// ================= ADMIN PROMOTION ROUTES =================
promotionsRouter.use(authenticate, requireRole('ADMIN'));

promotionsRouter.get('/', h(promotionController.listPromotions));
promotionsRouter.get('/:id', validate(idParam, 'params'), h(promotionController.getPromotionDetail));
promotionsRouter.post('/', validate(createPromotionSchema), h(promotionController.createPromotion));
promotionsRouter.put(
  '/:id',
  validate(idParam, 'params'),
  validate(updatePromotionSchema),
  h(promotionController.updatePromotion),
);
promotionsRouter.patch(
  '/:id/status',
  validate(idParam, 'params'),
  validate(updatePromotionStatusSchema),
  h(promotionController.toggleStatus),
);
promotionsRouter.delete('/:id', validate(idParam, 'params'), h(promotionController.deletePromotion));

// Gán sản phẩm (subform PRODUCT)
promotionsRouter.put(
  '/:id/products',
  validate(idParam, 'params'),
  validate(syncPromotionProductsSchema),
  h(promotionController.syncProducts),
);

// Thiết lập bậc tiền hóa đơn (subform INVOICE)
promotionsRouter.put(
  '/:id/tiers',
  validate(idParam, 'params'),
  validate(syncPromotionTiersSchema),
  h(promotionController.syncTiers),
);

// Quản lý Voucher thuộc chương trình (subform VOUCHER)
promotionsRouter.get('/:id/vouchers', validate(idParam, 'params'), h(promotionController.listVouchers));
promotionsRouter.post(
  '/:id/vouchers',
  validate(idParam, 'params'),
  validate(createVoucherSchema),
  h(promotionController.createVoucher),
);
promotionsRouter.post(
  '/:id/vouchers/generate-batch',
  validate(idParam, 'params'),
  validate(generateBatchVouchersSchema),
  h(promotionController.generateBatchVouchers),
);

// Gửi thông báo khuyến mãi (mọi loại) cho khách (ALL hoặc danh sách chọn) — POST /api/v1/promotions/:id/notify
promotionsRouter.post(
  '/:id/notify',
  validate(idParam, 'params'),
  validate(notifyPromotionSchema),
  promotionController.notifyPromotion,
);

// ================= ADMIN VOUCHERS MANAGEMENT =================
vouchersRouter.patch(
  '/:code/status',
  authenticate,
  requireRole('ADMIN'),
  validate(voucherCodeParam, 'params'),
  h(promotionController.toggleVoucherStatus),
);

export default promotionsRouter;

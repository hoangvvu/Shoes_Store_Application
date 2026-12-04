/* 004 – Nâng cấp M11 (Khuyến mãi & Voucher):
   1. Cho phép 1 chương trình khuyến mãi (promotions) chứa đồng thời cả 3 loại (SP + Bậc HĐ + Voucher):
      mở rộng ck_promo_type thêm giá trị 'ALL' (mặc định 'ALL').
   2. Nâng cấp cả 3 bảng chi tiết (promotion_products, promotion_invoice_tiers, promotion_vouchers) hỗ trợ đồng nhất:
      - discount_type: 'PERCENT' (giảm theo %) hoặc 'FIXED' (giảm thẳng số tiền cố định VNĐ)
      - discount_amount: số tiền giảm cố định khi discount_type = 'FIXED'
      - max_discount_amount: mức giảm tối đa (VNĐ) khi discount_type = 'PERCENT' (VD: giảm 50% tối đa 100.000đ)
   An toàn chạy lại nhiều lần (idempotent). */

USE ShoeStore;
GO

-- =====================================================================
-- 1. Mở rộng ck_promo_type trên bảng promotions cho phép 'ALL'
-- =====================================================================
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_promo_type' AND parent_object_id = OBJECT_ID('promotions'))
    ALTER TABLE promotions DROP CONSTRAINT ck_promo_type;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_promo_type' AND parent_object_id = OBJECT_ID('promotions'))
    ALTER TABLE promotions ADD CONSTRAINT ck_promo_type CHECK (promo_type IN ('ALL','PRODUCT','INVOICE','VOUCHER'));
GO

-- =====================================================================
-- 2. Nâng cấp bảng promotion_products (KM theo sản phẩm)
-- =====================================================================
IF COL_LENGTH('promotion_products', 'discount_type') IS NULL
    ALTER TABLE promotion_products ADD discount_type VARCHAR(10) NOT NULL CONSTRAINT df_pp_discount_type DEFAULT 'PERCENT';
GO

IF COL_LENGTH('promotion_products', 'discount_amount') IS NULL
    ALTER TABLE promotion_products ADD discount_amount DECIMAL(18,2) NULL;
GO

IF COL_LENGTH('promotion_products', 'max_discount_amount') IS NULL
    ALTER TABLE promotion_products ADD max_discount_amount DECIMAL(18,2) NULL;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pp_pct' AND parent_object_id = OBJECT_ID('promotion_products'))
    ALTER TABLE promotion_products DROP CONSTRAINT ck_pp_pct;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pp_pct' AND parent_object_id = OBJECT_ID('promotion_products'))
    ALTER TABLE promotion_products ADD CONSTRAINT ck_pp_pct CHECK (discount_percent >= 0 AND discount_percent <= 100);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pp_discount_type' AND parent_object_id = OBJECT_ID('promotion_products'))
    ALTER TABLE promotion_products ADD CONSTRAINT ck_pp_discount_type CHECK (discount_type IN ('PERCENT','FIXED'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pp_max_disc' AND parent_object_id = OBJECT_ID('promotion_products'))
    ALTER TABLE promotion_products ADD CONSTRAINT ck_pp_max_disc CHECK (max_discount_amount IS NULL OR max_discount_amount > 0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pp_discount_rule' AND parent_object_id = OBJECT_ID('promotion_products'))
    ALTER TABLE promotion_products ADD CONSTRAINT ck_pp_discount_rule CHECK (
        (discount_type = 'PERCENT' AND discount_percent > 0 AND discount_percent <= 100)
        OR (discount_type = 'FIXED' AND discount_amount IS NOT NULL AND discount_amount > 0)
    );
GO

-- =====================================================================
-- 3. Nâng cấp bảng promotion_invoice_tiers (KM theo mức tiền hóa đơn)
-- =====================================================================
IF COL_LENGTH('promotion_invoice_tiers', 'discount_type') IS NULL
    ALTER TABLE promotion_invoice_tiers ADD discount_type VARCHAR(10) NOT NULL CONSTRAINT df_pit_discount_type DEFAULT 'PERCENT';
GO

IF COL_LENGTH('promotion_invoice_tiers', 'discount_amount') IS NULL
    ALTER TABLE promotion_invoice_tiers ADD discount_amount DECIMAL(18,2) NULL;
GO

IF COL_LENGTH('promotion_invoice_tiers', 'max_discount_amount') IS NULL
    ALTER TABLE promotion_invoice_tiers ADD max_discount_amount DECIMAL(18,2) NULL;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pit_pct' AND parent_object_id = OBJECT_ID('promotion_invoice_tiers'))
    ALTER TABLE promotion_invoice_tiers DROP CONSTRAINT ck_pit_pct;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pit_pct' AND parent_object_id = OBJECT_ID('promotion_invoice_tiers'))
    ALTER TABLE promotion_invoice_tiers ADD CONSTRAINT ck_pit_pct CHECK (discount_percent >= 0 AND discount_percent <= 100);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pit_discount_type' AND parent_object_id = OBJECT_ID('promotion_invoice_tiers'))
    ALTER TABLE promotion_invoice_tiers ADD CONSTRAINT ck_pit_discount_type CHECK (discount_type IN ('PERCENT','FIXED'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pit_max_disc' AND parent_object_id = OBJECT_ID('promotion_invoice_tiers'))
    ALTER TABLE promotion_invoice_tiers ADD CONSTRAINT ck_pit_max_disc CHECK (max_discount_amount IS NULL OR max_discount_amount > 0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pit_discount_rule' AND parent_object_id = OBJECT_ID('promotion_invoice_tiers'))
    ALTER TABLE promotion_invoice_tiers ADD CONSTRAINT ck_pit_discount_rule CHECK (
        (discount_type = 'PERCENT' AND discount_percent > 0 AND discount_percent <= 100)
        OR (discount_type = 'FIXED' AND discount_amount IS NOT NULL AND discount_amount > 0)
    );
GO

-- =====================================================================
-- 4. Nâng cấp bảng promotion_vouchers (KM theo voucher)
-- =====================================================================
IF COL_LENGTH('promotion_vouchers', 'discount_type') IS NULL
    ALTER TABLE promotion_vouchers ADD discount_type VARCHAR(10) NOT NULL CONSTRAINT df_pv_discount_type DEFAULT 'PERCENT';
GO

IF COL_LENGTH('promotion_vouchers', 'discount_amount') IS NULL
    ALTER TABLE promotion_vouchers ADD discount_amount DECIMAL(18,2) NULL;
GO

IF COL_LENGTH('promotion_vouchers', 'max_discount_amount') IS NULL
    ALTER TABLE promotion_vouchers ADD max_discount_amount DECIMAL(18,2) NULL;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pv_pct' AND parent_object_id = OBJECT_ID('promotion_vouchers'))
    ALTER TABLE promotion_vouchers DROP CONSTRAINT ck_pv_pct;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pv_pct' AND parent_object_id = OBJECT_ID('promotion_vouchers'))
    ALTER TABLE promotion_vouchers ADD CONSTRAINT ck_pv_pct CHECK (discount_percent >= 0 AND discount_percent <= 100);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pv_discount_type' AND parent_object_id = OBJECT_ID('promotion_vouchers'))
    ALTER TABLE promotion_vouchers ADD CONSTRAINT ck_pv_discount_type CHECK (discount_type IN ('PERCENT','FIXED'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pv_max_disc' AND parent_object_id = OBJECT_ID('promotion_vouchers'))
    ALTER TABLE promotion_vouchers ADD CONSTRAINT ck_pv_max_disc CHECK (max_discount_amount IS NULL OR max_discount_amount > 0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'ck_pv_discount_rule' AND parent_object_id = OBJECT_ID('promotion_vouchers'))
    ALTER TABLE promotion_vouchers ADD CONSTRAINT ck_pv_discount_rule CHECK (
        (discount_type = 'PERCENT' AND discount_percent > 0 AND discount_percent <= 100)
        OR (discount_type = 'FIXED' AND discount_amount IS NOT NULL AND discount_amount > 0)
    );
GO

SELECT OBJECT_NAME(object_id) AS table_name, name, TYPE_NAME(system_type_id) AS type, is_nullable
FROM sys.columns
WHERE object_id IN (
    OBJECT_ID('promotion_products'),
    OBJECT_ID('promotion_invoice_tiers'),
    OBJECT_ID('promotion_vouchers')
)
  AND name IN ('discount_type', 'discount_percent', 'discount_amount', 'max_discount_amount')
ORDER BY table_name, name;
GO

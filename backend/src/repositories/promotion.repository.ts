import { query, sql, type Executor } from '../config/database';
import {
  computeRuleDiscountAmount,
  type DiscountType,
  type VoucherDiscountType,
} from '../types/orderPromotion.types';

export type PromoType = 'ALL' | 'PRODUCT' | 'INVOICE' | 'VOUCHER';

export interface PromotionRow {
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
  status?: 'UPCOMING' | 'RUNNING' | 'EXPIRED';
}

export interface PromotionProductItem {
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

export interface PromotionTierItem {
  promotionId: number;
  minInvoiceAmount: number;
  discountType: DiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
}

export interface PromotionVoucherItem {
  promotionId: number;
  voucherCode: string;
  discountType: VoucherDiscountType;
  discountPercent: number;
  discountAmount: number | null;
  maxDiscountAmount: number | null;
  usageLimit: number | null;
  usedCount: number;
  isDeleted: boolean;
  deletedAt: string | null;
  isAvailable?: boolean;
}

const TODAY = `CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATE)`;

export const promotionRepository = {
  async findAll(params: {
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
  }): Promise<{ items: PromotionRow[]; total: number }> {
    const page = Math.max(1, params.page ?? 1);
    const size = Math.max(1, Math.min(100, params.size ?? 20));
    const offset = (page - 1) * size;

    const conditions: string[] = ['p.is_deleted = 0'];
    const sqlParams: Record<string, [any, any]> = {};

    if (params.promoType && params.promoType !== 'ALL') {
      if (params.promoType === 'PRODUCT') {
        conditions.push(
          `(p.promo_type = 'PRODUCT' OR EXISTS (SELECT 1 FROM promotion_products pp WHERE pp.promotion_id = p.promotion_id))`,
        );
      } else if (params.promoType === 'INVOICE') {
        conditions.push(
          `(p.promo_type = 'INVOICE' OR EXISTS (SELECT 1 FROM promotion_invoice_tiers pt WHERE pt.promotion_id = p.promotion_id))`,
        );
      } else if (params.promoType === 'VOUCHER') {
        conditions.push(
          `(p.promo_type = 'VOUCHER' OR EXISTS (SELECT 1 FROM promotion_vouchers pv WHERE pv.promotion_id = p.promotion_id AND pv.is_deleted = 0))`,
        );
      }
    }

    if (params.isActive !== undefined) {
      conditions.push('p.is_active = @isActive');
      sqlParams.isActive = [sql.Bit, params.isActive ? 1 : 0];
    }

    if (params.search) {
      const cleanSearch = params.search.trim();
      const idMatch = cleanSearch.replace(/^#/, '');
      const searchId = /^\d+$/.test(idMatch) ? Number(idMatch) : null;

      sqlParams.search = [sql.NVarChar(200), `%${cleanSearch}%`];
      if (searchId !== null) {
        sqlParams.searchId = [sql.Int, searchId];
      }

      conditions.push(`(
        p.promotion_name COLLATE SQL_Latin1_General_CP1_CI_AI LIKE @search COLLATE SQL_Latin1_General_CP1_CI_AI
        ${searchId !== null ? 'OR p.promotion_id = @searchId' : ''}
        OR EXISTS (
          SELECT 1 FROM promotion_vouchers pv
          WHERE pv.promotion_id = p.promotion_id AND pv.is_deleted = 0
            AND pv.voucher_code LIKE @search
        )
        OR EXISTS (
          SELECT 1 FROM promotion_products pp
          JOIN products pr ON pr.product_id = pp.product_id
          WHERE pp.promotion_id = p.promotion_id
            AND pr.product_name COLLATE SQL_Latin1_General_CP1_CI_AI LIKE @search COLLATE SQL_Latin1_General_CP1_CI_AI
        )
      )`);
    }

    if (params.status === 'RUNNING') {
      conditions.push(`p.is_active = 1 AND ${TODAY} BETWEEN p.start_date AND p.end_date`);
    } else if (params.status === 'UPCOMING') {
      conditions.push(`p.start_date > ${TODAY}`);
    } else if (params.status === 'EXPIRED') {
      conditions.push(`p.end_date < ${TODAY}`);
    }

    if (params.fromDate) {
      conditions.push('p.end_date >= @fromDate');
      sqlParams.fromDate = [sql.Date, params.fromDate];
    }

    if (params.toDate) {
      conditions.push('p.start_date <= @toDate');
      sqlParams.toDate = [sql.Date, params.toDate];
    }

    if (params.minDiscount !== undefined && !Number.isNaN(params.minDiscount)) {
      sqlParams.minDiscount = [sql.Decimal(5, 2), params.minDiscount];
      conditions.push(`(
        EXISTS (SELECT 1 FROM promotion_products pp WHERE pp.promotion_id = p.promotion_id AND pp.discount_type = 'PERCENT' AND pp.discount_percent >= @minDiscount)
        OR EXISTS (SELECT 1 FROM promotion_invoice_tiers pt WHERE pt.promotion_id = p.promotion_id AND pt.discount_type = 'PERCENT' AND pt.discount_percent >= @minDiscount)
        OR EXISTS (SELECT 1 FROM promotion_vouchers pv WHERE pv.promotion_id = p.promotion_id AND pv.is_deleted = 0 AND pv.discount_type = 'PERCENT' AND pv.discount_percent >= @minDiscount)
      )`);
    }

    if (params.maxDiscount !== undefined && !Number.isNaN(params.maxDiscount)) {
      sqlParams.maxDiscount = [sql.Decimal(5, 2), params.maxDiscount];
      conditions.push(`(
        EXISTS (SELECT 1 FROM promotion_products pp WHERE pp.promotion_id = p.promotion_id AND pp.discount_type = 'PERCENT' AND pp.discount_percent <= @maxDiscount)
        OR EXISTS (SELECT 1 FROM promotion_invoice_tiers pt WHERE pt.promotion_id = p.promotion_id AND pt.discount_type = 'PERCENT' AND pt.discount_percent <= @maxDiscount)
        OR EXISTS (SELECT 1 FROM promotion_vouchers pv WHERE pv.promotion_id = p.promotion_id AND pv.is_deleted = 0 AND pv.discount_type = 'PERCENT' AND pv.discount_percent <= @maxDiscount)
      )`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderByClause = 'ORDER BY p.promotion_id DESC';
    if (params.sortBy === 'oldest') {
      orderByClause = 'ORDER BY p.promotion_id ASC';
    } else if (params.sortBy === 'start_asc') {
      orderByClause = 'ORDER BY p.start_date ASC, p.promotion_id DESC';
    } else if (params.sortBy === 'end_asc') {
      orderByClause = 'ORDER BY p.end_date ASC, p.promotion_id DESC';
    } else if (params.sortBy === 'name_asc') {
      orderByClause = 'ORDER BY p.promotion_name ASC, p.promotion_id DESC';
    }

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM promotions p ${whereClause}`,
      sqlParams,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    const listRes = await query<PromotionRow>(
      `SELECT p.promotion_id AS promotionId,
              p.promotion_name AS promotionName,
              p.promo_type AS promoType,
              CONVERT(VARCHAR(10), p.start_date, 120) AS startDate,
              CONVERT(VARCHAR(10), p.end_date, 120) AS endDate,
              p.is_active AS isActive,
              p.is_deleted AS isDeleted,
              p.deleted_at AS deletedAt,
              (SELECT COUNT(*) FROM promotion_products WHERE promotion_id = p.promotion_id) AS productsCount,
              (SELECT COUNT(*) FROM promotion_invoice_tiers WHERE promotion_id = p.promotion_id) AS tiersCount,
              (SELECT COUNT(*) FROM promotion_vouchers WHERE promotion_id = p.promotion_id AND is_deleted = 0) AS vouchersCount,
              (
                (SELECT COUNT(*) FROM promotion_products WHERE promotion_id = p.promotion_id) +
                (SELECT COUNT(*) FROM promotion_invoice_tiers WHERE promotion_id = p.promotion_id) +
                (SELECT COUNT(*) FROM promotion_vouchers WHERE promotion_id = p.promotion_id AND is_deleted = 0)
              ) AS itemsCount,
              CASE
                WHEN p.start_date > ${TODAY} THEN 'UPCOMING'
                WHEN p.end_date < ${TODAY} THEN 'EXPIRED'
                ELSE 'RUNNING'
              END AS [status]
       FROM promotions p
       ${whereClause}
       ${orderByClause}
       OFFSET ${offset} ROWS FETCH NEXT ${size} ROWS ONLY`,
      sqlParams,
    );

    return { items: listRes.recordset, total };
  },

  async findById(id: number): Promise<PromotionRow | null> {
    const res = await query<PromotionRow>(
      `SELECT p.promotion_id AS promotionId,
              p.promotion_name AS promotionName,
              p.promo_type AS promoType,
              CONVERT(VARCHAR(10), p.start_date, 120) AS startDate,
              CONVERT(VARCHAR(10), p.end_date, 120) AS endDate,
              p.is_active AS isActive,
              p.is_deleted AS isDeleted,
              p.deleted_at AS deletedAt,
              (SELECT COUNT(*) FROM promotion_products WHERE promotion_id = p.promotion_id) AS productsCount,
              (SELECT COUNT(*) FROM promotion_invoice_tiers WHERE promotion_id = p.promotion_id) AS tiersCount,
              (SELECT COUNT(*) FROM promotion_vouchers WHERE promotion_id = p.promotion_id AND is_deleted = 0) AS vouchersCount,
              CASE
                WHEN p.start_date > ${TODAY} THEN 'UPCOMING'
                WHEN p.end_date < ${TODAY} THEN 'EXPIRED'
                ELSE 'RUNNING'
              END AS [status]
       FROM promotions p
       WHERE p.promotion_id = @id AND p.is_deleted = 0`,
      { id: [sql.Int, id] },
    );
    return res.recordset[0] ?? null;
  },

  async getProducts(promotionId: number): Promise<PromotionProductItem[]> {
    const res = await query<{
      promotionId: number;
      productId: number;
      productName: string;
      thumbnail: string | null;
      currentPrice: number;
      discountType: string;
      discountPercent: number;
      discountAmount: number | null;
      maxDiscountAmount: number | null;
    }>(
      `SELECT pp.promotion_id AS promotionId,
              pp.product_id AS productId,
              p.product_name AS productName,
              p.image_url AS thumbnail,
              p.current_price AS currentPrice,
              pp.discount_type AS discountType,
              pp.discount_percent AS discountPercent,
              pp.discount_amount AS discountAmount,
              pp.max_discount_amount AS maxDiscountAmount
       FROM promotion_products pp
       JOIN products p ON p.product_id = pp.product_id
       WHERE pp.promotion_id = @promotionId
       ORDER BY p.product_name ASC`,
      { promotionId: [sql.Int, promotionId] },
    );
    return res.recordset.map((r) => {
      const currentPrice = Number(r.currentPrice);
      const discountType: DiscountType = r.discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
      const discountPercent = Number(r.discountPercent ?? 0);
      const discountAmount =
        r.discountAmount !== null && r.discountAmount !== undefined ? Number(r.discountAmount) : null;
      const maxDiscountAmount =
        r.maxDiscountAmount !== null && r.maxDiscountAmount !== undefined ? Number(r.maxDiscountAmount) : null;
      const unitDiscount = computeRuleDiscountAmount(currentPrice, {
        discountType,
        percent: discountPercent,
        discountAmount,
        maxDiscountAmount,
      });
      return {
        promotionId: Number(r.promotionId),
        productId: Number(r.productId),
        productName: r.productName,
        thumbnail: r.thumbnail,
        currentPrice,
        discountType,
        discountPercent,
        discountAmount,
        maxDiscountAmount,
        salePrice: Math.max(0, currentPrice - unitDiscount),
      };
    });
  },

  async getTiers(promotionId: number): Promise<PromotionTierItem[]> {
    const res = await query<{
      promotionId: number;
      minInvoiceAmount: number;
      discountType: string;
      discountPercent: number;
      discountAmount: number | null;
      maxDiscountAmount: number | null;
    }>(
      `SELECT promotion_id AS promotionId,
              min_invoice_amount AS minInvoiceAmount,
              discount_type AS discountType,
              discount_percent AS discountPercent,
              discount_amount AS discountAmount,
              max_discount_amount AS maxDiscountAmount
       FROM promotion_invoice_tiers
       WHERE promotion_id = @promotionId
       ORDER BY min_invoice_amount ASC`,
      { promotionId: [sql.Int, promotionId] },
    );
    return res.recordset.map((r) => ({
      promotionId: Number(r.promotionId),
      minInvoiceAmount: Number(r.minInvoiceAmount),
      discountType: r.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
      discountPercent: Number(r.discountPercent ?? 0),
      discountAmount: r.discountAmount !== null && r.discountAmount !== undefined ? Number(r.discountAmount) : null,
      maxDiscountAmount:
        r.maxDiscountAmount !== null && r.maxDiscountAmount !== undefined ? Number(r.maxDiscountAmount) : null,
    }));
  },

  async getVouchers(
    promotionId: number,
    params?: { search?: string; page?: number; size?: number },
  ): Promise<{ items: PromotionVoucherItem[]; total: number }> {
    const page = Math.max(1, params?.page ?? 1);
    const size = Math.max(1, Math.min(100, params?.size ?? 50));
    const offset = (page - 1) * size;

    const conditions: string[] = ['pv.promotion_id = @promotionId', 'pv.is_deleted = 0'];
    const sqlParams: Record<string, [any, any]> = {
      promotionId: [sql.Int, promotionId],
    };

    if (params?.search) {
      conditions.push('pv.voucher_code LIKE @search');
      sqlParams.search = [sql.VarChar(30), `%${params.search}%`];
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM promotion_vouchers pv ${where}`,
      sqlParams,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    const listRes = await query<PromotionVoucherItem>(
      `SELECT pv.promotion_id AS promotionId,
              pv.voucher_code AS voucherCode,
              pv.discount_type AS discountType,
              pv.discount_percent AS discountPercent,
              pv.discount_amount AS discountAmount,
              pv.max_discount_amount AS maxDiscountAmount,
              pv.usage_limit AS usageLimit,
              pv.used_count AS usedCount,
              pv.is_deleted AS isDeleted,
              pv.deleted_at AS deletedAt,
              CASE
                WHEN pv.is_deleted = 1 THEN 0
                WHEN pv.usage_limit IS NOT NULL AND pv.used_count >= pv.usage_limit THEN 0
                ELSE 1
              END AS isAvailable
       FROM promotion_vouchers pv
       ${where}
       ORDER BY pv.voucher_code ASC
       OFFSET ${offset} ROWS FETCH NEXT ${size} ROWS ONLY`,
      sqlParams,
    );

    return {
      items: listRes.recordset.map((r) => ({
        ...r,
        discountType: r.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
        discountPercent: Number(r.discountPercent ?? 0),
        discountAmount: r.discountAmount !== null && r.discountAmount !== undefined ? Number(r.discountAmount) : null,
        maxDiscountAmount:
          r.maxDiscountAmount !== null && r.maxDiscountAmount !== undefined ? Number(r.maxDiscountAmount) : null,
        usageLimit: r.usageLimit !== null ? Number(r.usageLimit) : null,
        usedCount: Number(r.usedCount),
        isAvailable: Boolean(r.isAvailable),
      })),
      total,
    };
  },

  async create(
    data: {
      promotionName: string;
      promoType?: PromoType;
      startDate: string;
      endDate: string;
      isActive?: boolean;
    },
    exec?: Executor,
  ): Promise<number> {
    const res = await query<{ promotionId: number }>(
      `INSERT INTO promotions (promotion_name, promo_type, start_date, end_date, is_active)
       OUTPUT INSERTED.promotion_id AS promotionId
       VALUES (@name, @type, @start, @end, @active)`,
      {
        name: [sql.NVarChar(150), data.promotionName],
        type: [sql.VarChar(10), data.promoType ?? 'ALL'],
        start: [sql.Date, data.startDate],
        end: [sql.Date, data.endDate],
        active: [sql.Bit, data.isActive ?? true ? 1 : 0],
      },
      exec,
    );
    return res.recordset[0].promotionId;
  },

  async update(
    id: number,
    data: {
      promotionName?: string;
      startDate?: string;
      endDate?: string;
      isActive?: boolean;
    },
    exec?: Executor,
  ): Promise<boolean> {
    const fields: string[] = [];
    const sqlParams: Record<string, [any, any]> = { id: [sql.Int, id] };

    if (data.promotionName !== undefined) {
      fields.push('promotion_name = @name');
      sqlParams.name = [sql.NVarChar(150), data.promotionName];
    }
    if (data.startDate !== undefined) {
      fields.push('start_date = @start');
      sqlParams.start = [sql.Date, data.startDate];
    }
    if (data.endDate !== undefined) {
      fields.push('end_date = @end');
      sqlParams.end = [sql.Date, data.endDate];
    }
    if (data.isActive !== undefined) {
      fields.push('is_active = @active');
      sqlParams.active = [sql.Bit, data.isActive ? 1 : 0];
    }

    if (!fields.length) return false;

    const res = await query(
      `UPDATE promotions SET ${fields.join(', ')} WHERE promotion_id = @id AND is_deleted = 0`,
      sqlParams,
      exec,
    );
    return (res.rowsAffected[0] ?? 0) > 0;
  },

  async softDelete(id: number, exec?: Executor): Promise<boolean> {
    const res = await query(
      `UPDATE promotions SET is_deleted = 1, deleted_at = SYSDATETIME() WHERE promotion_id = @id AND is_deleted = 0`,
      { id: [sql.Int, id] },
      exec,
    );
    return (res.rowsAffected[0] ?? 0) > 0;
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
    exec?: Executor,
  ): Promise<void> {
    await query(`DELETE FROM promotion_products WHERE promotion_id = @id`, { id: [sql.Int, promoId] }, exec);

    for (const p of products) {
      const discountType: DiscountType = p.discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
      const discountPercent = discountType === 'PERCENT' ? Number(p.discountPercent ?? 0) : 0;
      const discountAmount = discountType === 'FIXED' ? Number(p.discountAmount ?? 0) : null;
      const maxDiscountAmount =
        discountType === 'PERCENT' && p.maxDiscountAmount !== null && p.maxDiscountAmount !== undefined
          ? Number(p.maxDiscountAmount)
          : null;

      await query(
        `INSERT INTO promotion_products
           (promotion_id, product_id, discount_type, discount_percent, discount_amount, max_discount_amount)
         VALUES (@promoId, @productId, @discountType, @discountPercent, @discountAmount, @maxDiscountAmount)`,
        {
          promoId: [sql.Int, promoId],
          productId: [sql.Int, p.productId],
          discountType: [sql.VarChar(10), discountType],
          discountPercent: [sql.Decimal(5, 2), discountPercent],
          discountAmount: [sql.Decimal(18, 2), discountAmount],
          maxDiscountAmount: [sql.Decimal(18, 2), maxDiscountAmount],
        },
        exec,
      );
    }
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
    exec?: Executor,
  ): Promise<void> {
    await query(`DELETE FROM promotion_invoice_tiers WHERE promotion_id = @id`, { id: [sql.Int, promoId] }, exec);

    for (const t of tiers) {
      const discountType: DiscountType = t.discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
      const discountPercent = discountType === 'PERCENT' ? Number(t.discountPercent ?? 0) : 0;
      const discountAmount = discountType === 'FIXED' ? Number(t.discountAmount ?? 0) : null;
      const maxDiscountAmount =
        discountType === 'PERCENT' && t.maxDiscountAmount !== null && t.maxDiscountAmount !== undefined
          ? Number(t.maxDiscountAmount)
          : null;

      await query(
        `INSERT INTO promotion_invoice_tiers
           (promotion_id, min_invoice_amount, discount_type, discount_percent, discount_amount, max_discount_amount)
         VALUES (@promoId, @minInvoiceAmount, @discountType, @discountPercent, @discountAmount, @maxDiscountAmount)`,
        {
          promoId: [sql.Int, promoId],
          minInvoiceAmount: [sql.Decimal(18, 2), t.minInvoiceAmount],
          discountType: [sql.VarChar(10), discountType],
          discountPercent: [sql.Decimal(5, 2), discountPercent],
          discountAmount: [sql.Decimal(18, 2), discountAmount],
          maxDiscountAmount: [sql.Decimal(18, 2), maxDiscountAmount],
        },
        exec,
      );
    }
  },

  async createVoucher(
    promoId: number,
    voucher: {
      voucherCode: string;
      discountType?: VoucherDiscountType;
      discountPercent?: number;
      discountAmount?: number | null;
      maxDiscountAmount?: number | null;
      usageLimit?: number | null;
    },
    exec?: Executor,
  ): Promise<void> {
    const discountType: VoucherDiscountType = voucher.discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
    const discountPercent = discountType === 'PERCENT' ? Number(voucher.discountPercent ?? 0) : 0;
    const discountAmount = discountType === 'FIXED' ? Number(voucher.discountAmount ?? 0) : null;
    const maxDiscountAmount =
      discountType === 'PERCENT' && voucher.maxDiscountAmount !== null && voucher.maxDiscountAmount !== undefined
        ? Number(voucher.maxDiscountAmount)
        : null;

    await query(
      `INSERT INTO promotion_vouchers
         (promotion_id, voucher_code, discount_type, discount_percent, discount_amount, max_discount_amount, usage_limit, used_count, is_deleted)
       VALUES (@promoId, @code, @discountType, @pct, @discountAmount, @maxDiscountAmount, @limit, 0, 0)`,
      {
        promoId: [sql.Int, promoId],
        code: [sql.VarChar(30), voucher.voucherCode],
        discountType: [sql.VarChar(10), discountType],
        pct: [sql.Decimal(5, 2), discountPercent],
        discountAmount: [sql.Decimal(18, 2), discountAmount],
        maxDiscountAmount: [sql.Decimal(18, 2), maxDiscountAmount],
        limit: [sql.Int, voucher.usageLimit ?? null],
      },
      exec,
    );
  },

  async checkVoucherExists(code: string, exec?: Executor): Promise<boolean> {
    const res = await query<{ count: number }>(
      `SELECT COUNT(*) AS count FROM promotion_vouchers WHERE voucher_code = @code`,
      { code: [sql.VarChar(30), code] },
      exec,
    );
    return (res.recordset[0]?.count ?? 0) > 0;
  },

  async updateVoucherStatus(code: string, isDeleted: boolean, exec?: Executor): Promise<boolean> {
    const res = await query(
      `UPDATE promotion_vouchers
       SET is_deleted = @isDeleted, deleted_at = CASE WHEN @isDeleted = 1 THEN SYSDATETIME() ELSE NULL END
       WHERE voucher_code = @code`,
      {
        code: [sql.VarChar(30), code],
        isDeleted: [sql.Bit, isDeleted ? 1 : 0],
      },
      exec,
    );
    return (res.rowsAffected[0] ?? 0) > 0;
  },

  async findActivePromotions(): Promise<PromotionRow[]> {
    const res = await query<PromotionRow>(
      `SELECT p.promotion_id AS promotionId,
              p.promotion_name AS promotionName,
              p.promo_type AS promoType,
              CONVERT(VARCHAR(10), p.start_date, 120) AS startDate,
              CONVERT(VARCHAR(10), p.end_date, 120) AS endDate,
              p.is_active AS isActive,
              p.is_deleted AS isDeleted,
              p.deleted_at AS deletedAt,
              'RUNNING' AS [status]
       FROM promotions p
       WHERE p.is_deleted = 0 AND p.is_active = 1 AND ${TODAY} BETWEEN p.start_date AND p.end_date
       ORDER BY p.end_date ASC`,
    );
    return res.recordset;
  },

  async findPublicVouchers(): Promise<PromotionVoucherItem[]> {
    const res = await query<PromotionVoucherItem>(
      `SELECT pv.promotion_id AS promotionId,
              pv.voucher_code AS voucherCode,
              pv.discount_type AS discountType,
              pv.discount_percent AS discountPercent,
              pv.discount_amount AS discountAmount,
              pv.max_discount_amount AS maxDiscountAmount,
              pv.usage_limit AS usageLimit,
              pv.used_count AS usedCount,
              pv.is_deleted AS isDeleted,
              pv.deleted_at AS deletedAt
       FROM promotion_vouchers pv
       JOIN promotions p ON p.promotion_id = pv.promotion_id
       WHERE pv.is_deleted = 0 AND p.is_deleted = 0 AND p.is_active = 1
         AND ${TODAY} BETWEEN p.start_date AND p.end_date
         AND (pv.usage_limit IS NULL OR pv.used_count < pv.usage_limit)
       ORDER BY pv.discount_percent DESC, pv.discount_amount DESC`,
    );
    return res.recordset.map((r) => ({
      ...r,
      discountType: r.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
      discountPercent: Number(r.discountPercent ?? 0),
      discountAmount: r.discountAmount !== null && r.discountAmount !== undefined ? Number(r.discountAmount) : null,
      maxDiscountAmount:
        r.maxDiscountAmount !== null && r.maxDiscountAmount !== undefined ? Number(r.maxDiscountAmount) : null,
      usageLimit: r.usageLimit !== null ? Number(r.usageLimit) : null,
      usedCount: Number(r.usedCount),
      isAvailable: true,
    }));
  },
};

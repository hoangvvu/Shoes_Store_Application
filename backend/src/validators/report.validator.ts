import { z } from 'zod';

export const dateRangeQuery = z.object({
  from: z.string({ required_error: 'Vui lòng chọn ngày bắt đầu' }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'from phải là YYYY-MM-DD'),
  to: z.string({ required_error: 'Vui lòng chọn ngày kết thúc' }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'to phải là YYYY-MM-DD'),
  format: z.enum(['json', 'xlsx']).optional(),
});

export const revenueQuery = dateRangeQuery.extend({
  groupBy: z.enum(['day', 'month']).default('day'),
});

export const topProductsQuery = dateRangeQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(10).optional(),
  by: z.enum(['quantity', 'revenue']).default('quantity').optional(),
});

export const stockReportQuery = z.object({
  threshold: z.coerce.number().int().min(0).default(5).optional(),
  staleDays: z.coerce.number().int().min(1).default(30).optional(),
  format: z.enum(['json', 'xlsx']).optional(),
});

export const topCustomersQuery = dateRangeQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(10).optional(),
});

export const locationReportQuery = dateRangeQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});

const optionalDateStr = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải theo định dạng YYYY-MM-DD').optional(),
);

export const yearQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).default(new Date().getFullYear()).optional(),
  quarter: z.coerce.number().int().min(1).max(4).optional(),
  from: optionalDateStr,
  to: optionalDateStr,
  format: z.enum(['json', 'xlsx']).optional(),
});

export const financialMatrixQuery = z.object({
  mode: z.enum(['year', 'quarter', 'month', 'range', '3years']).default('year').optional(),
  year: z.coerce.number().int().min(2000).max(2100).default(new Date().getFullYear()).optional(),
  quarter: z.coerce.number().int().min(1).max(4).default(1).optional(),
  month: z.coerce.number().int().min(1).max(12).default(new Date().getMonth() + 1).optional(),
  from: optionalDateStr,
  to: optionalDateStr,
  format: z.enum(['json', 'xlsx']).optional(),
});

export type DateRangeQuery = z.infer<typeof dateRangeQuery>;
export type RevenueQuery = z.infer<typeof revenueQuery>;
export type TopProductsQuery = z.infer<typeof topProductsQuery>;
export type StockReportQuery = z.infer<typeof stockReportQuery>;
export type TopCustomersQuery = z.infer<typeof topCustomersQuery>;
export type LocationReportQuery = z.infer<typeof locationReportQuery>;
export type YearQuery = z.infer<typeof yearQuery>;
export type FinancialMatrixQuery = z.infer<typeof financialMatrixQuery>;

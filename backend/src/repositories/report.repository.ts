import { query, sql, type Executor } from '../config/database';
import type {
  RevenuePointRow,
  TopProductRow,
  OrdersReportRow,
  StockAlertRow,
  InventoryMovementRow,
  TopCustomerRow,
  EmployeeSalesRow,
  ReturnRateRow,
  LocationReportRow,
  FinancialFilterMode,
  FinancialMatrixReport,
  EmployeeMatrixRow,
  CustomerMatrixReport,
  ProductMatrixRow,
} from '../types/report.types';

export type {
  RevenuePointRow,
  TopProductRow,
  OrdersReportRow,
  StockAlertRow,
  InventoryMovementRow,
  TopCustomerRow,
  EmployeeSalesRow,
  ReturnRateRow,
  LocationReportRow,
  FinancialFilterMode,
  FinancialMatrixReport,
  EmployeeMatrixRow,
  CustomerMatrixReport,
  ProductMatrixRow,
} from '../types/report.types';

const CUSTOMER_NAME = `LTRIM(RTRIM(CONCAT(c.last_name, N' ', c.first_name)))`;
const EMPLOYEE_NAME = `LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name)))`;

export interface FinancialQueryInput {
  mode?: FinancialFilterMode;
  year?: number;
  quarter?: number;
  month?: number;
  from?: string;
  to?: string;
}

export const reportRepository = {
  async getRevenue(
    from: string,
    to: string,
    groupBy: 'day' | 'month',
    exec?: Executor,
  ): Promise<RevenuePointRow[]> {
    const fmt = groupBy === 'month' ? 'yyyy-MM' : 'yyyy-MM-dd';
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const invoiceRes = await query<{ period: string; orders: number; grossRevenue: number }>(
      `SELECT
         FORMAT(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt) AS period,
         COUNT(*) AS orders,
         ISNULL(SUM(i.amount_payable), 0) AS grossRevenue
       FROM invoices i
       WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
         AND i.invoice_date >= @from AND i.invoice_date <= @to
       GROUP BY FORMAT(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt)
       ORDER BY period ASC`,
      {
        fmt: [sql.VarChar(10), fmt],
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    const refundRes = await query<{ period: string; refunded: number }>(
      `SELECT
         FORMAT(r.completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt) AS period,
         ISNULL(SUM(r.amount), 0) AS refunded
       FROM refunds r
       WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
         AND r.completed_at >= @from AND r.completed_at <= @to
       GROUP BY FORMAT(r.completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt)`,
      {
        fmt: [sql.VarChar(10), fmt],
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    const refundMap = new Map(refundRes.recordset.map((r) => [r.period, Number(r.refunded)]));
    const allPeriods = new Set([
      ...invoiceRes.recordset.map((r) => r.period),
      ...refundRes.recordset.map((r) => r.period),
    ]);

    // Khi nhóm theo ngày trong khoảng <= 31 ngày (vd: 7 ngày gần nhất), luôn điền đủ từng ngày (kể cả ngày 0 đ)
    if (groupBy === 'day') {
      const start = new Date(`${from}T00:00:00.000Z`);
      const end = new Date(`${to}T00:00:00.000Z`);
      const spanDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
      if (spanDays >= 1 && spanDays <= 31) {
        for (let i = 0; i < spanDays; i++) {
          const cur = new Date(start.getTime() + i * 86400000);
          allPeriods.add(cur.toISOString().slice(0, 10));
        }
      }
    }

    const sortedPeriods = Array.from(allPeriods).sort();
    const invMap = new Map(invoiceRes.recordset.map((r) => [r.period, r]));

    return sortedPeriods.map((period) => {
      const inv = invMap.get(period);
      const orders = inv ? Number(inv.orders) : 0;
      const grossRevenue = inv ? Number(inv.grossRevenue) : 0;
      const refunded = refundMap.get(period) ?? 0;
      return {
        period,
        orders,
        grossRevenue,
        refunded,
        netRevenue: grossRevenue - refunded,
      };
    });
  },

  async getTopProducts(
    from: string,
    to: string,
    limit = 10,
    by: 'quantity' | 'revenue' = 'quantity',
    exec?: Executor,
  ): Promise<TopProductRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);
    const orderBy = by === 'revenue' ? 'revenue DESC' : 'quantity DESC';

    const r = await query<TopProductRow>(
      `SELECT TOP (@limit)
         p.product_id AS productId,
         p.product_name AS productName,
         p.image_url AS imageUrl,
         ISNULL(SUM(d.quantity), 0) AS quantity,
         ISNULL(SUM(d.line_total), 0) AS revenue
       FROM invoice_details d
       JOIN invoices i ON i.invoice_id = d.invoice_id
       JOIN product_variants v ON v.variant_id = d.variant_id
       JOIN products p ON p.product_id = v.product_id
       WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
         AND i.invoice_date >= @from AND i.invoice_date <= @to
       GROUP BY p.product_id, p.product_name, p.image_url
       ORDER BY ${orderBy}`,
      {
        limit: [sql.Int, limit],
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    return r.recordset.map((row) => ({
      ...row,
      quantity: Number(row.quantity),
      revenue: Number(row.revenue),
    }));
  },

  async getOrdersReport(from: string, to: string, exec?: Executor): Promise<OrdersReportRow> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const statusRes = await query<{ status: string; count: number }>(
      `SELECT order_status AS status, COUNT(*) AS count
       FROM invoices
       WHERE is_deleted = 0
         AND invoice_date >= @from AND invoice_date <= @to
       GROUP BY order_status`,
      {
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    const overdueRes = await query<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM invoices
       WHERE order_status = 'PENDING' AND is_deleted = 0
         AND invoice_date < DATEADD(HOUR, -24, SYSUTCDATETIME())`,
      {},
      exec,
    );

    return {
      byStatus: statusRes.recordset.map((s) => ({ status: s.status, count: Number(s.count) })),
      overduePending: Number(overdueRes.recordset[0]?.count ?? 0),
    };
  },

  async getStockReport(
    threshold = 5,
    staleDays = 30,
    exec?: Executor,
  ): Promise<{ lowStock: StockAlertRow[]; staleStock: StockAlertRow[] }> {
    const lowRes = await query<StockAlertRow>(
      `SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
              s.size_label AS sizeLabel, c.color_name AS colorName,
              v.stock_quantity AS stockQuantity,
              (SELECT MAX(created_at) FROM inventory_transactions WHERE variant_id = v.variant_id) AS lastMovementAt
       FROM product_variants v
       JOIN products p ON p.product_id = v.product_id
       JOIN sizes s ON s.size_id = v.size_id
       JOIN colors c ON c.color_id = v.color_id
       WHERE v.is_deleted = 0 AND p.is_deleted = 0
         AND v.stock_quantity <= @threshold
       ORDER BY v.stock_quantity ASC`,
      { threshold: [sql.Int, threshold] },
      exec,
    );

    const staleRes = await query<StockAlertRow>(
      `SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
              s.size_label AS sizeLabel, c.color_name AS colorName,
              v.stock_quantity AS stockQuantity,
              m.lastMovementAt
       FROM product_variants v
       JOIN products p ON p.product_id = v.product_id
       JOIN sizes s ON s.size_id = v.size_id
       JOIN colors c ON c.color_id = v.color_id
       OUTER APPLY (
         SELECT MAX(created_at) AS lastMovementAt
         FROM inventory_transactions WHERE variant_id = v.variant_id
       ) m
       WHERE v.is_deleted = 0 AND p.is_deleted = 0
         AND v.stock_quantity > 0
         AND (m.lastMovementAt IS NULL OR m.lastMovementAt < DATEADD(DAY, -@staleDays, SYSUTCDATETIME()))
       ORDER BY m.lastMovementAt ASC, v.stock_quantity DESC`,
      { staleDays: [sql.Int, staleDays] },
      exec,
    );

    const mapStock = (r: StockAlertRow) => ({
      ...r,
      stockQuantity: Number(r.stockQuantity),
      lastMovementAt: r.lastMovementAt,
    });

    return {
      lowStock: lowRes.recordset.map(mapStock),
      staleStock: staleRes.recordset.map(mapStock),
    };
  },

  async getInventoryMovement(
    from: string,
    to: string,
    exec?: Executor,
  ): Promise<InventoryMovementRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const r = await query<InventoryMovementRow>(
      `SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
              s.size_label AS sizeLabel, c.color_name AS colorName,
              ISNULL(SUM(CASE WHEN it.created_at < @from THEN it.quantity_change ELSE 0 END), 0) AS openingStock,
              ISNULL(SUM(CASE WHEN it.created_at >= @from AND it.created_at <= @to AND it.quantity_change > 0 THEN it.quantity_change ELSE 0 END), 0) AS imported,
              ISNULL(SUM(CASE WHEN it.created_at >= @from AND it.created_at <= @to AND it.quantity_change < 0 THEN -it.quantity_change ELSE 0 END), 0) AS exported,
              ISNULL(SUM(CASE WHEN it.created_at <= @to THEN it.quantity_change ELSE 0 END), 0) AS closingStock
       FROM product_variants v
       JOIN products p ON p.product_id = v.product_id
       JOIN sizes s ON s.size_id = v.size_id
       JOIN colors c ON c.color_id = v.color_id
       LEFT JOIN inventory_transactions it ON it.variant_id = v.variant_id
       WHERE v.is_deleted = 0 AND p.is_deleted = 0
       GROUP BY v.variant_id, v.sku, p.product_name, s.size_label, c.color_name
       ORDER BY v.variant_id ASC`,
      {
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    return r.recordset.map((row) => ({
      ...row,
      openingStock: Number(row.openingStock),
      imported: Number(row.imported),
      exported: Number(row.exported),
      closingStock: Number(row.closingStock),
    }));
  },

  async getTopCustomers(
    from: string,
    to: string,
    limit = 10,
    exec?: Executor,
  ): Promise<TopCustomerRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const r = await query<TopCustomerRow>(
      `SELECT TOP (@limit)
         c.customer_id AS customerId,
         ${CUSTOMER_NAME} AS fullName,
         c.phone,
         COUNT(i.invoice_id) AS orders,
         ISNULL(SUM(i.amount_payable), 0) AS totalPurchased
       FROM customers c
       JOIN invoices i ON i.customer_id = c.customer_id
       WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
         AND i.invoice_date >= @from AND i.invoice_date <= @to
       GROUP BY c.customer_id, c.last_name, c.first_name, c.phone
       ORDER BY totalPurchased DESC`,
      {
        limit: [sql.Int, limit],
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    return r.recordset.map((row) => ({
      ...row,
      orders: Number(row.orders),
      totalPurchased: Number(row.totalPurchased),
    }));
  },

  async getEmployeeSales(
    from: string,
    to: string,
    exec?: Executor,
  ): Promise<EmployeeSalesRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const r = await query<EmployeeSalesRow>(
      `SELECT
         e.employee_id AS employeeId,
         ${EMPLOYEE_NAME} AS fullName,
         COUNT(i.invoice_id) AS orders,
         ISNULL(SUM(i.amount_payable), 0) AS revenue
       FROM employees e
       JOIN invoices i ON i.employee_id = e.employee_id
       WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
         AND i.invoice_date >= @from AND i.invoice_date <= @to
       GROUP BY e.employee_id, e.last_name, e.first_name
       ORDER BY revenue DESC`,
      {
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    return r.recordset.map((row) => ({
      ...row,
      orders: Number(row.orders),
      revenue: Number(row.revenue),
    }));
  },

  async getReturns(
    from: string,
    to: string,
    exec?: Executor,
  ): Promise<ReturnRateRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);

    const r = await query<ReturnRateRow>(
      `SELECT
         p.product_id AS productId,
         p.product_name AS productName,
         ISNULL(s.soldQuantity, 0) AS soldQuantity,
         ISNULL(r.returnedQuantity, 0) AS returnedQuantity,
         ISNULL(r.returnedValue, 0) AS returnedValue
       FROM products p
       OUTER APPLY (
         SELECT SUM(d.quantity) AS soldQuantity
         FROM invoice_details d
         JOIN invoices i ON i.invoice_id = d.invoice_id
         JOIN product_variants v ON v.variant_id = d.variant_id
         WHERE v.product_id = p.product_id AND i.order_status = 'DELIVERED' AND i.is_deleted = 0
           AND i.invoice_date >= @from AND i.invoice_date <= @to
       ) s
       OUTER APPLY (
         SELECT SUM(ri.quantity) AS returnedQuantity,
                SUM(ri.quantity * d.sale_price) AS returnedValue
         FROM return_items ri
         JOIN [returns] ret ON ret.return_id = ri.return_id
         JOIN product_variants v ON v.variant_id = ri.variant_id
         JOIN invoice_details d ON d.invoice_id = ret.invoice_id AND d.variant_id = ri.variant_id
         WHERE v.product_id = p.product_id AND ret.status = 'RECEIVED' AND ret.is_deleted = 0
           AND ret.requested_at >= @from AND ret.requested_at <= @to
       ) r
       WHERE p.is_deleted = 0 AND (s.soldQuantity > 0 OR r.returnedQuantity > 0)
       ORDER BY returnedQuantity DESC, soldQuantity DESC`,
      {
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
      },
      exec,
    );

    return r.recordset.map((row) => {
      const soldQuantity = Number(row.soldQuantity);
      const returnedQuantity = Number(row.returnedQuantity);
      const returnedValue = Number(row.returnedValue);
      const ratePercent = soldQuantity > 0 ? Math.round((returnedQuantity / soldQuantity) * 1000) / 10 : 0;
      return {
        ...row,
        soldQuantity,
        returnedQuantity,
        returnedValue,
        ratePercent,
      };
    });
  },

  /** 1. Thống kê theo địa điểm (Tỉnh/Thành phố mua hàng nhiều nhất, kèm chi tiết 3 năm) */
  async getLocationReport(
    from: string,
    to: string,
    limit = 50,
    exec?: Executor,
  ): Promise<LocationReportRow[]> {
    const fromDate = new Date(`${from}T00:00:00.000Z`);
    const toDate = new Date(`${to}T23:59:59.999Z`);
    const endYear = Number(to.slice(0, 4)) || new Date().getFullYear();
    const [y1, y2, y3] = [endYear - 2, endYear - 1, endYear];

    const r = await query<{
      province: string;
      orders: number;
      revenue: number;
      val1: number;
      val2: number;
      val3: number;
    }>(
      `SELECT TOP (@limit)
         loc.province,
         COUNT(DISTINCT i.invoice_id) AS orders,
         ISNULL(SUM(i.amount_payable), 0) AS revenue,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y1 THEN i.amount_payable ELSE 0 END), 0) AS val1,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y2 THEN i.amount_payable ELSE 0 END), 0) AS val2,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y3 THEN i.amount_payable ELSE 0 END), 0) AS val3
       FROM invoices i
       LEFT JOIN customer_addresses ca ON ca.address_id = i.shipping_address_id
       OUTER APPLY (
         SELECT TOP 1 ca2.province
         FROM customer_addresses ca2
         WHERE ca2.customer_id = i.customer_id AND ca2.is_deleted = 0
         ORDER BY ca2.is_default DESC, ca2.address_id ASC
       ) defAddr
       CROSS APPLY (
         SELECT COALESCE(
           NULLIF(LTRIM(RTRIM(ca.province)), ''),
           NULLIF(LTRIM(RTRIM(defAddr.province)), ''),
           N'Mua trực tiếp tại quầy'
         ) AS province
       ) loc
       WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
         AND i.invoice_date >= @from AND i.invoice_date <= @to
       GROUP BY loc.province
       ORDER BY revenue DESC`,
      {
        limit: [sql.Int, limit],
        from: [sql.DateTime2, fromDate],
        to: [sql.DateTime2, toDate],
        y1: [sql.Int, y1],
        y2: [sql.Int, y2],
        y3: [sql.Int, y3],
      },
      exec,
    );

    const rows = r.recordset.map((row) => ({
      province: row.province,
      orders: Number(row.orders),
      revenue: Number(row.revenue),
      years: {
        [String(y1)]: Number(row.val1),
        [String(y2)]: Number(row.val2),
        [String(y3)]: Number(row.val3),
      },
    }));

    const totalRev = rows.reduce((s, x) => s + x.revenue, 0);
    return rows.map((x) => ({
      ...x,
      percentage: totalRev > 0 ? Math.round((x.revenue / totalRev) * 1000) / 10 : 0,
    }));
  },

  /**
   * 2. Tổng tiền hóa đơn (Thu - Chi - Lợi nhuận) linh hoạt theo:
   * - year: Năm (Q1, Q2, Q3, Q4)
   * - quarter: Quý trong năm (3 tháng trong quý)
   * - month: Tháng trong năm (4 tuần trong tháng)
   * - range: Từ ngày a -> ngày b (chia theo ngày hoặc tháng tùy độ rộng khoảng ngày)
   */
  async getFinancialMatrix(input: number | FinancialQueryInput, exec?: Executor): Promise<FinancialMatrixReport> {
    const opts: FinancialQueryInput = typeof input === 'number' ? { mode: 'year', year: input } : input;
    const mode: FinancialFilterMode = opts.mode || 'year';
    const year = opts.year || new Date().getFullYear();

    const buildRows = (revValues: number[], expValues: number[]) => {
      const revTotal = revValues.reduce((s, v) => s + v, 0);
      const expTotal = expValues.reduce((s, v) => s + v, 0);
      const profValues = revValues.map((v, idx) => v - (expValues[idx] ?? 0));
      return [
        {
          label: 'Tổng thu',
          q1: revValues[0] ?? 0,
          q2: revValues[1] ?? 0,
          q3: revValues[2] ?? 0,
          q4: revValues[3] ?? 0,
          values: revValues,
          total: revTotal,
        },
        {
          label: 'Tổng chi',
          q1: expValues[0] ?? 0,
          q2: expValues[1] ?? 0,
          q3: expValues[2] ?? 0,
          q4: expValues[3] ?? 0,
          values: expValues,
          total: expTotal,
        },
        {
          label: 'Lợi nhuận',
          q1: profValues[0] ?? 0,
          q2: profValues[1] ?? 0,
          q3: profValues[2] ?? 0,
          q4: profValues[3] ?? 0,
          values: profValues,
          total: revTotal - expTotal,
        },
      ];
    };

    if (mode === '3years') {
      const years = [year - 2, year - 1, year];
      const [y1, y2, y3] = years;

      const [revRes, refRes, expRes] = await Promise.all([
        query<{ y: number; val: number }>(
          `SELECT YEAR(i.invoice_date) AS y, ISNULL(SUM(i.amount_payable), 0) AS val
           FROM invoices i
           WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
             AND YEAR(i.invoice_date) IN (@y1, @y2, @y3)
           GROUP BY YEAR(i.invoice_date)`,
          { y1: [sql.Int, y1], y2: [sql.Int, y2], y3: [sql.Int, y3] },
          exec,
        ),
        query<{ y: number; val: number }>(
          `SELECT YEAR(r.completed_at) AS y, ISNULL(SUM(r.amount), 0) AS val
           FROM refunds r
           WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
             AND YEAR(r.completed_at) IN (@y1, @y2, @y3)
           GROUP BY YEAR(r.completed_at)`,
          { y1: [sql.Int, y1], y2: [sql.Int, y2], y3: [sql.Int, y3] },
          exec,
        ),
        query<{ y: number; val: number }>(
          `SELECT YEAR(pr.receipt_date) AS y, ISNULL(SUM(pr.total_amount), 0) AS val
           FROM purchase_receipts pr
           WHERE pr.is_deleted = 0
             AND YEAR(pr.receipt_date) IN (@y1, @y2, @y3)
           GROUP BY YEAR(pr.receipt_date)`,
          { y1: [sql.Int, y1], y2: [sql.Int, y2], y3: [sql.Int, y3] },
          exec,
        ),
      ]);

      const revMap = new Map(revRes.recordset.map((r) => [r.y, Number(r.val)]));
      const refMap = new Map(refRes.recordset.map((r) => [r.y, Number(r.val)]));
      const expMap = new Map(expRes.recordset.map((r) => [r.y, Number(r.val)]));

      const revValues = years.map((y) => (revMap.get(y) ?? 0) - (refMap.get(y) ?? 0));
      const expValues = years.map((y) => expMap.get(y) ?? 0);

      return {
        mode,
        year,
        periodTitle: `3 năm (${y1}–${y3})`,
        columns: years.map((y) => `Năm ${y}`),
        rows: buildRows(revValues, expValues),
      };
    }

    if (mode === 'quarter') {
      const qNum = Math.min(4, Math.max(1, Number(opts.quarter) || 1));
      const startMonth = (qNum - 1) * 3 + 1;
      const months = [startMonth, startMonth + 1, startMonth + 2];

      const [revRes, refRes, expRes] = await Promise.all([
        query<{ m: number; val: number }>(
          `SELECT MONTH(i.invoice_date) AS m, ISNULL(SUM(i.amount_payable), 0) AS val
           FROM invoices i
           WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
             AND YEAR(i.invoice_date) = @year AND DATEPART(QUARTER, i.invoice_date) = @q
           GROUP BY MONTH(i.invoice_date)`,
          { year: [sql.Int, year], q: [sql.Int, qNum] },
          exec,
        ),
        query<{ m: number; val: number }>(
          `SELECT MONTH(r.completed_at) AS m, ISNULL(SUM(r.amount), 0) AS val
           FROM refunds r
           WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
             AND YEAR(r.completed_at) = @year AND DATEPART(QUARTER, r.completed_at) = @q
           GROUP BY MONTH(r.completed_at)`,
          { year: [sql.Int, year], q: [sql.Int, qNum] },
          exec,
        ),
        query<{ m: number; val: number }>(
          `SELECT MONTH(pr.receipt_date) AS m, ISNULL(SUM(pr.total_amount), 0) AS val
           FROM purchase_receipts pr
           WHERE pr.is_deleted = 0
             AND YEAR(pr.receipt_date) = @year AND DATEPART(QUARTER, pr.receipt_date) = @q
           GROUP BY MONTH(pr.receipt_date)`,
          { year: [sql.Int, year], q: [sql.Int, qNum] },
          exec,
        ),
      ]);

      const revMap = new Map(revRes.recordset.map((r) => [r.m, Number(r.val)]));
      const refMap = new Map(refRes.recordset.map((r) => [r.m, Number(r.val)]));
      const expMap = new Map(expRes.recordset.map((r) => [r.m, Number(r.val)]));

      const revValues = months.map((m) => (revMap.get(m) ?? 0) - (refMap.get(m) ?? 0));
      const expValues = months.map((m) => expMap.get(m) ?? 0);

      return {
        mode,
        year,
        periodTitle: `Quý ${qNum} / ${year}`,
        columns: months.map((m) => `Tháng ${m}/${year}`),
        rows: buildRows(revValues, expValues),
      };
    }

    if (mode === 'month') {
      const mNum = Math.min(12, Math.max(1, Number(opts.month) || 1));
      const weekBucketExpr = (col: string) =>
        `CASE WHEN DAY(${col}) <= 7 THEN 1 WHEN DAY(${col}) <= 14 THEN 2 WHEN DAY(${col}) <= 21 THEN 3 ELSE 4 END`;

      const [revRes, refRes, expRes] = await Promise.all([
        query<{ w: number; val: number }>(
          `SELECT ${weekBucketExpr('i.invoice_date')} AS w, ISNULL(SUM(i.amount_payable), 0) AS val
           FROM invoices i
           WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
             AND YEAR(i.invoice_date) = @year AND MONTH(i.invoice_date) = @m
           GROUP BY ${weekBucketExpr('i.invoice_date')}`,
          { year: [sql.Int, year], m: [sql.Int, mNum] },
          exec,
        ),
        query<{ w: number; val: number }>(
          `SELECT ${weekBucketExpr('r.completed_at')} AS w, ISNULL(SUM(r.amount), 0) AS val
           FROM refunds r
           WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
             AND YEAR(r.completed_at) = @year AND MONTH(r.completed_at) = @m
           GROUP BY ${weekBucketExpr('r.completed_at')}`,
          { year: [sql.Int, year], m: [sql.Int, mNum] },
          exec,
        ),
        query<{ w: number; val: number }>(
          `SELECT ${weekBucketExpr('pr.receipt_date')} AS w, ISNULL(SUM(pr.total_amount), 0) AS val
           FROM purchase_receipts pr
           WHERE pr.is_deleted = 0
             AND YEAR(pr.receipt_date) = @year AND MONTH(pr.receipt_date) = @m
           GROUP BY ${weekBucketExpr('pr.receipt_date')}`,
          { year: [sql.Int, year], m: [sql.Int, mNum] },
          exec,
        ),
      ]);

      const revMap = new Map(revRes.recordset.map((r) => [r.w, Number(r.val)]));
      const refMap = new Map(refRes.recordset.map((r) => [r.w, Number(r.val)]));
      const expMap = new Map(expRes.recordset.map((r) => [r.w, Number(r.val)]));

      const weeks = [1, 2, 3, 4];
      const revValues = weeks.map((w) => (revMap.get(w) ?? 0) - (refMap.get(w) ?? 0));
      const expValues = weeks.map((w) => expMap.get(w) ?? 0);

      return {
        mode,
        year,
        periodTitle: `Tháng ${mNum}/${year}`,
        columns: ['Tuần 1 (01–07)', 'Tuần 2 (08–14)', 'Tuần 3 (15–21)', 'Tuần 4 (22–cuối)'],
        rows: buildRows(revValues, expValues),
      };
    }

    if (mode === 'range' && opts.from && opts.to) {
      const fromDate = new Date(`${opts.from}T00:00:00.000Z`);
      const toDate = new Date(`${opts.to}T23:59:59.999Z`);
      const diffDays = Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1);
      const fmt = diffDays <= 14 ? 'yyyy-MM-dd' : 'yyyy-MM';

      const [revRes, refRes, expRes] = await Promise.all([
        query<{ p: string; val: number }>(
          `SELECT FORMAT(i.invoice_date, @fmt) AS p, ISNULL(SUM(i.amount_payable), 0) AS val
           FROM invoices i
           WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
             AND i.invoice_date >= @from AND i.invoice_date <= @to
           GROUP BY FORMAT(i.invoice_date, @fmt)`,
          { fmt: [sql.VarChar(10), fmt], from: [sql.DateTime2, fromDate], to: [sql.DateTime2, toDate] },
          exec,
        ),
        query<{ p: string; val: number }>(
          `SELECT FORMAT(r.completed_at, @fmt) AS p, ISNULL(SUM(r.amount), 0) AS val
           FROM refunds r
           WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
             AND r.completed_at >= @from AND r.completed_at <= @to
           GROUP BY FORMAT(r.completed_at, @fmt)`,
          { fmt: [sql.VarChar(10), fmt], from: [sql.DateTime2, fromDate], to: [sql.DateTime2, toDate] },
          exec,
        ),
        query<{ p: string; val: number }>(
          `SELECT FORMAT(pr.receipt_date, @fmt) AS p, ISNULL(SUM(pr.total_amount), 0) AS val
           FROM purchase_receipts pr
           WHERE pr.is_deleted = 0
             AND pr.receipt_date >= @from AND pr.receipt_date <= @to
           GROUP BY FORMAT(pr.receipt_date, @fmt)`,
          { fmt: [sql.VarChar(10), fmt], from: [sql.DateTime2, fromDate], to: [sql.DateTime2, toDate] },
          exec,
        ),
      ]);

      const periodSet = new Set([
        ...revRes.recordset.map((r) => r.p),
        ...refRes.recordset.map((r) => r.p),
        ...expRes.recordset.map((r) => r.p),
      ]);

      // Điền đủ toàn bộ các tháng/ngày liên tiếp trong khoảng [from, to] để 3, 6, 9 tháng luôn đủ cột
      if (fmt === 'yyyy-MM') {
        let curY = fromDate.getUTCFullYear();
        let curM = fromDate.getUTCMonth() + 1;
        const endY = toDate.getUTCFullYear();
        const endM = toDate.getUTCMonth() + 1;
        let guard = 0;
        while ((curY < endY || (curY === endY && curM <= endM)) && guard < 36) {
          periodSet.add(`${curY}-${String(curM).padStart(2, '0')}`);
          curM += 1;
          if (curM > 12) {
            curM = 1;
            curY += 1;
          }
          guard += 1;
        }
      } else if (diffDays <= 14) {
        for (let i = 0; i < diffDays; i++) {
          const d = new Date(fromDate.getTime() + i * 86400000);
          periodSet.add(d.toISOString().slice(0, 10));
        }
      }

      const periods = Array.from(periodSet).sort();

      const finalPeriods = periods.length > 0 ? periods : [ `${opts.from} → ${opts.to}` ];
      const revMap = new Map(revRes.recordset.map((r) => [r.p, Number(r.val)]));
      const refMap = new Map(refRes.recordset.map((r) => [r.p, Number(r.val)]));
      const expMap = new Map(expRes.recordset.map((r) => [r.p, Number(r.val)]));

      const revValues = finalPeriods.map((p) => (revMap.get(p) ?? 0) - (refMap.get(p) ?? 0));
      const expValues = finalPeriods.map((p) => expMap.get(p) ?? 0);

      return {
        mode,
        year,
        periodTitle: `${opts.from} → ${opts.to}`,
        columns: finalPeriods.map((p) =>
          p.length === 7 ? `Tháng ${p.slice(5)}/${p.slice(0, 4)}` : p.length === 10 ? `${p.slice(8, 10)}/${p.slice(5, 7)}` : p,
        ),
        rows: buildRows(revValues, expValues),
      };
    }

    // Mặc định mode = 'year' (Q1, Q2, Q3, Q4)
    const [revRes, refRes, expRes] = await Promise.all([
      query<{ q: number; revenue: number }>(
        `SELECT DATEPART(QUARTER, i.invoice_date) AS q, ISNULL(SUM(i.amount_payable), 0) AS revenue
         FROM invoices i
         WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND YEAR(i.invoice_date) = @year
         GROUP BY DATEPART(QUARTER, i.invoice_date)`,
        { year: [sql.Int, year] },
        exec,
      ),
      query<{ q: number; refunded: number }>(
        `SELECT DATEPART(QUARTER, r.completed_at) AS q, ISNULL(SUM(r.amount), 0) AS refunded
         FROM refunds r
         WHERE r.status = 'SUCCESS' AND r.is_deleted = 0 AND YEAR(r.completed_at) = @year
         GROUP BY DATEPART(QUARTER, r.completed_at)`,
        { year: [sql.Int, year] },
        exec,
      ),
      query<{ q: number; expense: number }>(
        `SELECT DATEPART(QUARTER, pr.receipt_date) AS q, ISNULL(SUM(pr.total_amount), 0) AS expense
         FROM purchase_receipts pr
         WHERE pr.is_deleted = 0 AND YEAR(pr.receipt_date) = @year
         GROUP BY DATEPART(QUARTER, pr.receipt_date)`,
        { year: [sql.Int, year] },
        exec,
      ),
    ]);

    const revMap: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    revRes.recordset.forEach((r) => {
      revMap[r.q] = Number(r.revenue);
    });
    refRes.recordset.forEach((r) => {
      revMap[r.q] = (revMap[r.q] ?? 0) - Number(r.refunded);
    });

    const expMap: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    expRes.recordset.forEach((r) => {
      expMap[r.q] = Number(r.expense);
    });

    return {
      mode: 'year',
      year,
      periodTitle: `Năm ${year}`,
      columns: ['Quý 1 (Q1)', 'Quý 2 (Q2)', 'Quý 3 (Q3)', 'Quý 4 (Q4)'],
      rows: buildRows([revMap[1], revMap[2], revMap[3], revMap[4]], [expMap[1], expMap[2], expMap[3], expMap[4]]),
    };
  },

  /** 3. Tổng tiền hóa đơn theo nhân viên & năm/quý hoặc khoảng [from, to] (kèm chi tiết 3 năm) */
  async getEmployeeSalesMatrix(
    year: number,
    from?: string,
    to?: string,
    exec?: Executor,
  ): Promise<EmployeeMatrixRow[]> {
    const useRange = Boolean(from && to);
    const [y1, y2, y3] = [year - 2, year - 1, year];
    const dateCond = useRange
      ? `AND i.invoice_date >= @from AND i.invoice_date <= @to`
      : `AND YEAR(i.invoice_date) = @year`;

    const r = await query<{
      employeeId: number;
      fullName: string;
      q1: number;
      q2: number;
      q3: number;
      q4: number;
      val1: number;
      val2: number;
      val3: number;
      total: number;
    }>(
      `SELECT TOP 50
         e.employee_id AS employeeId,
         ${EMPLOYEE_NAME} AS fullName,
         ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 1 THEN i.amount_payable ELSE 0 END), 0) AS q1,
         ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 2 THEN i.amount_payable ELSE 0 END), 0) AS q2,
         ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 3 THEN i.amount_payable ELSE 0 END), 0) AS q3,
         ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 4 THEN i.amount_payable ELSE 0 END), 0) AS q4,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y1 THEN i.amount_payable ELSE 0 END), 0) AS val1,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y2 THEN i.amount_payable ELSE 0 END), 0) AS val2,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y3 THEN i.amount_payable ELSE 0 END), 0) AS val3,
         ISNULL(SUM(i.amount_payable), 0) AS total
       FROM employees e
       LEFT JOIN invoices i
         ON i.employee_id = e.employee_id
         AND i.order_status = 'DELIVERED'
         AND i.is_deleted = 0
         ${dateCond}
       WHERE e.is_deleted = 0
       GROUP BY e.employee_id, e.last_name, e.first_name
       HAVING SUM(i.amount_payable) > 0 OR e.employee_id <= 15
       ORDER BY total DESC, e.employee_id ASC`,
      useRange
        ? {
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
            from: [sql.DateTime2, new Date(`${from}T00:00:00.000Z`)],
            to: [sql.DateTime2, new Date(`${to}T23:59:59.999Z`)],
          }
        : {
            year: [sql.Int, year],
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
          },
      exec,
    );

    return r.recordset.map((row) => ({
      employeeId: row.employeeId,
      fullName: row.fullName,
      q1: Number(row.q1),
      q2: Number(row.q2),
      q3: Number(row.q3),
      q4: Number(row.q4),
      years: {
        [String(y1)]: Number(row.val1),
        [String(y2)]: Number(row.val2),
        [String(y3)]: Number(row.val3),
      },
      total: Number(row.total),
    }));
  },

  /** 4. Tổng tiền hóa đơn theo khách hàng & 3 năm liên tiếp hoặc khoảng [from, to] */
  async getCustomerSalesMatrix(
    year: number,
    from?: string,
    to?: string,
    exec?: Executor,
  ): Promise<CustomerMatrixReport> {
    const years = [year - 2, year - 1, year];
    const [y1, y2, y3] = years;
    const useRange = Boolean(from && to);
    const dateCond = useRange
      ? `AND i.invoice_date >= @from AND i.invoice_date <= @to`
      : `AND YEAR(i.invoice_date) IN (@y1, @y2, @y3)`;

    const r = await query<{
      customerId: number;
      fullName: string;
      phone: string | null;
      val1: number;
      val2: number;
      val3: number;
      total: number;
    }>(
      `SELECT TOP 50
         c.customer_id AS customerId,
         ${CUSTOMER_NAME} AS fullName,
         c.phone,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y1 THEN i.amount_payable ELSE 0 END), 0) AS val1,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y2 THEN i.amount_payable ELSE 0 END), 0) AS val2,
         ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y3 THEN i.amount_payable ELSE 0 END), 0) AS val3,
         ISNULL(SUM(i.amount_payable), 0) AS total
       FROM customers c
       LEFT JOIN invoices i
         ON i.customer_id = c.customer_id
         AND i.order_status = 'DELIVERED'
         AND i.is_deleted = 0
         ${dateCond}
       WHERE c.is_deleted = 0
       GROUP BY c.customer_id, c.last_name, c.first_name, c.phone
       HAVING SUM(i.amount_payable) > 0
       ORDER BY total DESC, c.customer_id ASC`,
      useRange
        ? {
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
            from: [sql.DateTime2, new Date(`${from}T00:00:00.000Z`)],
            to: [sql.DateTime2, new Date(`${to}T23:59:59.999Z`)],
          }
        : {
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
          },
      exec,
    );

    return {
      years,
      rows: r.recordset.map((row) => ({
        customerId: row.customerId,
        fullName: row.fullName,
        phone: row.phone,
        years: {
          [String(y1)]: Number(row.val1),
          [String(y2)]: Number(row.val2),
          [String(y3)]: Number(row.val3),
        },
        total: Number(row.total),
      })),
    };
  },

  /** 5. Tổng tiền hóa đơn theo sản phẩm & quý hoặc khoảng [from, to] (kèm chi tiết 3 năm) */
  async getProductSalesMatrix(
    year: number,
    from?: string,
    to?: string,
    exec?: Executor,
  ): Promise<ProductMatrixRow[]> {
    const useRange = Boolean(from && to);
    const [y1, y2, y3] = [year - 2, year - 1, year];
    const dateCond = useRange
      ? `AND i.invoice_date >= @from AND i.invoice_date <= @to`
      : `AND YEAR(i.invoice_date) = @year`;

    const r = await query<{
      productId: number;
      productName: string;
      imageUrl: string | null;
      q1: number;
      q2: number;
      q3: number;
      q4: number;
      val1: number;
      val2: number;
      val3: number;
      total: number;
    }>(
      `SELECT TOP 100
         p.product_id AS productId,
         p.product_name AS productName,
         p.image_url AS imageUrl,
         ISNULL(sales.q1, 0) AS q1,
         ISNULL(sales.q2, 0) AS q2,
         ISNULL(sales.q3, 0) AS q3,
         ISNULL(sales.q4, 0) AS q4,
         ISNULL(sales.val1, 0) AS val1,
         ISNULL(sales.val2, 0) AS val2,
         ISNULL(sales.val3, 0) AS val3,
         ISNULL(sales.total, 0) AS total
       FROM products p
       OUTER APPLY (
         SELECT
           SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 1 THEN d.line_total ELSE 0 END) AS q1,
           SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 2 THEN d.line_total ELSE 0 END) AS q2,
           SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 3 THEN d.line_total ELSE 0 END) AS q3,
           SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 4 THEN d.line_total ELSE 0 END) AS q4,
           SUM(CASE WHEN YEAR(i.invoice_date) = @y1 THEN d.line_total ELSE 0 END) AS val1,
           SUM(CASE WHEN YEAR(i.invoice_date) = @y2 THEN d.line_total ELSE 0 END) AS val2,
           SUM(CASE WHEN YEAR(i.invoice_date) = @y3 THEN d.line_total ELSE 0 END) AS val3,
           SUM(d.line_total) AS total
         FROM product_variants v
         JOIN invoice_details d ON d.variant_id = v.variant_id
         JOIN invoices i ON i.invoice_id = d.invoice_id
         WHERE v.product_id = p.product_id
           AND i.order_status = 'DELIVERED'
           AND i.is_deleted = 0
           ${dateCond}
       ) sales
       WHERE p.is_deleted = 0 AND (sales.total > 0 OR p.is_active = 1)
       ORDER BY total DESC, p.product_id DESC`,
      useRange
        ? {
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
            from: [sql.DateTime2, new Date(`${from}T00:00:00.000Z`)],
            to: [sql.DateTime2, new Date(`${to}T23:59:59.999Z`)],
          }
        : {
            year: [sql.Int, year],
            y1: [sql.Int, y1],
            y2: [sql.Int, y2],
            y3: [sql.Int, y3],
          },
      exec,
    );

    return r.recordset.map((row) => ({
      productId: row.productId,
      productName: row.productName,
      imageUrl: row.imageUrl,
      q1: Number(row.q1),
      q2: Number(row.q2),
      q3: Number(row.q3),
      q4: Number(row.q4),
      years: {
        [String(y1)]: Number(row.val1),
        [String(y2)]: Number(row.val2),
        [String(y3)]: Number(row.val3),
      },
      total: Number(row.total),
    }));
  },
};

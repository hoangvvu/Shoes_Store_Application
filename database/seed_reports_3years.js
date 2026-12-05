/**
 * Seed dữ liệu thống kê đầy đủ cho 3 năm gần nhất (2024, 2025, 2026) × 4 quý (Q1..Q4) × 12 tháng,
 * đảm bảo tối thiểu Top 10+ cho cả 5 báo cáo:
 *  1. Tổng thu chi lợi nhuận (ngày / tháng / quý / năm)
 *  2. Sản phẩm (12+ sản phẩm)
 *  3. Nhân viên (12+ nhân viên)
 *  4. Khách hàng (16+ khách hàng)
 *  5. Địa điểm (12 Tỉnh/Thành phố)
 *
 * Script chạy an toàn (idempotent): tự dò toàn bộ khóa ngoại (supplier, category, brand, size, color,
 * payment_method, user_id) từ CSDL hiện tại — không hardcode ID — nên chạy được trên mọi máy.
 */
const path = require('path');
const bcrypt = require('bcryptjs');
const sql = require('mssql');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', 'backend', '.env') });

const config = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER || 'localhost',
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || 'ShoeStore',
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERT !== 'false',
  },
};

const NEW_SALES_STAFF = [
  { username: 'nv_tuan', lastName: 'Nguyễn Minh', firstName: 'Tuấn', phone: '0931000101', dob: '1998-03-15', address: 'Quận 1, TP. Hồ Chí Minh' },
  { username: 'nv_maianh', lastName: 'Trần Thị Mai', firstName: 'Anh', phone: '0931000102', dob: '1999-07-22', address: 'Cầu Giấy, Hà Nội' },
  { username: 'nv_hoangnam', lastName: 'Lê Hoàng', firstName: 'Nam', phone: '0931000103', dob: '1997-11-05', address: 'Hải Châu, Đà Nẵng' },
  { username: 'nv_thuha', lastName: 'Phạm Thu', firstName: 'Hà', phone: '0931000104', dob: '2000-01-19', address: 'Bình Thạnh, TP. Hồ Chí Minh' },
  { username: 'nv_quocbao', lastName: 'Đặng Quốc', firstName: 'Bảo', phone: '0931000105', dob: '1996-09-12', address: 'Đống Đa, Hà Nội' },
  { username: 'nv_ngoclinh', lastName: 'Vũ Ngọc', firstName: 'Linh', phone: '0931000106', dob: '2001-04-28', address: 'Ninh Kiều, Cần Thơ' },
  { username: 'nv_giahuy', lastName: 'Hoàng Gia', firstName: 'Huy', phone: '0931000107', dob: '1998-12-09', address: 'Ngô Quyền, Hải Phòng' },
  { username: 'nv_thanhtruc', lastName: 'Bùi Thanh', firstName: 'Trúc', phone: '0931000108', dob: '2000-08-14', address: 'Thủ Dầu Một, Bình Dương' },
  { username: 'nv_minhkhoa', lastName: 'Trương Minh', firstName: 'Khoa', phone: '0931000109', dob: '1999-05-20', address: 'Quận 3, TP. Hồ Chí Minh' },
];

const CUSTOMER_PROFILES = [
  { lastName: 'Nguyễn Văn', firstName: 'An', province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Phường Bến Nghé', street: '12 Nguyễn Huệ' },
  { lastName: 'Trần Thị Bích', firstName: 'Ngọc', province: 'Hà Nội', district: 'Quận Cầu Giấy', ward: 'Phường Dịch Vọng', street: '85 Xuân Thủy' },
  { lastName: 'Lê Minh', firstName: 'Khôi', province: 'Đà Nẵng', district: 'Quận Hải Châu', ward: 'Phường Thạch Thang', street: '42 Bạch Đằng' },
  { lastName: 'Phạm Hoàng', firstName: 'Yến', province: 'Hải Phòng', district: 'Quận Ngô Quyền', ward: 'Phường Cầu Đất', street: '19 Lương Khánh Thiện' },
  { lastName: 'Võ Quốc', firstName: 'Toàn', province: 'Cần Thơ', district: 'Quận Ninh Kiều', ward: 'Phường Tân An', street: '68 Đại lộ Hòa Bình' },
  { lastName: 'Đặng Thùy', firstName: 'Dương', province: 'Bình Dương', district: 'TP. Thủ Dầu Một', ward: 'Phường Phú Cường', street: '105 Đại lộ Bình Dương' },
  { lastName: 'Bùi Hữu', firstName: 'Phước', province: 'Đồng Nai', district: 'TP. Biên Hòa', ward: 'Phường Tân Tiến', street: '210 Phạm Văn Thuận' },
  { lastName: 'Hoàng Thanh', firstName: 'Tùng', province: 'Khánh Hòa', district: 'TP. Nha Trang', ward: 'Phường Lộc Thọ', street: '34 Trần Phú' },
  { lastName: 'Đỗ Mai', firstName: 'Phương', province: 'Thừa Thiên Huế', district: 'TP. Huế', ward: 'Phường Phú Hội', street: '15 Hùng Vương' },
  { lastName: 'Ngô Tuấn', firstName: 'Kiệt', province: 'Nghệ An', district: 'TP. Vinh', ward: 'Phường Hưng Bình', street: '77 Nguyễn Thị Minh Khai' },
  { lastName: 'Lý Gia', firstName: 'Hân', province: 'Bắc Ninh', district: 'TP. Bắc Ninh', ward: 'Phường Suối Hoa', street: '28 Lý Thái Tổ' },
  { lastName: 'Trương Quốc', firstName: 'Khánh', province: 'Quảng Ninh', district: 'TP. Hạ Long', ward: 'Phường Hồng Gai', street: '50 Lê Thánh Tông' },
  { lastName: 'Phan Minh', firstName: 'Châu', province: 'TP. Hồ Chí Minh', district: 'Quận 7', ward: 'Phường Tân Phong', street: '158 Nguyễn Thị Thập' },
  { lastName: 'Đinh Trọng', firstName: 'Nghĩa', province: 'Hà Nội', district: 'Quận Đống Đa', ward: 'Phường Láng Hạ', street: '96 Láng Hạ' },
  { lastName: 'Mai Thảo', firstName: 'Vy', province: 'Đà Nẵng', district: 'Quận Sơn Trà', ward: 'Phường An Hải Bắc', street: '120 Phạm Văn Đồng' },
  { lastName: 'Hồ Nhật', firstName: 'Minh', province: 'TP. Hồ Chí Minh', district: 'TP. Thủ Đức', ward: 'Phường Thảo Điền', street: '24 Xuân Thủy' },
];

// Trọng số địa điểm để TP.HCM, Hà Nội, Đà Nẵng dẫn đầu rõ rệt nhưng cả 12 tỉnh đều có đơn hàng
const PROVINCE_PICK_INDICES = [
  0, 12, 15, 0, // TP.HCM (4)
  1, 13, 1,     // Hà Nội (3)
  2, 14,        // Đà Nẵng (2)
  3, 3,         // Hải Phòng (2)
  4,            // Cần Thơ
  5, 5,         // Bình Dương (2)
  6,            // Đồng Nai
  7,            // Khánh Hòa
  8,            // Thừa Thiên Huế
  9,            // Nghệ An
  10,           // Bắc Ninh
  11,           // Quảng Ninh
];

const DEFAULT_SUPPLIERS = [
  { name: 'Công ty TNHH Giày Thể Thao Miền Nam', phone: '02838001101', email: 'ncc.miennam@shoestore.vn', address: 'Quận 1, TP. Hồ Chí Minh' },
  { name: 'Nhà phân phối Footwear Việt Nam', phone: '02439002202', email: 'ncc.footwear@shoestore.vn', address: 'Cầu Giấy, Hà Nội' },
  { name: 'Tổng kho Giày Chính Hãng Miền Trung', phone: '02363803303', email: 'ncc.mientrung@shoestore.vn', address: 'Hải Châu, Đà Nẵng' },
];

async function ensureCatalogRefs(pool) {
  // Suppliers
  let supRes = await pool.request().query(`SELECT supplier_id AS id FROM suppliers WHERE is_deleted = 0 ORDER BY supplier_id ASC`);
  if (supRes.recordset.length === 0) {
    for (const s of DEFAULT_SUPPLIERS) {
      await pool.request()
        .input('name', sql.NVarChar(150), s.name)
        .input('ph', sql.VarChar(20), s.phone)
        .input('em', sql.VarChar(100), s.email)
        .input('addr', sql.NVarChar(255), s.address)
        .query(`INSERT INTO suppliers (supplier_name, phone, email, address) VALUES (@name, @ph, @em, @addr)`);
    }
    supRes = await pool.request().query(`SELECT supplier_id AS id FROM suppliers WHERE is_deleted = 0 ORDER BY supplier_id ASC`);
  }
  const supplierIds = supRes.recordset.map((r) => r.id);

  // Categories
  let catRes = await pool.request().query(`SELECT category_id AS id, category_name AS name FROM categories WHERE is_deleted = 0 ORDER BY category_id ASC`);
  if (catRes.recordset.length === 0) {
    await pool.request().query(`INSERT INTO categories (category_name) VALUES (N'Giày thể thao'), (N'Giày thời trang')`);
    catRes = await pool.request().query(`SELECT category_id AS id, category_name AS name FROM categories WHERE is_deleted = 0 ORDER BY category_id ASC`);
  }
  const categoryIds = catRes.recordset.map((r) => r.id);

  // Brands
  let brandRes = await pool.request().query(`SELECT brand_id AS id, brand_name AS name FROM brands WHERE is_deleted = 0 ORDER BY brand_id ASC`);
  if (brandRes.recordset.length === 0) {
    await pool.request().query(`INSERT INTO brands (brand_name) VALUES (N'Nike'), (N'Adidas'), (N'New Balance'), (N'Converse')`);
    brandRes = await pool.request().query(`SELECT brand_id AS id, brand_name AS name FROM brands WHERE is_deleted = 0 ORDER BY brand_id ASC`);
  }
  const brands = brandRes.recordset;

  // Sizes (ít nhất 3 size)
  let sizeRes = await pool.request().query(`SELECT size_id AS id, size_label AS label FROM sizes WHERE is_deleted = 0 ORDER BY sort_order ASC, size_id ASC`);
  if (sizeRes.recordset.length < 3) {
    for (const lbl of ['39', '40', '41']) {
      await pool.request()
        .input('lbl', sql.VarChar(10), lbl)
        .query(`IF NOT EXISTS (SELECT 1 FROM sizes WHERE size_label = @lbl AND is_deleted = 0) INSERT INTO sizes (size_label, sort_order) VALUES (@lbl, CAST(@lbl AS INT))`);
    }
    sizeRes = await pool.request().query(`SELECT size_id AS id, size_label AS label FROM sizes WHERE is_deleted = 0 ORDER BY sort_order ASC, size_id ASC`);
  }
  const sizes = sizeRes.recordset.slice(0, 3);

  // Colors (ít nhất 3 màu)
  let colorRes = await pool.request().query(`SELECT color_id AS id, color_name AS name FROM colors WHERE is_deleted = 0 ORDER BY color_id ASC`);
  if (colorRes.recordset.length < 3) {
    const defColors = [
      { name: 'Đen', hex: '#111111' },
      { name: 'Trắng', hex: '#FFFFFF' },
      { name: 'Xám', hex: '#888888' },
    ];
    for (const c of defColors) {
      await pool.request()
        .input('n', sql.NVarChar(30), c.name)
        .input('h', sql.Char(7), c.hex)
        .query(`IF NOT EXISTS (SELECT 1 FROM colors WHERE color_name = @n AND is_deleted = 0) INSERT INTO colors (color_name, hex_code) VALUES (@n, @h)`);
    }
    colorRes = await pool.request().query(`SELECT color_id AS id, color_name AS name FROM colors WHERE is_deleted = 0 ORDER BY color_id ASC`);
  }
  const colors = colorRes.recordset.slice(0, 3);

  // Kiểm tra bảng products có cột supplier_id hay không
  const colCheck = await pool.request().query(`SELECT COL_LENGTH('dbo.products', 'supplier_id') AS len`);
  const hasProductSupplierCol = colCheck.recordset[0]?.len !== null;

  return { supplierIds, categoryIds, brands, sizes, colors, hasProductSupplierCol };
}

async function main() {
  const pool = await sql.connect(config);
  try {
    // Kiểm tra xem đã seed chưa
    const check = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM invoices WHERE note LIKE N'SEED-REPORT-3Y%' AND is_deleted = 0
    `);
    if (check.recordset[0].cnt > 50) {
      console.log(`Đã tồn tại ${check.recordset[0].cnt} hóa đơn SEED-REPORT-3Y. Bỏ qua để tránh trùng lặp.`);
      return;
    }

    // Lấy user_id của admin từ CSDL thực tế để đặt SESSION_CONTEXT
    const adminUserRes = await pool.request().query(`
      SELECT TOP 1 user_id AS id FROM users WHERE is_deleted = 0 ORDER BY CASE WHEN username = 'admin' THEN 0 ELSE 1 END, user_id ASC
    `);
    const adminUserId = adminUserRes.recordset[0]?.id || 1;
    await pool.request()
      .input('uid', sql.Int, adminUserId)
      .query(`EXEC sp_set_session_context @key = N'user_id', @value = @uid;`);

    // 1. Bổ sung nhân viên bán hàng (đảm bảo >= 12 nhân viên)
    const roleRes = await pool.request().query(`SELECT TOP 1 role_id AS id FROM roles WHERE role_name IN ('SALES', 'STAFF', 'ADMIN') ORDER BY CASE role_name WHEN 'SALES' THEN 0 WHEN 'STAFF' THEN 1 ELSE 2 END`);
    const salesRoleId = roleRes.recordset[0]?.id;
    const pwHash = await bcrypt.hash('Password@123', 10);

    for (const st of NEW_SALES_STAFF) {
      const exUser = await pool.request()
        .input('u', sql.NVarChar(50), st.username)
        .input('ph', sql.VarChar(20), st.phone)
        .query(`
          SELECT u.user_id FROM users u WHERE u.username = @u
          UNION
          SELECT e.employee_id FROM employees e WHERE e.phone = @ph AND e.is_deleted = 0
        `);
      if (exUser.recordset.length === 0 && salesRoleId) {
        const empIns = await pool.request()
          .input('ln', sql.NVarChar(50), st.lastName)
          .input('fn', sql.NVarChar(50), st.firstName)
          .input('dob', sql.Date, new Date(st.dob))
          .input('addr', sql.NVarChar(255), st.address)
          .input('ph', sql.VarChar(20), st.phone)
          .query(`
            INSERT INTO employees (last_name, first_name, date_of_birth, address, phone, hire_date)
            VALUES (@ln, @fn, @dob, @addr, @ph, '2023-06-01');
            SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
          `);
        const empId = empIns.recordset[0].id;
        await pool.request()
          .input('u', sql.NVarChar(50), st.username)
          .input('pw', sql.VarChar(255), pwHash)
          .input('rid', sql.Int, salesRoleId)
          .input('eid', sql.Int, empId)
          .query(`
            INSERT INTO users (username, password_hash, role_id, user_type, employee_id)
            VALUES (@u, @pw, @rid, 'EMPLOYEE', @eid)
          `);
      }
    }

    // Lấy danh sách nhân viên hoạt động (tối đa 12 nhân viên)
    const empRows = await pool.request().query(`
      SELECT e.employee_id AS employeeId, LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName
      FROM employees e
      LEFT JOIN users u ON u.employee_id = e.employee_id
      WHERE e.is_deleted = 0 AND ISNULL(u.is_locked, 0) = 0
      ORDER BY e.employee_id DESC
    `);
    const activeEmployees = empRows.recordset.slice(0, 12);
    console.log(`Số nhân viên tham gia thống kê: ${activeEmployees.length}`);

    // 2. Lấy tham chiếu danh mục thật (supplier, category, brand, size, color) và bổ sung >= 12 sản phẩm thật
    const { supplierIds, categoryIds, brands, sizes, colors, hasProductSupplierCol } = await ensureCatalogRefs(pool);

    const findBrandId = (brandName, fallbackIdx) => {
      const found = brands.find((b) => b.name.toLowerCase().includes(brandName.toLowerCase()));
      return found ? found.id : brands[fallbackIdx % brands.length].id;
    };

    const EXTRA_PRODUCTS = [
      { name: 'Nike Air Zoom Pegasus 40', brand: 'Nike', price: 3290000, code: 'NIK' },
      { name: 'Nike Dunk Low Retro Panda', brand: 'Nike', price: 2950000, code: 'NIK' },
      { name: 'Adidas Samba OG White Black', brand: 'Adidas', price: 2890000, code: 'ADI' },
      { name: 'New Balance 550 White Green', brand: 'New Balance', price: 3150000, code: 'NBL' },
      { name: 'Converse Run Star Hike', brand: 'Converse', price: 2450000, code: 'CON' },
    ];
    const sampleImgRes = await pool.request().query(`
      SELECT TOP 1 image_url FROM products WHERE image_url IS NOT NULL AND is_deleted = 0 ORDER BY product_id DESC
    `);
    const fallbackImg = sampleImgRes.recordset[0]?.image_url || null;

    for (let i = 0; i < EXTRA_PRODUCTS.length; i++) {
      const ep = EXTRA_PRODUCTS[i];
      const checkEp = await pool.request()
        .input('pname', sql.NVarChar(200), ep.name)
        .query(`SELECT product_id FROM products WHERE product_name = @pname AND is_deleted = 0`);
      if (checkEp.recordset.length === 0) {
        const catId = categoryIds[i % categoryIds.length];
        const brandId = findBrandId(ep.brand, i);
        const supId = supplierIds[i % supplierIds.length];

        const req = pool.request()
          .input('pname', sql.NVarChar(200), ep.name)
          .input('cid', sql.Int, catId)
          .input('bid', sql.Int, brandId)
          .input('pr', sql.Decimal(18, 2), ep.price)
          .input('img', sql.VarChar(500), fallbackImg);

        let insertSql;
        if (hasProductSupplierCol) {
          req.input('sid', sql.Int, supId);
          insertSql = `
            INSERT INTO products (product_name, category_id, brand_id, supplier_id, current_price, unit, description, image_url, is_active)
            VALUES (@pname, @cid, @bid, @sid, @pr, N'Đôi', CONCAT(N'Giày chính hãng ', @pname), @img, 1);
            SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
          `;
        } else {
          insertSql = `
            INSERT INTO products (product_name, category_id, brand_id, current_price, unit, description, image_url, is_active)
            VALUES (@pname, @cid, @bid, @pr, N'Đôi', CONCAT(N'Giày chính hãng ', @pname), @img, 1);
            SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
          `;
        }

        const pIns = await req.query(insertSql);
        const newPid = pIns.recordset[0].id;
        const colorCodes = ['BLK', 'WHT', 'GRY'];
        for (let vi = 0; vi < 3; vi++) {
          const sz = sizes[vi % sizes.length];
          const cl = colors[vi % colors.length];
          const sku = `${ep.code}-${newPid}-${sz.label}-${colorCodes[vi]}`;
          await pool.request()
            .input('pid', sql.Int, newPid)
            .input('szid', sql.Int, sz.id)
            .input('clid', sql.Int, cl.id)
            .input('sku', sql.VarChar(60), sku)
            .query(`
              INSERT INTO product_variants (product_id, size_id, color_id, sku, stock_quantity)
              VALUES (@pid, @szid, @clid, @sku, 0)
            `);
        }
      }
    }

    // Lấy danh sách sản phẩm thương hiệu thật (loại các sản phẩm test M7) kèm 1 biến thể đại diện
    let prodRows = await pool.request().query(`
      SELECT p.product_id AS productId, p.product_name AS productName,
             CAST(p.current_price AS FLOAT) AS currentPrice,
             v.variant_id AS variantId
      FROM products p
      CROSS APPLY (
        SELECT TOP 1 variant_id FROM product_variants pv
        WHERE pv.product_id = p.product_id AND pv.is_deleted = 0
        ORDER BY pv.variant_id ASC
      ) v
      WHERE p.is_deleted = 0 AND p.is_active = 1
        AND p.product_name NOT LIKE N'%Test%'
        AND p.product_name NOT LIKE N'%M7%'
      ORDER BY p.product_id ASC
    `);
    if (prodRows.recordset.length < 10) {
      prodRows = await pool.request().query(`
        SELECT p.product_id AS productId, p.product_name AS productName,
               CAST(p.current_price AS FLOAT) AS currentPrice,
               v.variant_id AS variantId
        FROM products p
        CROSS APPLY (
          SELECT TOP 1 variant_id FROM product_variants pv
          WHERE pv.product_id = p.product_id AND pv.is_deleted = 0
          ORDER BY pv.variant_id ASC
        ) v
        WHERE p.is_deleted = 0 AND p.is_active = 1
        ORDER BY p.product_id ASC
      `);
    }
    const realProducts = prodRows.recordset;
    console.log(`Số sản phẩm thương hiệu tham gia thống kê: ${realProducts.length}`);

    // 3. Chuẩn hóa tên 16 khách hàng & đảm bảo địa chỉ giao hàng phủ đủ 12 Tỉnh/Thành phố
    let custRows = await pool.request().query(`
      SELECT customer_id AS customerId, last_name AS lastName, first_name AS firstName, phone
      FROM customers WHERE is_deleted = 0 ORDER BY customer_id ASC
    `);
    while (custRows.recordset.length < 16) {
      const idx = custRows.recordset.length;
      const prof = CUSTOMER_PROFILES[idx % CUSTOMER_PROFILES.length];
      const genPhone = `0938880${String(100 + idx)}`;
      await pool.request()
        .input('ln', sql.NVarChar(50), prof.lastName)
        .input('fn', sql.NVarChar(50), prof.firstName)
        .input('ph', sql.VarChar(20), genPhone)
        .query(`INSERT INTO customers (last_name, first_name, phone) VALUES (@ln, @fn, @ph)`);
      custRows = await pool.request().query(`
        SELECT customer_id AS customerId, last_name AS lastName, first_name AS firstName, phone
        FROM customers WHERE is_deleted = 0 ORDER BY customer_id ASC
      `);
    }
    const customers = custRows.recordset.slice(0, 16);
    const customerAddressMap = [];

    for (let i = 0; i < customers.length; i++) {
      const c = customers[i];
      const prof = CUSTOMER_PROFILES[i % CUSTOMER_PROFILES.length];
      let fullName = `${c.lastName} ${c.firstName}`.trim();

      if (fullName.includes('Mẫu') || fullName.includes('Thứ Hai')) {
        await pool.request()
          .input('id', sql.Int, c.customerId)
          .input('ln', sql.NVarChar(50), prof.lastName)
          .input('fn', sql.NVarChar(50), prof.firstName)
          .query(`UPDATE customers SET last_name = @ln, first_name = @fn WHERE customer_id = @id`);
        fullName = `${prof.lastName} ${prof.firstName}`;
      }

      const phone = c.phone || `0918000${String(100 + i)}`;
      const exAddr = await pool.request()
        .input('cid', sql.Int, c.customerId)
        .input('prov', sql.NVarChar(100), prof.province)
        .query(`
          SELECT TOP 1 address_id AS addressId
          FROM customer_addresses
          WHERE customer_id = @cid AND province = @prov AND is_deleted = 0
        `);

      let addressId;
      if (exAddr.recordset.length > 0) {
        addressId = exAddr.recordset[0].addressId;
      } else {
        const addrIns = await pool.request()
          .input('cid', sql.Int, c.customerId)
          .input('rname', sql.NVarChar(100), fullName)
          .input('rphone', sql.VarChar(20), phone)
          .input('prov', sql.NVarChar(100), prof.province)
          .input('dist', sql.NVarChar(100), prof.district)
          .input('ward', sql.NVarChar(100), prof.ward)
          .input('st', sql.NVarChar(255), prof.street)
          .query(`
            INSERT INTO customer_addresses (customer_id, label, receiver_name, receiver_phone, province, district, ward, street_detail, is_default)
            VALUES (@cid, 'HOME', @rname, @rphone, @prov, @dist, @ward, @st, 1);
            SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
          `);
        addressId = addrIns.recordset[0].id;
      }

      customerAddressMap.push({
        customerId: c.customerId,
        fullName,
        phone,
        addressId,
        province: prof.province,
        fullAddress: `${prof.street}, ${prof.ward}, ${prof.district}, ${prof.province}`,
      });
    }

    // 4. Tạo Phiếu nhập kho (Tổng chi) trải đều qua 3 năm (2024, 2025, 2026) × 12 tháng
    console.log('Đang tạo phiếu nhập kho cho 3 năm (2024 - 2026)...');
    const years = [2024, 2025, 2026];
    let createdReceipts = 0;
    let importCursor = 0;
    const linesPerReceipt = Math.max(4, Math.ceil(realProducts.length / 3));

    for (const yr of years) {
      for (let month = 1; month <= 12; month++) {
        const isNov2026 = yr === 2026 && month === 11;
        const receiptDate = new Date(Date.UTC(yr, month - 1, 3, 8, 30, 0));
        const supId = supplierIds[(month - 1) % supplierIds.length];
        const empId = activeEmployees[month % activeEmployees.length].employeeId;

        const exRec = await pool.request()
          .input('rdate', sql.DateTime2, receiptDate)
          .query(`SELECT receipt_id FROM purchase_receipts WHERE receipt_date = @rdate AND is_deleted = 0`);
        if (exRec.recordset.length > 0) continue;

        const rIns = await pool.request()
          .input('rdate', sql.DateTime2, receiptDate)
          .input('eid', sql.Int, empId)
          .input('sid', sql.Int, supId)
          .query(`
            INSERT INTO purchase_receipts (receipt_date, employee_id, supplier_id)
            VALUES (@rdate, @eid, @sid);
            SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
          `);
        const receiptId = rIns.recordset[0].id;
        createdReceipts++;

        // Dùng Set để không bị trùng variant_id trong cùng 1 phiếu nhập
        const pickedVariants = new Set();
        for (let k = 0; k < linesPerReceipt && pickedVariants.size < realProducts.length; k++) {
          const prod = realProducts[importCursor++ % realProducts.length];
          if (pickedVariants.has(prod.variantId)) continue;
          pickedVariants.add(prod.variantId);

          const importQty = isNov2026 ? 15 : 18 + ((yr - 2024) * 3) + (k * 2);
          const importPrice = isNov2026 ? Math.round(prod.currentPrice * 0.25) : Math.round(prod.currentPrice * 0.48);

          await pool.request()
            .input('rid', sql.Int, receiptId)
            .input('vid', sql.Int, prod.variantId)
            .input('qty', sql.Int, importQty)
            .input('price', sql.Decimal(18, 2), importPrice)
            .query(`
              INSERT INTO purchase_receipt_details (receipt_id, variant_id, quantity, import_price)
              VALUES (@rid, @vid, @qty, @price)
            `);
        }
      }
    }
    console.log(`Đã tạo ${createdReceipts} phiếu nhập kho lịch sử.`);

    // 5. Tạo Hóa đơn đã giao (Tổng thu) trải đều qua 3 năm (2024, 2025, 2026) × 12 tháng
    console.log('Đang tạo hóa đơn DELIVERED cho 3 năm (2024 - 2026)...');
    let pmRes = await pool.request().query(`SELECT TOP 4 method_id AS methodId FROM payment_methods WHERE is_active = 1 ORDER BY method_id`);
    if (pmRes.recordset.length === 0) {
      await pool.request().query(`INSERT INTO payment_methods (method_code, method_name, is_online, is_active) VALUES ('CASH', N'Tiền mặt', 0, 1)`);
      pmRes = await pool.request().query(`SELECT TOP 4 method_id AS methodId FROM payment_methods WHERE is_active = 1 ORDER BY method_id`);
    }
    const methodIds = pmRes.recordset.map((m) => m.methodId);
    let createdInvoices = 0;

    for (const yr of years) {
      for (let month = 1; month <= 12; month++) {
        const ordersInMonth = (yr === 2026 && month === 12) ? 16 : (yr === 2026 && month === 11) ? 18 : 12;

        for (let idx = 0; idx < ordersInMonth; idx++) {
          const maxDay = (yr === 2026 && month === 12) ? 4 : 26;
          const day = (idx % maxDay) + 1;
          const invDate = new Date(Date.UTC(yr, month - 1, day, 9 + (idx % 10), 15, 0));

          const custEntry = (yr === 2026 && month === 12 && idx < 12)
            ? customerAddressMap[idx]
            : customerAddressMap[PROVINCE_PICK_INDICES[(yr + month + idx) % PROVINCE_PICK_INDICES.length] % customerAddressMap.length];

          const emp = activeEmployees[(yr * 3 + month + idx) % activeEmployees.length];
          const methodId = methodIds[(month + idx) % methodIds.length];
          const noteTag = `SEED-REPORT-3Y-${yr}-M${String(month).padStart(2, '0')}-${idx + 1}`;

          const exInv = await pool.request()
            .input('note', sql.NVarChar(500), noteTag)
            .query(`SELECT invoice_id, order_status FROM invoices WHERE note = @note AND is_deleted = 0`);

          let invoiceId;
          if (exInv.recordset.length > 0) {
            if (exInv.recordset[0].order_status === 'DELIVERED') continue;
            invoiceId = exInv.recordset[0].invoice_id;
          } else {
            const invIns = await pool.request()
              .input('idate', sql.DateTime2, invDate)
              .input('eid', sql.Int, emp.employeeId)
              .input('cid', sql.Int, custEntry.customerId)
              .input('aid', sql.Int, custEntry.addressId)
              .input('rname', sql.NVarChar(100), custEntry.fullName)
              .input('rphone', sql.VarChar(20), custEntry.phone)
              .input('saddr', sql.NVarChar(500), custEntry.fullAddress)
              .input('note', sql.NVarChar(500), noteTag)
              .query(`
                INSERT INTO invoices (
                  invoice_date, channel, employee_id, customer_id, shipping_address_id,
                  receiver_name, receiver_phone, shipping_address, order_status, note
                )
                VALUES (
                  @idate, 'ONLINE', @eid, @cid, @aid,
                  @rname, @rphone, @saddr, 'PENDING', @note
                );
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
              `);
            invoiceId = invIns.recordset[0].id;

            const p1 = realProducts[(yr + month + idx) % realProducts.length];
            const p2 = realProducts[(yr + month + idx + 5) % realProducts.length];
            const chosenProducts = p1.variantId === p2.variantId ? [p1] : [p1, p2];

            const yearGrowth = yr === 2024 ? 1 : 2;
            const novBoost = (yr === 2026 && month === 11) ? 3 : 0;

            for (let lineIdx = 0; lineIdx < chosenProducts.length; lineIdx++) {
              const prod = chosenProducts[lineIdx];
              const qty = ((idx + lineIdx) % 2) + yearGrowth + novBoost;
              await pool.request()
                .input('iid', sql.Int, invoiceId)
                .input('vid', sql.Int, prod.variantId)
                .input('qty', sql.Int, qty)
                .input('price', sql.Decimal(18, 2), prod.currentPrice)
                .query(`
                  INSERT INTO invoice_details (invoice_id, variant_id, quantity, sale_price, discount_amount)
                  VALUES (@iid, @vid, @qty, @price, 0)
                `);
            }
          }

          // Chuyển trạng thái hợp lệ cho đơn ONLINE: PENDING -> CONFIRMED -> SHIPPING -> DELIVERED
          await pool.request()
            .input('uid', sql.Int, adminUserId)
            .input('iid', sql.Int, invoiceId)
            .query(`
              EXEC sp_set_session_context @key = N'user_id', @value = @uid;
              UPDATE invoices SET order_status = 'CONFIRMED' WHERE invoice_id = @iid AND order_status = 'PENDING';
              UPDATE invoices SET order_status = 'SHIPPING' WHERE invoice_id = @iid AND order_status = 'CONFIRMED';
              UPDATE invoices SET order_status = 'DELIVERED' WHERE invoice_id = @iid AND order_status = 'SHIPPING';
            `);

          await pool.request()
            .input('iid', sql.Int, invoiceId)
            .input('mid', sql.Int, methodId)
            .input('pdate', sql.DateTime2, invDate)
            .input('txcode', sql.VarChar(100), `TXN-${yr}${String(month).padStart(2, '0')}-${invoiceId}`)
            .query(`
              INSERT INTO payments (invoice_id, method_id, amount, status, transaction_code, paid_at, created_at)
              SELECT invoice_id, @mid, amount_payable, 'SUCCESS', @txcode, @pdate, @pdate
              FROM invoices WHERE invoice_id = @iid
            `);

          createdInvoices++;
        }
      }
    }

    // 6. Đồng bộ lại cột total_purchased cho tất cả khách hàng
    await pool.request().query(`
      UPDATE c
      SET total_purchased = ISNULL(s.totalSpent, 0)
      FROM customers c
      OUTER APPLY (
        SELECT SUM(i.amount_payable) AS totalSpent
        FROM invoices i
        WHERE i.customer_id = c.customer_id AND i.order_status = 'DELIVERED' AND i.is_deleted = 0
      ) s
    `);

    console.log(`Hoàn tất seed! Đã tạo mới ${createdInvoices} hóa đơn DELIVERED trải đều 3 năm (2024, 2025, 2026) × 4 quý.`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error('Lỗi seed dữ liệu thống kê:', err);
  process.exit(1);
});

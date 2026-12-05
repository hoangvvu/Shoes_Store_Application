/**
 * database/seed.js – dữ liệu mẫu để TEST M1, M2, M4, M7, M8, M9 (thanh toán) và M14 (đánh giá, yêu thích).
 *
 * Cách chạy:   cd database && npm i && npm run seed
 * Tùy chọn:    npm run seed -- --reset-passwords   (đặt lại mật khẩu các tài khoản mẫu)
 *
 * Yêu cầu: đã chạy shoestore_schema.sql và migrations/001_roles_sales_warehouse.sql.
 * An toàn chạy lại nhiều lần (idempotent). Chỉ dùng cho môi trường phát triển.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', 'backend', '.env') }); // dùng chung cấu hình backend
const sql = require('mssql');
const bcrypt = require('bcryptjs');

const BCRYPT_COST = 12; // trùng backend/src/constants/auth.constant.ts
const resetPasswords = process.argv.includes('--reset-passwords');

/**
 * Mỗi tài khoản gắn với một tình huống test M1.
 * kind: 'EMPLOYEE' | 'CUSTOMER'
 */

const ACCOUNTS = [
  {
    username: 'admin',
    password: 'Admin@12345',
    role: 'ADMIN',
    kind: 'EMPLOYEE',
    lastName: 'Quản Trị',
    firstName: 'Viên',
    phone: '0901000001',
    note: 'Đăng nhập web → layout Admin',
  },
  {
    username: 'sales01',
    password: 'Sales@12345',
    role: 'SALES',
    kind: 'EMPLOYEE',
    lastName: 'Nhân Viên',
    firstName: 'Bán Hàng',
    phone: '0901000002',
    note: 'Web → layout Bán hàng; KHÔNG thấy lương',
  },
  {
    username: 'warehouse01',
    password: 'Kho@12345',
    role: 'WAREHOUSE',
    kind: 'EMPLOYEE',
    lastName: 'Nhân Viên',
    firstName: 'Kho',
    phone: '0901000003',
    note: 'Web → layout Kho; KHÔNG thấy lương',
  },
  {
    username: 'sales_locked',
    password: 'Sales@12345',
    role: 'SALES',
    kind: 'EMPLOYEE',
    lastName: 'NV',
    firstName: 'Bị Khóa',
    phone: '0901000004',
    locked: true,
    note: 'Đăng nhập phải báo "Sai tên đăng nhập hoặc mật khẩu" (tài khoản bị khóa)',
  },
  {
    username: 'khach01',
    password: 'Khach@12345',
    role: 'CUSTOMER',
    kind: 'CUSTOMER',
    lastName: 'Khách Hàng',
    firstName: 'Mẫu',
    phone: '0900000001',
    note: 'Đăng nhập mobile; thử đổi hồ sơ/mật khẩu',
  },
  {
    username: 'khach02',
    password: 'Khach@12345',
    role: 'CUSTOMER',
    kind: 'CUSTOMER',
    lastName: 'Khách Hàng',
    firstName: 'Thứ Hai',
    phone: '0900000002',
    note: 'Thử sửa SĐT thành 0900000001 → 409 PHONE_TAKEN',
  },
  {
    username: 'khach_locked',
    password: 'Khach@12345',
    role: 'CUSTOMER',
    kind: 'CUSTOMER',
    lastName: 'Khách',
    firstName: 'Bị Khóa',
    phone: '0900000003',
    locked: true,
    note: 'Đăng nhập mobile phải bị từ chối (tài khoản khóa)',
  },
  {
    username: 'khach_cu',
    password: 'Khach@12345',
    role: 'CUSTOMER',
    kind: 'CUSTOMER',
    lastName: 'Khách',
    firstName: 'Đã Xóa Mềm',
    phone: '0900000004',
    deleted: true,
    note: 'Đã xóa mềm: không đăng nhập được; đăng ký lại username "khach_cu" + SĐT 0900000004 phải thành công',
  },
];


const config = {
  server: process.env.DB_SERVER || 'localhost',
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || 'ShoeStore',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERT !== 'false',
  },
};

async function getRoleId(executor, name) {
  const r = await new sql.Request(executor).input('n', sql.VarChar(30), name)
    .query('SELECT role_id FROM roles WHERE role_name = @n');
  if (!r.recordset.length) {
    throw new Error(`Thiếu role ${name}. Hãy chạy database/migrations/001_roles_sales_warehouse.sql trước.`);
  }
  return r.recordset[0].role_id;
}

async function seedAccount(pool, a) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const exists = await new sql.Request(tx)
      .input('u', sql.NVarChar(50), a.username)
      .query('SELECT user_id FROM users WHERE username = @u AND is_deleted = ' + (a.deleted ? '1' : '0'));

    if (exists.recordset.length) {
      if (resetPasswords) {
        const hash = await bcrypt.hash(a.password, BCRYPT_COST);
        await new sql.Request(tx).input('h', sql.VarChar(255), hash).input('id', sql.Int, exists.recordset[0].user_id)
          .query('UPDATE users SET password_hash = @h WHERE user_id = @id');
        await tx.commit();
        return 'đặt lại mật khẩu';
      }
      await tx.commit();
      return 'đã có';
    }

    const roleId = await getRoleId(tx, a.role);
    const hash = await bcrypt.hash(a.password, BCRYPT_COST);
    let employeeId = null;
    let customerId = null;

    if (a.kind === 'EMPLOYEE') {
      const e = await new sql.Request(tx)
        .input('ln', sql.NVarChar(50), a.lastName).input('fn', sql.NVarChar(50), a.firstName)
        .input('p', sql.VarChar(20), a.phone)
        .input('s', sql.Decimal(18, 2), a.salary || 0)
        .query(`INSERT INTO employees (last_name, first_name, phone, is_deleted, deleted_at)
                VALUES (@ln, @fn, @p, ${a.deleted ? 1 : 0}, ${a.deleted ? 'SYSUTCDATETIME()' : 'NULL'});
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
      employeeId = e.recordset[0].id;
    } else {
      const c = await new sql.Request(tx)
        .input('ln', sql.NVarChar(50), a.lastName).input('fn', sql.NVarChar(50), a.firstName)
        .input('p', sql.VarChar(20), a.phone)
        .query(`INSERT INTO customers (last_name, first_name, phone, is_deleted, deleted_at)
                VALUES (@ln, @fn, @p, ${a.deleted ? 1 : 0}, ${a.deleted ? 'SYSUTCDATETIME()' : 'NULL'});
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
      customerId = c.recordset[0].id;
    }

    await new sql.Request(tx)
      .input('u', sql.NVarChar(50), a.username).input('h', sql.VarChar(255), hash)
      .input('r', sql.Int, roleId).input('t', sql.VarChar(10), a.kind)
      .input('e', sql.Int, employeeId).input('c', sql.Int, customerId)
      .input('l', sql.Bit, a.locked ? 1 : 0).input('d', sql.Bit, a.deleted ? 1 : 0)
      .query(`INSERT INTO users (username, password_hash, role_id, user_type, employee_id, customer_id, is_locked, is_deleted, deleted_at)
              VALUES (@u, @h, @r, @t, @e, @c, @l, @d, CASE WHEN @d = 1 THEN SYSUTCDATETIME() ELSE NULL END)`);
    await tx.commit();
    return 'đã tạo';
  } catch (err) {
    try { await tx.rollback(); } catch { /* đã rollback */ }
    throw err;
  }
}

/* ---------------- M2: khách tại quầy, khách để test phân trang, địa chỉ ---------------- */
const WALK_IN = [
  { lastName: 'Khách', firstName: 'Tại Quầy', phone: '0900000005' }, // không có tài khoản -> badge "Tại quầy"
  ...Array.from({ length: 12 }, (_, i) => ({
    lastName: 'Khách',
    firstName: `Mẫu ${String(i + 1).padStart(2, '0')}`,
    phone: `09100000${String(i + 1).padStart(2, '0')}`, // đủ nhiều để test phân trang (size = 10) và tìm kiếm
  })),
];

const ADDRESSES = {
  khach01: [
    { label: 'HOME', name: 'Khách Hàng Mẫu', phone: '0900000001', province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Phường Bến Nghé', street: '12 Lê Lợi', isDefault: true },
    { label: 'OFFICE', name: 'Khách Hàng Mẫu', phone: '0900000001', province: 'TP. Hồ Chí Minh', district: 'Quận 3', ward: 'Phường Võ Thị Sáu', street: '88 Nam Kỳ Khởi Nghĩa', isDefault: false },
  ],
  khach02: [
    // để test IDOR: khach01 không được xem/sửa/xóa địa chỉ này
    { label: 'HOME', name: 'Khách Hàng Thứ Hai', phone: '0900000002', province: 'Hà Nội', district: 'Quận Ba Đình', ward: 'Phường Điện Biên', street: '5 Hùng Vương', isDefault: true },
  ],
};

async function seedWalkIn(pool, c) {
  const exists = await pool.request().input('p', sql.VarChar(20), c.phone)
    .query('SELECT 1 AS x FROM customers WHERE phone = @p AND is_deleted = 0');
  if (exists.recordset.length) return false;
  await pool.request()
    .input('ln', sql.NVarChar(50), c.lastName).input('fn', sql.NVarChar(50), c.firstName)
    .input('p', sql.VarChar(20), c.phone)
    .query('INSERT INTO customers (last_name, first_name, phone) VALUES (@ln, @fn, @p)');
  return true;
}

async function seedAddresses(pool, username, list) {
  const u = await pool.request().input('u', sql.NVarChar(50), username)
    .query('SELECT customer_id FROM users WHERE username = @u AND is_deleted = 0 AND customer_id IS NOT NULL');
  if (!u.recordset.length) return 'bỏ qua (chưa có tài khoản)';
  const customerId = u.recordset[0].customer_id;
  const has = await pool.request().input('c', sql.Int, customerId)
    .query('SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = @c AND is_deleted = 0');
  if (has.recordset[0].n > 0) return 'đã có';
  for (const a of list) {
    await pool.request()
      .input('c', sql.Int, customerId).input('l', sql.VarChar(10), a.label)
      .input('n', sql.NVarChar(100), a.name).input('p', sql.VarChar(20), a.phone)
      .input('pr', sql.NVarChar(100), a.province).input('d', sql.NVarChar(100), a.district)
      .input('w', sql.NVarChar(100), a.ward).input('s', sql.NVarChar(255), a.street)
      .input('def', sql.Bit, a.isDefault ? 1 : 0)
      .query(`INSERT INTO customer_addresses (customer_id, label, receiver_name, receiver_phone, province, district, ward, street_detail, is_default)
              VALUES (@c, @l, @n, @p, @pr, @d, @w, @s, @def)`);
  }
  return `đã tạo ${list.length}`;
}

/* ---------------- M7: sản phẩm test (tạm, chờ M4) + giỏ hàng mẫu ---------------- */
// Chỉ để thử giỏ hàng. Khi M4 có dữ liệu thật, bỏ các SKU bắt đầu bằng TEST- là được.
const TEST_VARIANTS = [
  { sku: 'TEST-OK-40', product: 'Giày Test – Còn hàng', price: 1250000, size: '40', color: 'Đen', stock: 20, active: 1, cat: 'Giày Sneaker', brand: 'Nike' },
  { sku: 'TEST-OK-41', product: 'Giày Test – Còn hàng', price: 1250000, size: '41', color: 'Đen', stock: 20, active: 1, cat: 'Giày Sneaker', brand: 'Nike' },
  { sku: 'TEST-LOW-39', product: 'Giày Test – Sắp hết', price: 890000, size: '39', color: 'Trắng', stock: 3, active: 1, cat: 'Giày Chạy Bộ', brand: 'Adidas' },
  { sku: 'TEST-OUT-42', product: 'Giày Test – Hết hàng', price: 990000, size: '42', color: 'Xám', stock: 0, active: 1, cat: 'Giày Thể Thao', brand: 'Puma' },
  { sku: 'TEST-OFF-40', product: 'Giày Test – Ngừng bán', price: 750000, size: '40', color: 'Đỏ', stock: 5, active: 0, cat: 'Giày Sneaker', brand: 'Converse' },
];

// Giỏ của khach01: đủ 4 trạng thái để thấy cảnh báo trên màn hình giỏ
const CART_KHACH01 = [
  { sku: 'TEST-OK-40', qty: 2 }, // OK
  { sku: 'TEST-LOW-39', qty: 5 }, // INSUFFICIENT_STOCK (kho còn 3)
  { sku: 'TEST-OUT-42', qty: 1 }, // OUT_OF_STOCK
  { sku: 'TEST-OFF-40', qty: 1 }, // UNAVAILABLE (sản phẩm ngừng bán)
];

async function ensureCatalogAndSuppliers(pool) {
  // Sizes
  const sizes = [
    { label: '38', order: 38 },
    { label: '39', order: 39 },
    { label: '40', order: 40 },
    { label: '41', order: 41 },
    { label: '42', order: 42 },
    { label: '43', order: 43 },
    { label: '44', order: 44 },
  ];
  for (const s of sizes) {
    const ex = await pool.request().input('l', sql.VarChar(10), s.label)
      .query('SELECT 1 FROM sizes WHERE size_label = @l AND is_deleted = 0');
    if (!ex.recordset.length) {
      await pool.request().input('l', sql.VarChar(10), s.label).input('o', sql.Int, s.order)
        .query('INSERT INTO sizes (size_label, sort_order) VALUES (@l, @o)');
    }
  }

  // Colors
  const colors = [
    { name: 'Đen', hex: '#000000' },
    { name: 'Trắng', hex: '#FFFFFF' },
    { name: 'Xám', hex: '#808080' },
    { name: 'Đỏ', hex: '#FF0000' },
    { name: 'Xanh', hex: '#0000FF' },
  ];
  for (const c of colors) {
    const ex = await pool.request().input('n', sql.NVarChar(30), c.name)
      .query('SELECT 1 FROM colors WHERE color_name = @n AND is_deleted = 0');
    if (!ex.recordset.length) {
      await pool.request().input('n', sql.NVarChar(30), c.name).input('h', sql.VarChar(7), c.hex)
        .query('INSERT INTO colors (color_name, hex_code) VALUES (@n, @h)');
    }
  }

  // Categories
  const cats = ['Giày Thể Thao', 'Giày Chạy Bộ', 'Giày Sneaker', 'Giày Sandal'];
  for (const name of cats) {
    const ex = await pool.request().input('n', sql.NVarChar(100), name)
      .query('SELECT 1 FROM categories WHERE category_name = @n AND is_deleted = 0');
    if (!ex.recordset.length) {
      await pool.request().input('n', sql.NVarChar(100), name)
        .query('INSERT INTO categories (category_name) VALUES (@n)');
    }
  }

  // Brands
  const brands = ['Nike', 'Adidas', 'Puma', 'Converse', 'Vans'];
  for (const name of brands) {
    const ex = await pool.request().input('n', sql.NVarChar(100), name)
      .query('SELECT 1 FROM brands WHERE brand_name = @n AND is_deleted = 0');
    if (!ex.recordset.length) {
      await pool.request().input('n', sql.NVarChar(100), name)
        .query('INSERT INTO brands (brand_name) VALUES (@n)');
    }
  }

  // Suppliers
  const suppliers = [
    { name: 'Công Ty TNHH Nike Việt Nam', phone: '0283800001', email: 'contact@nike.vn', address: 'Quận 1, TP. HCM' },
    { name: 'Nhà Phân Phối Thể Thao An Hưng', phone: '0243800002', email: 'sales@anhung.vn', address: 'Cầu Giấy, Hà Nội' },
    { name: 'Tổng Kho Giày Miền Nam', phone: '0283800003', email: 'kho@giaymiennam.com', address: 'Bình Tân, TP. HCM' },
  ];
  for (const s of suppliers) {
    const ex = await pool.request().input('n', sql.NVarChar(150), s.name)
      .query('SELECT 1 FROM suppliers WHERE supplier_name = @n AND is_deleted = 0');
    if (!ex.recordset.length) {
      await pool.request().input('n', sql.NVarChar(150), s.name).input('p', sql.VarChar(20), s.phone)
        .input('e', sql.VarChar(100), s.email).input('a', sql.NVarChar(255), s.address)
        .query('INSERT INTO suppliers (supplier_name, phone, email, address) VALUES (@n, @p, @e, @a)');
    }
  }
}

async function seedTestCatalog(pool) {
  await ensureCatalogAndSuppliers(pool);
  const admin = await pool.request().query(`SELECT user_id FROM users WHERE username = 'admin' AND is_deleted = 0`);
  if (!admin.recordset.length) throw new Error('Cần tài khoản admin (seed ở phần M1) để ghi sổ kho.');
  const adminId = admin.recordset[0].user_id;
  const ids = {};
  for (const v of TEST_VARIANTS) {
    const ex = await pool.request().input('s', sql.VarChar(50), v.sku)
      .query('SELECT variant_id FROM product_variants WHERE sku = @s AND is_deleted = 0');
    if (ex.recordset.length) { ids[v.sku] = ex.recordset[0].variant_id; continue; }

    const size = await pool.request().input('l', sql.VarChar(10), v.size).query('SELECT size_id FROM sizes WHERE size_label = @l AND is_deleted = 0');
    const color = await pool.request().input('n', sql.NVarChar(30), v.color).query('SELECT color_id FROM colors WHERE color_name = @n AND is_deleted = 0');
    if (!size.recordset.length || !color.recordset.length) throw new Error(`Thiếu size ${v.size} hoặc màu ${v.color} trong dữ liệu khởi tạo.`);

    // dùng chung 1 product cho các biến thể cùng tên
    let p = await pool.request().input('n', sql.NVarChar(200), v.product)
      .query('SELECT product_id FROM products WHERE product_name = @n AND is_deleted = 0');
    if (!p.recordset.length) {
      const catRes = v.cat ? await pool.request().input('cn', sql.NVarChar(100), v.cat).query('SELECT category_id FROM categories WHERE category_name = @cn') : { recordset: [] };
      const brandRes = v.brand ? await pool.request().input('bn', sql.NVarChar(100), v.brand).query('SELECT brand_id FROM brands WHERE brand_name = @bn') : { recordset: [] };
      const catId = catRes.recordset[0]?.category_id || null;
      const brandId = brandRes.recordset[0]?.brand_id || null;
      p = await pool.request()
        .input('n', sql.NVarChar(200), v.product)
        .input('cat', sql.Int, catId)
        .input('brand', sql.Int, brandId)
        .input('pr', sql.Decimal(18, 2), v.price)
        .input('a', sql.Bit, v.active)
        .query('INSERT INTO products (product_name, category_id, brand_id, current_price, is_active) VALUES (@n, @cat, @brand, @pr, @a); SELECT SCOPE_IDENTITY() AS product_id;');
    }
    const vr = await pool.request().input('p', sql.Int, p.recordset[0].product_id).input('sz', sql.Int, size.recordset[0].size_id)
      .input('c', sql.Int, color.recordset[0].color_id).input('s', sql.VarChar(50), v.sku)
      .query('INSERT INTO product_variants (product_id, size_id, color_id, sku) VALUES (@p, @sz, @c, @s); SELECT SCOPE_IDENTITY() AS variant_id;');
    const variantId = Number(vr.recordset[0].variant_id);
    ids[v.sku] = variantId;

    if (v.stock > 0) {
      // tồn kho chỉ được đổi qua sổ kho (trigger chặn sửa stock_quantity trực tiếp)
      await pool.request().input('v', sql.Int, variantId).input('q', sql.Int, v.stock).input('u', sql.Int, adminId)
        .query(`INSERT INTO inventory_transactions (variant_id, transaction_type, quantity_change, reason, created_by)
                VALUES (@v, 'ADJUST_IN', @q, N'Seed dữ liệu test giỏ hàng', @u)`);
    }
  }
  return ids;
}

async function seedCart(pool, username, lines, ids) {
  const u = await pool.request().input('u', sql.NVarChar(50), username)
    .query('SELECT customer_id FROM users WHERE username = @u AND is_deleted = 0 AND customer_id IS NOT NULL');
  if (!u.recordset.length) return 'bỏ qua (chưa có tài khoản)';
  const customerId = u.recordset[0].customer_id;
  const has = await pool.request().input('c', sql.Int, customerId)
    .query(`SELECT 1 AS x FROM carts WHERE customer_id = @c AND status = 'ACTIVE' AND is_deleted = 0`);
  if (has.recordset.length) return 'đã có giỏ';
  const cart = await pool.request().input('c', sql.Int, customerId)
    .query('INSERT INTO carts (customer_id) VALUES (@c); SELECT SCOPE_IDENTITY() AS id;');
  for (const l of lines) {
    await pool.request().input('cart', sql.Int, Number(cart.recordset[0].id)).input('v', sql.Int, ids[l.sku]).input('q', sql.Int, l.qty)
      .query('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (@cart, @v, @q)');
  }
  return `đã tạo giỏ ${lines.length} dòng`;
}

/* ---------------- M4/M9: sản phẩm thật để test đặt hàng & thanh toán ---------------- */
/**
 * Mỗi mục: product (tên), brand (hãng), category (danh mục), basePrice (giá gốc),
 * description (mô tả ngắn), variants: [{ sku, size, color, stock, salePrice?, active? }]
 * active mặc định là 1 (đang bán). Chỉ cần 1 product entry per thương hiệu.
 */
const REAL_PRODUCTS = [
  {
    product: 'Nike Air Force 1 Low',
    brand: 'Nike',
    category: 'Sneaker',
    basePrice: 2990000,
    description: 'Giày sneaker cổ điển Nike Air Force 1 Low – đế Air êm ái, da cao cấp.',
    variants: [
      { sku: 'NK-AF1-WHT-39', size: '39', color: 'Trắng', stock: 15 },
      { sku: 'NK-AF1-WHT-40', size: '40', color: 'Trắng', stock: 20 },
      { sku: 'NK-AF1-WHT-41', size: '41', color: 'Trắng', stock: 18 },
      { sku: 'NK-AF1-WHT-42', size: '42', color: 'Trắng', stock: 10 },
      { sku: 'NK-AF1-BLK-40', size: '40', color: 'Đen',   stock: 12 },
      { sku: 'NK-AF1-BLK-41', size: '41', color: 'Đen',   stock: 8  },
      { sku: 'NK-AF1-BLK-42', size: '42', color: 'Đen',   stock: 5  },
    ],
  },
  {
    product: 'Nike Air Max 270',
    brand: 'Nike',
    category: 'Sneaker',
    basePrice: 3590000,
    description: 'Đệm Air Max 270 lớn nhất từ trước đến nay – êm, nhẹ, phong cách.',
    variants: [
      { sku: 'NK-AM270-GRY-39', size: '39', color: 'Xám',   stock: 10 },
      { sku: 'NK-AM270-GRY-40', size: '40', color: 'Xám',   stock: 14 },
      { sku: 'NK-AM270-GRY-41', size: '41', color: 'Xám',   stock: 9  },
      { sku: 'NK-AM270-BLK-40', size: '40', color: 'Đen',   stock: 7  },
      { sku: 'NK-AM270-BLK-41', size: '41', color: 'Đen',   stock: 3  }, // sắp hết
      { sku: 'NK-AM270-RED-42', size: '42', color: 'Đỏ',    stock: 0,  active: 0 }, // hết hàng + ngừng bán
    ],
  },
  {
    product: 'Adidas Superstar',
    brand: 'Adidas',
    category: 'Sneaker',
    basePrice: 2490000,
    description: 'Huyền thoại 3 sọc – Adidas Superstar với mũi giày hình vỏ sò iconic.',
    variants: [
      { sku: 'AD-SS-WHT-38', size: '38', color: 'Trắng', stock: 8  },
      { sku: 'AD-SS-WHT-39', size: '39', color: 'Trắng', stock: 16 },
      { sku: 'AD-SS-WHT-40', size: '40', color: 'Trắng', stock: 20 },
      { sku: 'AD-SS-WHT-41', size: '41', color: 'Trắng', stock: 12 },
      { sku: 'AD-SS-BLK-39', size: '39', color: 'Đen',   stock: 10 },
      { sku: 'AD-SS-BLK-40', size: '40', color: 'Đen',   stock: 6  },
    ],
  },
  {
    product: 'Adidas Ultra Boost 22',
    brand: 'Adidas',
    category: 'Chạy bộ',
    basePrice: 4290000,
    description: 'Công nghệ Boost đỉnh cao – trả lại năng lượng từng bước chạy.',
    variants: [
      { sku: 'AD-UB22-WHT-40', size: '40', color: 'Trắng', stock: 5  },
      { sku: 'AD-UB22-WHT-41', size: '41', color: 'Trắng', stock: 9  },
      { sku: 'AD-UB22-WHT-42', size: '42', color: 'Trắng', stock: 11 },
      { sku: 'AD-UB22-GRY-41', size: '41', color: 'Xám',   stock: 7  },
      { sku: 'AD-UB22-GRY-42', size: '42', color: 'Xám',   stock: 4  },
      { sku: 'AD-UB22-BLK-43', size: '43', color: 'Đen',   stock: 6  },
    ],
  },
  {
    product: 'Vans Old Skool',
    brand: 'Vans',
    category: 'Sneaker',
    basePrice: 1890000,
    description: 'Giày skate huyền thoại Vans Old Skool – sọc sườn nổi bật, đế waffle bền bỉ.',
    variants: [
      { sku: 'VN-OS-BW-38',  size: '38', color: 'Trắng', stock: 12 },
      { sku: 'VN-OS-BW-39',  size: '39', color: 'Trắng', stock: 18 },
      { sku: 'VN-OS-BW-40',  size: '40', color: 'Trắng', stock: 22 },
      { sku: 'VN-OS-BW-41',  size: '41', color: 'Trắng', stock: 15 },
      { sku: 'VN-OS-BLK-39', size: '39', color: 'Đen',   stock: 9  },
      { sku: 'VN-OS-BLK-40', size: '40', color: 'Đen',   stock: 14 },
      { sku: 'VN-OS-NVY-40', size: '40', color: 'Xanh dương', stock: 7 },
      { sku: 'VN-OS-NVY-41', size: '41', color: 'Xanh dương', stock: 5 },
    ],
  },
  {
    product: 'Converse Chuck Taylor All Star',
    brand: 'Converse',
    category: 'Sneaker',
    basePrice: 1490000,
    description: 'Sneaker canvas cổ điển Converse Chuck Taylor – không bao giờ lỗi mốt.',
    variants: [
      { sku: 'CV-CT-WHT-37', size: '37', color: 'Trắng', stock: 10 },
      { sku: 'CV-CT-WHT-38', size: '38', color: 'Trắng', stock: 15 },
      { sku: 'CV-CT-WHT-39', size: '39', color: 'Trắng', stock: 20 },
      { sku: 'CV-CT-WHT-40', size: '40', color: 'Trắng', stock: 18 },
      { sku: 'CV-CT-BLK-38', size: '38', color: 'Đen',   stock: 12 },
      { sku: 'CV-CT-BLK-39', size: '39', color: 'Đen',   stock: 14 },
      { sku: 'CV-CT-RED-39', size: '39', color: 'Đỏ',    stock: 6  },
      { sku: 'CV-CT-RED-40', size: '40', color: 'Đỏ',    stock: 4  },
    ],
  },
  {
    product: 'New Balance 574',
    brand: 'New Balance',
    category: 'Sneaker',
    basePrice: 2290000,
    description: 'Biểu tượng retro New Balance 574 – thoải mái cả ngày, phối đồ đa phong cách.',
    variants: [
      { sku: 'NB-574-GRY-39', size: '39', color: 'Xám',   stock: 8  },
      { sku: 'NB-574-GRY-40', size: '40', color: 'Xám',   stock: 13 },
      { sku: 'NB-574-GRY-41', size: '41', color: 'Xám',   stock: 10 },
      { sku: 'NB-574-NVY-40', size: '40', color: 'Xanh dương', stock: 6 },
      { sku: 'NB-574-NVY-41', size: '41', color: 'Xanh dương', stock: 9 },
      { sku: 'NB-574-GRN-40', size: '40', color: 'Xanh lá', stock: 4 },
    ],
  },
  {
    product: 'Puma RS-X',
    brand: 'Puma',
    category: 'Sneaker',
    basePrice: 2190000,
    description: 'Thiết kế chunky bold, đế RS dày dặn – Puma RS-X nổi bật trên đường phố.',
    variants: [
      { sku: 'PM-RSX-WHT-40', size: '40', color: 'Trắng', stock: 10 },
      { sku: 'PM-RSX-WHT-41', size: '41', color: 'Trắng', stock: 8  },
      { sku: 'PM-RSX-BLU-40', size: '40', color: 'Xanh dương', stock: 6 },
      { sku: 'PM-RSX-BLU-41', size: '41', color: 'Xanh dương', stock: 5 },
      { sku: 'PM-RSX-RED-42', size: '42', color: 'Đỏ',    stock: 3  },
    ],
  },
];

// Biến thể được dùng trong giỏ hàng mở rộng của khach02
const CART_KHACH02 = [
  { sku: 'NK-AF1-WHT-40', qty: 1 },
  { sku: 'AD-SS-WHT-39',  qty: 2 },
  { sku: 'VN-OS-BLK-40',  qty: 1 },
];

async function ensureBrand(pool, name) {
  const ex = await pool.request().input('n', sql.NVarChar(100), name)
    .query('SELECT brand_id FROM brands WHERE brand_name = @n AND is_deleted = 0');
  if (ex.recordset.length) return ex.recordset[0].brand_id;
  const r = await pool.request().input('n', sql.NVarChar(100), name)
    .query('INSERT INTO brands (brand_name) VALUES (@n); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;');
  return r.recordset[0].id;
}

async function ensureCategory(pool, name) {
  const ex = await pool.request().input('n', sql.NVarChar(100), name)
    .query('SELECT category_id FROM categories WHERE category_name = @n AND is_deleted = 0');
  if (ex.recordset.length) return ex.recordset[0].category_id;
  const r = await pool.request().input('n', sql.NVarChar(100), name)
    .query('INSERT INTO categories (category_name) VALUES (@n); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;');
  return r.recordset[0].id;
}

async function ensureColor(pool, name) {
  const ex = await pool.request().input('n', sql.NVarChar(30), name)
    .query('SELECT color_id FROM colors WHERE color_name = @n AND is_deleted = 0');
  if (ex.recordset.length) return ex.recordset[0].color_id;
  const hexMap = {
    'Xanh dương': '#1E88E5',
    'Xanh lá': '#43A047',
    'Xanh navy': '#1F2A44',
  };
  const hex = hexMap[name] || '#808080';
  const r = await pool.request().input('n', sql.NVarChar(30), name).input('h', sql.Char(7), hex)
    .query('INSERT INTO colors (color_name, hex_code) VALUES (@n, @h); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;');
  return r.recordset[0].id;
}

async function seedRealProducts(pool) {
  const admin = await pool.request().query(`SELECT user_id FROM users WHERE username = 'admin' AND is_deleted = 0`);
  if (!admin.recordset.length) throw new Error('Cần tài khoản admin để ghi sổ kho.');
  const adminId = admin.recordset[0].user_id;

  const allIds = {}; // sku → variant_id
  let newProducts = 0;
  let newVariants = 0;

  for (const prod of REAL_PRODUCTS) {
    // Đảm bảo brand & category tồn tại (bỏ qua nếu bảng chưa có)
    let brandId = null;
    let categoryId = null;
    try { brandId = await ensureBrand(pool, prod.brand); } catch { /* bảng brands chưa có → bỏ qua */ }
    try { categoryId = await ensureCategory(pool, prod.category); } catch { /* bảng categories chưa có → bỏ qua */ }

    // Tìm hoặc tạo product
    let productId;
    const exProd = await pool.request().input('n', sql.NVarChar(200), prod.product)
      .query('SELECT product_id FROM products WHERE product_name = @n AND is_deleted = 0');
    if (exProd.recordset.length) {
      productId = exProd.recordset[0].product_id;
    } else {
      // Thử INSERT với brand_id / category_id nếu cột tồn tại
      try {
        const ins = await pool.request()
          .input('n',  sql.NVarChar(200),  prod.product)
          .input('pr', sql.Decimal(18, 2), prod.basePrice)
          .input('b',  sql.Int,            brandId)
          .input('c',  sql.Int,            categoryId)
          .input('d',  sql.NVarChar(500),  prod.description)
          .query(`INSERT INTO products (product_name, current_price, brand_id, category_id, description, is_active)
                  VALUES (@n, @pr, @b, @c, @d, 1);
                  SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
        productId = ins.recordset[0].id;
      } catch {
        // Fallback: chỉ các cột cơ bản (nếu schema chưa có brand_id/category_id/description)
        const ins = await pool.request()
          .input('n',  sql.NVarChar(200),  prod.product)
          .input('pr', sql.Decimal(18, 2), prod.basePrice)
          .query(`INSERT INTO products (product_name, current_price, is_active) VALUES (@n, @pr, 1);
                  SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
        productId = ins.recordset[0].id;
      }
      newProducts++;
    }

    // Tạo từng variant
    for (const v of prod.variants) {
      const exV = await pool.request().input('s', sql.VarChar(50), v.sku)
        .query('SELECT variant_id FROM product_variants WHERE sku = @s AND is_deleted = 0');
      if (exV.recordset.length) {
        allIds[v.sku] = exV.recordset[0].variant_id;
        continue;
      }

      const size = await pool.request().input('l', sql.VarChar(10), v.size)
        .query('SELECT size_id FROM sizes WHERE size_label = @l AND is_deleted = 0');
      if (!size.recordset.length) {
        console.warn(`    [bỏ qua] Size ${v.size} chưa có trong bảng sizes → ${v.sku}`);
        continue;
      }
      const colorId = await ensureColor(pool, v.color);

      const isDel = v.active === 0 ? 1 : 0;

      const vr = await pool.request()
        .input('p',  sql.Int,           productId)
        .input('sz', sql.Int,           size.recordset[0].size_id)
        .input('c',  sql.Int,           colorId)
        .input('s',  sql.VarChar(50),   v.sku)
        .input('d',  sql.Bit,           isDel)
        .query(`INSERT INTO product_variants (product_id, size_id, color_id, sku, is_deleted)
                VALUES (@p, @sz, @c, @s, @d);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS variant_id;`);
      const variantId = Number(vr.recordset[0].variant_id);
      allIds[v.sku] = variantId;
      newVariants++;

      if (v.stock > 0) {
        await pool.request()
          .input('v', sql.Int,  variantId)
          .input('q', sql.Int,  v.stock)
          .input('u', sql.Int,  adminId)
          .query(`INSERT INTO inventory_transactions (variant_id, transaction_type, quantity_change, reason, created_by)
                  VALUES (@v, 'ADJUST_IN', @q, N'Seed sản phẩm thật', @u)`);
      }
    }
  }
  return { newProducts, newVariants, allIds };
}

/* ---------------- M8: khuyến mãi / voucher test + đơn hàng mẫu ---------------- */
// Tạm để thử tính giá khi đặt hàng. Quản lý khuyến mãi thật là phần M11; bỏ các dòng có tên bắt đầu "TEST M8".
const TODAY_VN = `CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATE)`;

async function ensurePromotion(pool, name, type) {
  const ex = await pool.request().input('n', sql.NVarChar(150), name)
    .query('SELECT promotion_id FROM promotions WHERE promotion_name = @n AND is_deleted = 0');
  if (ex.recordset.length) return { id: ex.recordset[0].promotion_id, created: false };
  const r = await pool.request().input('n', sql.NVarChar(150), name).input('t', sql.VarChar(10), type)
    .query(`INSERT INTO promotions (promotion_name, promo_type, start_date, end_date)
            VALUES (@n, @t, DATEADD(DAY, -1, ${TODAY_VN}), DATEADD(DAY, 365, ${TODAY_VN}));
            SELECT SCOPE_IDENTITY() AS id;`);
  return { id: Number(r.recordset[0].id), created: true };
}

async function seedPromotions(pool, ids) {
  // 1) Giảm 10% sản phẩm "Giày Test – Còn hàng" (dòng hàng)
  const p1 = await ensurePromotion(pool, 'TEST M8 – Giảm 10% giày test', 'PRODUCT');
  if (p1.created) {
    await pool.request().input('p', sql.Int, p1.id).input('v', sql.Int, ids['TEST-OK-40'])
      .query(`INSERT INTO promotion_products (promotion_id, product_id, discount_percent)
              SELECT @p, product_id, 10 FROM product_variants WHERE variant_id = @v`);
  }
  // 2) Hóa đơn từ 2.000.000đ giảm 5%
  const p2 = await ensurePromotion(pool, 'TEST M8 – Hóa đơn từ 2 triệu giảm 5%', 'INVOICE');
  if (p2.created) {
    await pool.request().input('p', sql.Int, p2.id)
      .query('INSERT INTO promotion_invoice_tiers (promotion_id, min_invoice_amount, discount_percent) VALUES (@p, 2000000, 5)');
  }
  // 3) Voucher: TEST10 (giảm 10%, tối đa 5 lượt) và TESTFULL (đã dùng hết lượt, để thử lỗi)
  const p3 = await ensurePromotion(pool, 'TEST M8 – Voucher giảm 10%', 'VOUCHER');
  if (p3.created) {
    await pool.request().input('p', sql.Int, p3.id).query(`
      INSERT INTO promotion_vouchers (promotion_id, voucher_code, discount_percent, usage_limit, used_count) VALUES
        (@p, 'TEST10', 10, 5, 0),
        (@p, 'TESTFULL', 10, 1, 1)`);
  }
  return [p1, p2, p3].filter((x) => x.created).length;
}

const SEED_ORDERS = [
  { tag: 'SEED-M8-PENDING', steps: [], lines: [['TEST-OK-41', 1]] },
  { tag: 'SEED-M8-CONFIRMED', steps: ['CONFIRMED'], lines: [['TEST-OK-40', 1]] },
  { tag: 'SEED-M8-DELIVERED', steps: ['CONFIRMED', 'SHIPPING', 'DELIVERED'], lines: [['TEST-OK-41', 2]], paid: true },
  { tag: 'SEED-M8-CANCELLED', steps: ['CANCELLED'], lines: [['TEST-LOW-39', 1]] },
];

async function seedOrders(pool, ids) {
  const u = await pool.request().query(`SELECT u.user_id AS uid, u.customer_id AS cid FROM users u WHERE u.username = 'khach01' AND u.is_deleted = 0`);
  const adm = await pool.request().query(`SELECT user_id FROM users WHERE username = 'admin' AND is_deleted = 0`);
  if (!u.recordset.length || !adm.recordset.length) return 'bỏ qua (thiếu khach01/admin)';
  const { uid, cid } = u.recordset[0];
  const adminId = adm.recordset[0].user_id;
  const addr = await pool.request().input('c', sql.Int, cid)
    .query(`SELECT TOP 1 address_id, receiver_name, receiver_phone, street_detail, ward, district, province
            FROM customer_addresses WHERE customer_id = @c AND is_deleted = 0 ORDER BY is_default DESC, address_id`);
  if (!addr.recordset.length) return 'bỏ qua (khach01 chưa có địa chỉ)';
  const a = addr.recordset[0];
  const fullAddr = [a.street_detail, a.ward, a.district, a.province].join(', ');
  const cash = await pool.request().query(`SELECT method_id FROM payment_methods WHERE method_code = 'CASH'`);
  const methodId = cash.recordset[0].method_id;

  let created = 0;
  for (const o of SEED_ORDERS) {
    const ex = await pool.request().input('n', sql.NVarChar(500), o.tag).query('SELECT 1 AS x FROM invoices WHERE note = @n AND is_deleted = 0');
    if (ex.recordset.length) continue;

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const run = () => new sql.Request(tx);
      await run().input('u', sql.Int, uid).query(`EXEC sp_set_session_context @key = N'user_id', @value = @u`); // trigger ghi người tạo
      const inv = await run().input('c', sql.Int, cid).input('a', sql.Int, a.address_id).input('rn', sql.NVarChar(100), a.receiver_name)
        .input('rp', sql.VarChar(20), a.receiver_phone).input('sa', sql.NVarChar(500), fullAddr).input('n', sql.NVarChar(500), o.tag)
        .query(`INSERT INTO invoices (channel, customer_id, shipping_address_id, receiver_name, receiver_phone, shipping_address, note)
                VALUES ('ONLINE', @c, @a, @rn, @rp, @sa, @n); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
      const invoiceId = inv.recordset[0].id;
      for (const [sku, qty] of o.lines) {
        const price = await run().input('v', sql.Int, ids[sku]).query(
          'SELECT p.current_price FROM product_variants v JOIN products p ON p.product_id = v.product_id WHERE v.variant_id = @v');
        const unit = Number(price.recordset[0].current_price);
        const disc = sku.startsWith('TEST-OK') ? Math.round(unit * qty * 0.1) : 0; // khớp khuyến mãi 10% ở trên
        await run().input('i', sql.Int, invoiceId).input('v', sql.Int, ids[sku]).input('q', sql.Int, qty)
          .input('p', sql.Decimal(18, 2), unit).input('d', sql.Decimal(18, 2), disc)
          .query('INSERT INTO invoice_details (invoice_id, variant_id, quantity, sale_price, discount_amount) VALUES (@i, @v, @q, @p, @d)');
      }
      const tot = await run().input('i', sql.Int, invoiceId).query('SELECT total_amount FROM invoices WHERE invoice_id = @i');
      const payable = Number(tot.recordset[0].total_amount);
      await run().input('i', sql.Int, invoiceId).input('m', sql.Int, methodId).input('a', sql.Decimal(18, 2), payable)
        .input('st', sql.VarChar(10), o.paid ? 'SUCCESS' : 'PENDING')
        .query(`INSERT INTO payments (invoice_id, method_id, amount, status, paid_at)
                VALUES (@i, @m, @a, @st, CASE WHEN @st = 'SUCCESS' THEN SYSUTCDATETIME() END)`);
      for (const st of o.steps) {
        const req = run();
        req.input('invoice_id', sql.Int, invoiceId); req.input('new_status', sql.VarChar(10), st);
        req.input('user_id', sql.Int, st === 'CANCELLED' ? uid : adminId); req.input('note', sql.NVarChar(500), st === 'CANCELLED' ? 'Khách tự hủy đơn (seed)' : 'Seed dữ liệu test');
        await req.execute('dbo.sp_change_order_status');
      }
      if (o.steps.includes('DELIVERED')) {
        await run().input('c', sql.Int, cid).input('a', sql.Decimal(18, 2), payable)
          .query('UPDATE customers SET total_purchased = total_purchased + @a WHERE customer_id = @c'); // đúng quy tắc M8 khi giao xong
      }
      await tx.commit();
      created++;
    } catch (err) {
      try { await tx.rollback(); } catch { /* đã rollback */ }
      throw err;
    }
  }
  return `tạo mới ${created}/${SEED_ORDERS.length} đơn (PENDING / CONFIRMED / DELIVERED / CANCELLED)`;
}

/* ---------------- M14: đánh giá, phản hồi, yêu thích mẫu ---------------- */
// Dùng sản phẩm TEST-* ở M7. Khách mẫu không có tài khoản chỉ để tạo số liệu thống kê sao.
async function customerIdBy(pool, { username, phone }) {
  const r = username
    ? await pool.request().input('u', sql.NVarChar(50), username).query('SELECT customer_id AS id FROM users WHERE username = @u AND is_deleted = 0 AND customer_id IS NOT NULL')
    : await pool.request().input('p', sql.VarChar(20), phone).query('SELECT customer_id AS id FROM customers WHERE phone = @p AND is_deleted = 0');
  return r.recordset[0]?.id ?? null;
}

async function seedReviewsAndFavorites(pool, ids) {
  const productOf = async (sku) =>
    (await pool.request().input('v', sql.Int, ids[sku]).query('SELECT product_id AS id FROM product_variants WHERE variant_id = @v')).recordset[0].id;
  const okP = await productOf('TEST-OK-40');
  const lowP = await productOf('TEST-LOW-39');
  const offP = await productOf('TEST-OFF-40');

  const inv = await pool.request().query(`SELECT invoice_id AS id FROM invoices WHERE note = 'SEED-M8-DELIVERED' AND is_deleted = 0`);
  const deliveredInvoice = inv.recordset[0]?.id ?? null; // đơn đã giao có "Giày Test – Còn hàng" → nhãn "Đã mua hàng"
  const emp = await pool.request().query(`SELECT employee_id AS id FROM users WHERE username = 'sales01' AND is_deleted = 0`);
  const salesEmployeeId = emp.recordset[0]?.id ?? null;

  const REVIEWS = [
    { who: { username: 'khach01' }, product: okP, rating: 5, status: 'APPROVED', invoice: deliveredInvoice, comment: 'Giày đi rất êm, đúng size, giao nhanh.' },
    { who: { username: 'khach02' }, product: okP, rating: 4, status: 'APPROVED', comment: 'Đẹp nhưng hơi chật, nên lấy lớn hơn 1 size.', reply: 'Cảm ơn bạn đã góp ý! Lần sau bạn có thể đổi size miễn phí trong 7 ngày nhé.' },
    { who: { phone: '0910000001' }, product: okP, rating: 5, status: 'APPROVED', comment: 'Đóng gói cẩn thận, chất liệu tốt.' },
    { who: { phone: '0910000002' }, product: okP, rating: 3, status: 'PENDING', comment: 'Tạm ổn, đang chờ duyệt (để thử nút Duyệt).' },
    { who: { phone: '0910000003' }, product: okP, rating: 1, status: 'HIDDEN', comment: 'Nội dung vi phạm (để thử ẩn / xóa, không tính vào điểm trung bình).' },
    { who: { phone: '0910000004' }, product: lowP, rating: 4, status: 'APPROVED', comment: 'Mẫu này đẹp, tiếc là sắp hết hàng.' },
  ];

  let created = 0;
  for (const r of REVIEWS) {
    const cid = await customerIdBy(pool, r.who);
    if (!cid) continue;
    const has = await pool.request().input('c', sql.Int, cid).input('p', sql.Int, r.product)
      .query('SELECT 1 AS x FROM product_reviews WHERE customer_id = @c AND product_id = @p AND is_deleted = 0');
    if (has.recordset.length) continue;
    const ins = await pool.request().input('c', sql.Int, cid).input('p', sql.Int, r.product).input('i', sql.Int, r.invoice ?? null)
      .input('r', sql.TinyInt, r.rating).input('t', sql.NVarChar(sql.MAX), r.comment).input('s', sql.VarChar(10), r.status)
      .query(`INSERT INTO product_reviews (customer_id, product_id, invoice_id, rating, comment, status)
              VALUES (@c, @p, @i, @r, @t, @s); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`);
    created++;
    if (r.reply && salesEmployeeId) {
      await pool.request().input('rv', sql.Int, ins.recordset[0].id).input('e', sql.Int, salesEmployeeId).input('t', sql.NVarChar(sql.MAX), r.reply)
        .query('INSERT INTO review_replies (review_id, employee_id, content) VALUES (@rv, @e, @t)');
    }
  }

  // Yêu thích của khach01: 2 sản phẩm đang bán + 1 sản phẩm ngừng bán (phải bị ẩn khỏi danh sách)

  // Yêu thích của khach01: 2 sản phẩm đang bán + 1 sản phẩm ngừng bán
  const k1 = await customerIdBy(pool, { username: 'khach01' });
  let favs = 0;

  if (k1) {
    for (const p of [okP, lowP, offP]) {
      const r = await pool.request()
        .input('c', sql.Int, k1)
        .input('p', sql.Int, p)
        .query(`
          IF NOT EXISTS (
            SELECT 1
            FROM favorite_products
            WHERE customer_id = @c
              AND product_id = @p
          )
          BEGIN
            INSERT INTO favorite_products (customer_id, product_id)
            VALUES (@c, @p);

            SELECT 1 AS added;
          END
          ELSE
          BEGIN
            SELECT 0 AS added;
          END
        `);

      if (r.recordset?.[0]?.added === 1) {
        favs++;
      }
    }
  }
  return `tạo mới ${created} đánh giá (APPROVED/PENDING/HIDDEN, có 1 phản hồi, 1 đã mua hàng) và ${favs} sản phẩm yêu thích cho khach01`;
}

/* ---------------- Thông tin cá nhân (migration 002): giới tính, email, ngày sinh, ngày vào làm ---------------- */
// Điền vào các ô còn NULL (không ghi đè dữ liệu đã nhập). Có cả bản ghi để trống hoàn toàn để thử NULL / "Chưa cung cấp".
const d = (ymd) => (ymd ? new Date(`${ymd}T00:00:00.000Z`) : null);

const EMPLOYEE_PROFILE = {
  admin: { gender: 'MALE', email: 'admin@ouran.vn', dob: '1990-04-12', hire: '2022-01-10' },
  sales01: { gender: 'FEMALE', email: 'sales01@ouran.vn', dob: '1996-08-21', hire: '2023-03-01' },
  warehouse01: { gender: 'MALE', email: 'kho01@ouran.vn', dob: '1993-11-05', hire: '2023-06-15' },
  // sales_locked: để trống toàn bộ
};

const CUSTOMER_PROFILE_BY_USERNAME = {
  khach01: { gender: 'MALE', email: 'khach01@example.com', dob: '2000-05-20' },
  khach02: { gender: 'FEMALE', email: 'khach02@example.com', dob: '1997-02-14' },
  khach_locked: { gender: 'MALE', email: 'khach.locked@example.com', dob: '1999-09-09' },
};

// Khách không có tài khoản (nhận diện bằng SĐT) – đa dạng giới tính / tuổi / mức mua để thử bộ lọc
const CUSTOMER_PROFILE_BY_PHONE = {
  '0910000001': { gender: 'FEMALE', dob: '2003-03-10', email: 'a01@example.com', spent: 3200000 },
  '0910000002': { gender: 'MALE', dob: '1998-07-01', email: 'a02@example.com', spent: 12500000 },
  '0910000003': { gender: 'FEMALE', dob: '1985-09-30', email: 'a03@example.com', spent: 25000000 },
  '0910000004': { gender: 'MALE', dob: '1979-01-15', email: 'a04@example.com', spent: 800000 },
  '0910000005': { gender: 'OTHER', dob: '2008-12-25', email: 'a05@example.com', spent: 0 },
  '0910000006': { gender: 'FEMALE', dob: '1992-06-18', email: 'a06@example.com', spent: 7400000 },
  '0910000007': { gender: 'MALE', dob: '1969-10-02', email: 'a07@example.com', spent: 1900000 },
  '0910000008': { gender: 'FEMALE', dob: '2001-04-04', email: 'a08@example.com', spent: 5000000 },
  '0910000009': { gender: 'MALE', dob: '1995-11-11', email: 'a09@example.com', spent: 0 },
  '0910000011': { gender: 'FEMALE', dob: '1988-02-29', email: 'a11@example.com', spent: 4300000 },
  '0910000012': { gender: 'MALE', dob: '2005-08-08', email: 'a12@example.com', spent: 21000000 },
  '0900000005': { gender: 'FEMALE', dob: '1994-01-20', email: 'a00005@example.com', spent: 0 },
  '0910000010': { gender: 'MALE', dob: '1990-12-12', email: 'a10@example.com', spent: 0 },
};

async function assertProfileColumns(pool) {
  const r = await pool.request().query(`SELECT COL_LENGTH('customers', 'gender') AS c, COL_LENGTH('employees', 'hire_date') AS e`);
  if (r.recordset[0].c === null || r.recordset[0].e === null) {
    throw new Error('Thiếu cột gender/email/hire_date. Chạy "npm run migrate" (migrations/002_profile_fields.sql) trước khi seed.');
  }
}

async function seedProfileFields(pool) {
  let n = 0;
  for (const [username, p] of Object.entries(EMPLOYEE_PROFILE)) {
    const r = await pool.request().input('u', sql.NVarChar(50), username).input('g', sql.VarChar(10), p.gender).input('e', sql.VarChar(100), p.email)
      .input('b', sql.Date, d(p.dob)).input('h', sql.Date, d(p.hire))
      .query(`UPDATE e SET gender = COALESCE(e.gender, @g), email = COALESCE(e.email, @e),
                           date_of_birth = COALESCE(e.date_of_birth, @b), hire_date = COALESCE(e.hire_date, @h)
              FROM employees e JOIN users u ON u.employee_id = e.employee_id WHERE u.username = @u AND u.is_deleted = 0`);
    n += r.rowsAffected[0] ?? 0;
  }
  for (const [username, p] of Object.entries(CUSTOMER_PROFILE_BY_USERNAME)) {
    const r = await pool.request().input('u', sql.NVarChar(50), username).input('g', sql.VarChar(10), p.gender).input('e', sql.VarChar(100), p.email).input('b', sql.Date, d(p.dob))
      .query(`UPDATE c SET gender = COALESCE(c.gender, @g), email = COALESCE(c.email, @e), date_of_birth = COALESCE(c.date_of_birth, @b)
              FROM customers c JOIN users u ON u.customer_id = c.customer_id WHERE u.username = @u AND u.is_deleted = 0`);
    n += r.rowsAffected[0] ?? 0;
  }
  for (const [phone, p] of Object.entries(CUSTOMER_PROFILE_BY_PHONE)) {
    const r = await pool.request().input('ph', sql.VarChar(20), phone).input('g', sql.VarChar(10), p.gender).input('e', sql.VarChar(100), p.email)
      .input('b', sql.Date, d(p.dob)).input('s', sql.Decimal(18, 2), p.spent)
      .query(`UPDATE customers SET gender = COALESCE(gender, @g), email = COALESCE(email, @e), date_of_birth = COALESCE(date_of_birth, @b),
                     total_purchased = CASE WHEN total_purchased = 0 THEN @s ELSE total_purchased END
              WHERE phone = @ph AND is_deleted = 0`);
    n += r.rowsAffected[0] ?? 0;
  }
  return n;
}

async function main() {
  if (!config.user || !config.password) {
    throw new Error('Thiếu DB_USER / DB_PASSWORD. Tạo backend/.env (hoặc database/.env) trước.');
  }
  const pool = await new sql.ConnectionPool(config).connect();
  await assertProfileColumns(pool);
  console.log(`Seed M1 → ${config.server}/${config.database}\n`);
  for (const a of ACCOUNTS) {
    const status = await seedAccount(pool, a);
    console.log(`  [${status.padEnd(16)}] ${a.username.padEnd(13)} ${a.role.padEnd(10)} ${a.password.padEnd(13)} ${a.note}`);
  }

  console.log('\nM2 – khách & địa chỉ:');
  let created = 0;
  for (const c of WALK_IN) if (await seedWalkIn(pool, c)) created++;
  console.log(`  [khách tại quầy / phân trang] tạo mới ${created}/${WALK_IN.length}`);
  for (const [username, list] of Object.entries(ADDRESSES)) {
    console.log(`  [địa chỉ ${username.padEnd(8)}] ${await seedAddresses(pool, username, list)}`);
  }

  console.log(`  [thông tin cá nhân] đã điền ${await seedProfileFields(pool)} bản ghi (giới tính, email, ngày sinh, ngày vào làm)`);

  console.log('\nM7 – giỏ hàng:');
  const ids = await seedTestCatalog(pool);
  for (const [sku, id] of Object.entries(ids)) console.log(`  [sản phẩm test] ${sku.padEnd(14)} → variantId ${id}`);
  console.log(`  [giỏ khach01] ${await seedCart(pool, 'khach01', CART_KHACH01, ids)}   (4 trạng thái: OK / SẮP HẾT / HẾT / NGỪNG BÁN)`);

  console.log('\nM4/M9 – sản phẩm thật (Nike, Adidas, Vans, Converse, NB, Puma):');
  const real = await seedRealProducts(pool);
  console.log(`  [sản phẩm thật] tạo mới ${real.newProducts} sản phẩm, ${real.newVariants} biến thể (tổng ${REAL_PRODUCTS.reduce((s, p) => s + p.variants.length, 0)} variants định nghĩa)`);
  const allIds = { ...ids, ...real.allIds };
  console.log(`  [giỏ khach02]  ${await seedCart(pool, 'khach02', CART_KHACH02, allIds)}   (Nike AF1, Adidas SS, Vans OS – test M9 thanh toán)`);

  console.log('\nM8 – khuyến mãi & đơn hàng:');
  console.log(`  [khuyến mãi test] tạo mới ${await seedPromotions(pool, ids)}/3 (giảm 10% giày test · hóa đơn ≥ 2 triệu giảm 5% · voucher TEST10, TESTFULL hết lượt)`);
  console.log(`  [đơn mẫu khach01] ${await seedOrders(pool, allIds)}`);

  console.log('\nM14 – đánh giá & yêu thích:');
  console.log(`  [mẫu] ${await seedReviewsAndFavorites(pool, ids)}`);

  console.log('\nM15 – dữ liệu báo cáo thống kê 3 năm (2024–2026) × 4 quý:');
  await seedReports3Years(pool);

  console.log('\nẢnh sản phẩm (backend/uploads):');
  console.log(`  [image_url] đã gắn/cập nhật ảnh cho ${await seedProductImages(pool)} sản phẩm`);

  console.log('\n=== Xong ===');
  console.log('Web : admin / sales01 / warehouse01');
  console.log('Mobile: khach01 (giỏ test), khach02 (giỏ sản phẩm thật)');
  console.log('Sản phẩm thật sẵn sàng test M9: Nike Air Force 1, Adidas Superstar, Vans Old Skool, Converse Chuck Taylor, New Balance 574, Puma RS-X, Adidas Ultra Boost');
  await pool.close();
}

/* ============================================================================
 * M15 – Dữ liệu thống kê 3 năm gần nhất (2024, 2025, 2026) × 4 quý × 12 tháng
 * Đảm bảo tối thiểu Top 10+ cho cả 5 bảng thống kê:
 *   Tổng thu chi lợi nhuận | Sản phẩm | Nhân viên | Khách hàng | Địa điểm
 * An toàn chạy lại nhiều lần (idempotent), tự dò toàn bộ khóa ngoại từ CSDL.
 * ============================================================================ */
const REPORT_SALES_STAFF = [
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

const REPORT_CUSTOMER_PROFILES = [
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

const REPORT_PROVINCE_WEIGHTS = [
  0, 12, 15, 0, // TP.HCM
  1, 13, 1,     // Hà Nội
  2, 14,        // Đà Nẵng
  3, 3,         // Hải Phòng
  4,            // Cần Thơ
  5, 5,         // Bình Dương
  6, 7, 8, 9, 10, 11,
];

async function seedReports3Years(pool) {
  const check = await pool.request().query(`
    SELECT COUNT(*) AS cnt FROM invoices WHERE note LIKE N'SEED-REPORT-3Y%' AND is_deleted = 0
  `);
  if (check.recordset[0].cnt > 50) {
    console.log(`  [bỏ qua] đã có sẵn ${check.recordset[0].cnt} hóa đơn thống kê 3 năm (SEED-REPORT-3Y).`);
    return;
  }

  const adminUserRes = await pool.request().query(`
    SELECT TOP 1 user_id AS id FROM users WHERE is_deleted = 0
    ORDER BY CASE WHEN username = 'admin' THEN 0 ELSE 1 END, user_id ASC
  `);
  const adminUserId = adminUserRes.recordset[0]?.id || 1;
  await pool.request()
    .input('uid', sql.Int, adminUserId)
    .query(`EXEC sp_set_session_context @key = N'user_id', @value = @uid;`);

  // 1. Bổ sung nhân viên bán hàng (đảm bảo >= 12 nhân viên hoạt động)
  const roleRes = await pool.request().query(`
    SELECT TOP 1 role_id AS id FROM roles
    WHERE role_name IN ('SALES', 'STAFF', 'ADMIN')
    ORDER BY CASE role_name WHEN 'SALES' THEN 0 WHEN 'STAFF' THEN 1 ELSE 2 END
  `);
  const salesRoleId = roleRes.recordset[0]?.id;
  const pwHash = await bcrypt.hash('Sales@12345', 10);

  for (const st of REPORT_SALES_STAFF) {
    const exUser = await pool.request()
      .input('u', sql.NVarChar(50), st.username)
      .input('ph', sql.VarChar(20), st.phone)
      .query(`
        SELECT u.user_id FROM users u WHERE u.username = @u AND u.is_deleted = 0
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

  const empRows = await pool.request().query(`
    SELECT e.employee_id AS employeeId, LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName
    FROM employees e
    LEFT JOIN users u ON u.employee_id = e.employee_id AND u.is_deleted = 0
    WHERE e.is_deleted = 0 AND ISNULL(u.is_locked, 0) = 0
    ORDER BY e.employee_id DESC
  `);
  const activeEmployees = empRows.recordset.slice(0, 12);

  // 2. Lấy tham chiếu danh mục thật từ CSDL (không hardcode ID) & bổ sung đủ >= 12 sản phẩm thương hiệu
  const supIds = (await pool.request().query(`SELECT supplier_id AS id FROM suppliers WHERE is_deleted = 0 ORDER BY supplier_id ASC`)).recordset.map((r) => r.id);
  const catIds = (await pool.request().query(`SELECT category_id AS id FROM categories WHERE is_deleted = 0 ORDER BY category_id ASC`)).recordset.map((r) => r.id);
  const brands = (await pool.request().query(`SELECT brand_id AS id, brand_name AS name FROM brands WHERE is_deleted = 0 ORDER BY brand_id ASC`)).recordset;
  const sizes = (await pool.request().query(`SELECT TOP 3 size_id AS id, size_label AS label FROM sizes WHERE is_deleted = 0 ORDER BY sort_order ASC, size_id ASC`)).recordset;
  const colors = (await pool.request().query(`SELECT TOP 3 color_id AS id, color_name AS name FROM colors WHERE is_deleted = 0 ORDER BY color_id ASC`)).recordset;
  const hasProdSupCol = (await pool.request().query(`SELECT COL_LENGTH('dbo.products', 'supplier_id') AS len`)).recordset[0]?.len !== null;

  const findBrandId = (brandName, fallbackIdx) => {
    const found = brands.find((b) => b.name.toLowerCase().includes(brandName.toLowerCase()));
    return found ? found.id : brands[fallbackIdx % brands.length].id;
  };

  const EXTRA_PRODUCTS = [
    { name: 'Nike Air Zoom Pegasus 40', brand: 'Nike', price: 3290000, code: 'NIK', imageUrl: PRODUCT_IMAGE_MAP['Nike Air Zoom Pegasus 40'] },
    { name: 'Nike Dunk Low Retro Panda', brand: 'Nike', price: 2950000, code: 'NIK', imageUrl: PRODUCT_IMAGE_MAP['Nike Dunk Low Retro Panda'] },
    { name: 'Adidas Samba OG White Black', brand: 'Adidas', price: 2890000, code: 'ADI', imageUrl: PRODUCT_IMAGE_MAP['Adidas Samba OG White Black'] },
    { name: 'New Balance 550 White Green', brand: 'New Balance', price: 3150000, code: 'NBL', imageUrl: PRODUCT_IMAGE_MAP['New Balance 550 White Green'] },
    { name: 'Converse Run Star Hike', brand: 'Converse', price: 2450000, code: 'CON', imageUrl: PRODUCT_IMAGE_MAP['Converse Run Star Hike'] },
  ];
  const fallbackImg = (await pool.request().query(`
    SELECT TOP 1 image_url FROM products WHERE image_url IS NOT NULL AND is_deleted = 0 ORDER BY product_id DESC
  `)).recordset[0]?.image_url || '/uploads/1792999875558-Nike_Air_Force_1__07.jpg';

  for (let i = 0; i < EXTRA_PRODUCTS.length; i++) {
    const ep = EXTRA_PRODUCTS[i];
    const exProd = await pool.request()
      .input('pname', sql.NVarChar(200), ep.name)
      .query(`SELECT product_id FROM products WHERE product_name = @pname AND is_deleted = 0`);
    if (exProd.recordset.length === 0) {
      const req = pool.request()
        .input('pname', sql.NVarChar(200), ep.name)
        .input('cid', sql.Int, catIds[i % catIds.length])
        .input('bid', sql.Int, findBrandId(ep.brand, i))
        .input('pr', sql.Decimal(18, 2), ep.price)
        .input('img', sql.VarChar(500), ep.imageUrl || fallbackImg);

      let insertSql;
      if (hasProdSupCol && supIds.length > 0) {
        req.input('sid', sql.Int, supIds[i % supIds.length]);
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

      const newPid = (await req.query(insertSql)).recordset[0].id;
      const colorCodes = ['BLK', 'WHT', 'GRY'];
      for (let vi = 0; vi < Math.min(3, sizes.length, colors.length); vi++) {
        const sz = sizes[vi];
        const cl = colors[vi];
        const sku = `${ep.code}-${newPid}-${sz.label}-${colorCodes[vi]}`;
        await pool.request()
          .input('pid', sql.Int, newPid)
          .input('szid', sql.Int, sz.id)
          .input('clid', sql.Int, cl.id)
          .input('sku', sql.VarChar(60), sku)
          .query(`
            IF NOT EXISTS (
              SELECT 1 FROM product_variants
              WHERE is_deleted = 0 AND (sku = @sku OR (product_id = @pid AND size_id = @szid AND color_id = @clid))
            )
            INSERT INTO product_variants (product_id, size_id, color_id, sku, stock_quantity)
            VALUES (@pid, @szid, @clid, @sku, 0)
          `);
      }
    }
  }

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

  // 3. Đảm bảo đủ 16 khách hàng kèm địa chỉ giao hàng phủ 12 Tỉnh/Thành phố (an toàn với uq_address_default)
  let custRows = await pool.request().query(`
    SELECT customer_id AS customerId, last_name AS lastName, first_name AS firstName, phone
    FROM customers WHERE is_deleted = 0 ORDER BY customer_id ASC
  `);
  let phoneSeq = 100;
  while (custRows.recordset.length < 16) {
    const idx = custRows.recordset.length;
    const prof = REPORT_CUSTOMER_PROFILES[idx % REPORT_CUSTOMER_PROFILES.length];
    const genPhone = `0938880${String(phoneSeq++)}`;
    await pool.request()
      .input('ln', sql.NVarChar(50), prof.lastName)
      .input('fn', sql.NVarChar(50), prof.firstName)
      .input('ph', sql.VarChar(20), genPhone)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM customers WHERE phone = @ph AND is_deleted = 0)
        INSERT INTO customers (last_name, first_name, phone) VALUES (@ln, @fn, @ph)
      `);
    custRows = await pool.request().query(`
      SELECT customer_id AS customerId, last_name AS lastName, first_name AS firstName, phone
      FROM customers WHERE is_deleted = 0 ORDER BY customer_id ASC
    `);
  }

  const customers = custRows.recordset.slice(0, 16);
  const customerAddressMap = [];
  for (let i = 0; i < customers.length; i++) {
    const c = customers[i];
    const prof = REPORT_CUSTOMER_PROFILES[i % REPORT_CUSTOMER_PROFILES.length];
    const fullName = `${c.lastName} ${c.firstName}`.trim();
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
      // Nếu khách đã có địa chỉ mặc định (uq_address_default), chèn thêm với is_default = 0
      const hasDef = await pool.request()
        .input('cid', sql.Int, c.customerId)
        .query(`SELECT 1 FROM customer_addresses WHERE customer_id = @cid AND is_default = 1 AND is_deleted = 0`);
      const isDef = hasDef.recordset.length > 0 ? 0 : 1;

      const addrIns = await pool.request()
        .input('cid', sql.Int, c.customerId)
        .input('rname', sql.NVarChar(100), fullName)
        .input('rphone', sql.VarChar(20), phone)
        .input('prov', sql.NVarChar(100), prof.province)
        .input('dist', sql.NVarChar(100), prof.district)
        .input('ward', sql.NVarChar(100), prof.ward)
        .input('st', sql.NVarChar(255), prof.street)
        .input('isdef', sql.Bit, isDef)
        .query(`
          INSERT INTO customer_addresses (customer_id, label, receiver_name, receiver_phone, province, district, ward, street_detail, is_default)
          VALUES (@cid, 'HOME', @rname, @rphone, @prov, @dist, @ward, @st, @isdef);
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

  // 4. Tạo 36 Phiếu nhập kho (Tổng chi) cho 3 năm (2024, 2025, 2026) × 12 tháng
  const years = [2024, 2025, 2026];
  let createdReceipts = 0;
  let importCursor = 0;
  const linesPerReceipt = Math.max(4, Math.ceil(realProducts.length / 3));

  for (const yr of years) {
    for (let month = 1; month <= 12; month++) {
      const receiptDate = new Date(Date.UTC(yr, month - 1, 3, 8, 30, 0));
      const supId = supIds[(month - 1) % supIds.length];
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

      const pickedVariants = new Set();
      for (let k = 0; k < linesPerReceipt && pickedVariants.size < realProducts.length; k++) {
        const prod = realProducts[importCursor++ % realProducts.length];
        if (pickedVariants.has(prod.variantId)) continue;
        pickedVariants.add(prod.variantId);

        const importQty = 18 + ((yr - 2024) * 3) + (k * 2);
        const importPrice = Math.round(prod.currentPrice * 0.48);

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

  // 5. Tạo Hóa đơn DELIVERED + Payments (Tổng thu) cho 3 năm × 12 tháng
  let pmRes = await pool.request().query(`SELECT TOP 4 method_id AS methodId FROM payment_methods WHERE is_active = 1 AND is_deleted = 0 ORDER BY method_id`);
  if (pmRes.recordset.length === 0) {
    await pool.request().query(`INSERT INTO payment_methods (method_code, method_name, is_online, is_active) VALUES ('CASH', N'Tiền mặt', 0, 1)`);
    pmRes = await pool.request().query(`SELECT TOP 4 method_id AS methodId FROM payment_methods WHERE is_active = 1 AND is_deleted = 0 ORDER BY method_id`);
  }
  const methodIds = pmRes.recordset.map((m) => m.methodId);
  let createdInvoices = 0;

  for (const yr of years) {
    for (let month = 1; month <= 12; month++) {
      const ordersInMonth = (yr === 2026 && month === 12) ? 16 : 12;
      for (let idx = 0; idx < ordersInMonth; idx++) {
        const maxDay = (yr === 2026 && month === 12) ? 4 : 26;
        const day = (idx % maxDay) + 1;
        const invDate = new Date(Date.UTC(yr, month - 1, day, 9 + (idx % 10), 15, 0));

        const custEntry = (yr === 2026 && month === 12 && idx < 12)
          ? customerAddressMap[idx]
          : customerAddressMap[REPORT_PROVINCE_WEIGHTS[(yr + month + idx) % REPORT_PROVINCE_WEIGHTS.length] % customerAddressMap.length];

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

          for (let lineIdx = 0; lineIdx < chosenProducts.length; lineIdx++) {
            const prod = chosenProducts[lineIdx];
            const qty = ((idx + lineIdx) % 2) + yearGrowth;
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
            IF NOT EXISTS (SELECT 1 FROM payments WHERE invoice_id = @iid AND status = 'SUCCESS' AND is_deleted = 0)
            INSERT INTO payments (invoice_id, method_id, amount, status, transaction_code, paid_at, created_at)
            SELECT invoice_id, @mid, amount_payable, 'SUCCESS', @txcode, @pdate, @pdate
            FROM invoices WHERE invoice_id = @iid
          `);

        createdInvoices++;
      }
    }
  }

  // 6. Đồng bộ lại tổng chi tiêu tích lũy của khách hàng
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

  console.log(`  [hoàn tất] ${activeEmployees.length} NV, ${realProducts.length} SP, ${customerAddressMap.length} KH (12 tỉnh), ${createdReceipts} phiếu nhập, ${createdInvoices} hóa đơn DELIVERED (2024–2026).`);
}

/* ============================================================================
 * Ánh xạ ảnh sản phẩm sẵn có trong backend/uploads/ để mọi máy pull về & seed
 * đều tự động hiển thị đầy đủ ảnh trên cả Admin Web và Mobile App.
 * ============================================================================ */
const PRODUCT_IMAGE_MAP = {
  'Giày Test – Còn hàng': '/uploads/1793000039689-Women_s_Leather_Classic_Shoe_V.jpg',
  'Giày Test – Sắp hết': '/uploads/1793000000229-download.jpg',
  'Giày Test – Hết hàng': '/uploads/1793000068729-Timberland__Premium_6-Inch_Wat.jpg',
  'Giày Test – Ngừng bán': '/uploads/1792390204956-sample_shoe.png',
  'Nike Air Force 1 Low': '/uploads/1792999875558-Nike_Air_Force_1__07.jpg',
  'Nike Air Max 270': '/uploads/1792999924609-Nike_Women_s_Air_Max_270_Sneak.jpg',
  'Adidas Superstar': '/uploads/1792999693969-adidas_Superstar_II_for_Big_Ki.jpg',
  'Adidas Ultra Boost 22': '/uploads/1792999733702-adidas_Ultraboost_22_-_Legacy_.jpg',
  'Vans Old Skool': '/uploads/1792999958092-Mens_Shoes_-_Vans_Ua_Old_Skool.jpg',
  'Converse Chuck Taylor All Star': '/uploads/1792999797562-converse.jpg',
  'New Balance 574': '/uploads/1792999840314-New_Balance_574_White___Styler.jpg',
  'Puma RS-X': '/uploads/1792999652161-Puma_Rs-X_Ice_Sneakers_-_White.jpg',
  'Bitis VN Premium': '/uploads/1792992908367-hsm004801cam-7_d78e7e9261bf47f.webp',
  'Giày Sandal Bitis': '/uploads/1795516895648-bem005100reu__3__a47d7bdf99194.webp',
  'Giày Luyện Tập Nam Nike Hybrid RN': '/uploads/1795518202128-IV5066-600-1_540x.webp',
  'Nike Air Zoom Pegasus 40': '/uploads/1793697212169-chaybo.jpg',
  'Nike Dunk Low Retro Panda': '/uploads/1792999875558-Nike_Air_Force_1__07.jpg',
  'Adidas Samba OG White Black': '/uploads/1792999693969-adidas_Superstar_II_for_Big_Ki.jpg',
  'New Balance 550 White Green': '/uploads/1792999840314-New_Balance_574_White___Styler.jpg',
  'Converse Run Star Hike': '/uploads/1792999797562-converse.jpg',
};

async function seedProductImages(pool) {
  let updated = 0;
  for (const [productName, imageUrl] of Object.entries(PRODUCT_IMAGE_MAP)) {
    const r = await pool.request()
      .input('name', sql.NVarChar(200), productName)
      .input('img', sql.VarChar(500), imageUrl)
      .query(`
        UPDATE products
        SET image_url = @img
        WHERE product_name = @name
          AND is_deleted = 0
          AND (image_url IS NULL OR LTRIM(RTRIM(image_url)) = '')
      `);
    updated += r.rowsAffected[0] ?? 0;
  }
  return updated;
}

main().catch((err) => {
  console.error('Seed lỗi:', err.message);
  process.exit(1);
});

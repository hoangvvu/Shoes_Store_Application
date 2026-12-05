# Tài liệu chi tiết các hàm chức năng & lệnh truy vấn SQL – Nhiệm vụ M3, M4, M5, M6, M15

Tài liệu liệt kê đầy đủ các **API endpoint**, **hàm xử lý ở Backend** (`Controller`, `Service`, `Repository`), **lệnh truy vấn SQL (T-SQL / SQL Server)** tương ứng và **hàm/component ở Admin Frontend** (`Service`, `UI Component`) cho 5 phân hệ:
- **M3**: Quản lý Nhân viên
- **M4**: Danh mục, Thương hiệu, Size, Màu sắc, Sản phẩm & Biến thể
- **M5**: Nhà cung cấp & Phiếu nhập kho
- **M6**: Quản lý Tồn kho, Thẻ kho & Điều chỉnh tồn kho
- **M15**: Báo cáo & Thống kê (bao gồm xuất Excel & in PDF)

---

## 1. M3 – Quản lý Nhân viên (`employees`)

### 1.1. Backend API Endpoints (`backend/src/routes/employee.routes.ts`)
Toàn bộ route yêu cầu đăng nhập và quyền `ADMIN`.

| Method | Endpoint | Controller | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/employees` | `employeeController.list` | Lấy danh sách nhân viên (tìm kiếm theo tên/SĐT/username, lọc vai trò, phân trang). |
| `GET` | `/api/v1/employees/:id` | `employeeController.get` | Xem thông tin chi tiết 1 nhân viên kèm tài khoản đăng nhập. |
| `POST` | `/api/v1/employees` | `employeeController.create` | Tạo mới hồ sơ nhân viên và tài khoản đăng nhập trong cùng 1 transaction. |
| `PUT` | `/api/v1/employees/:id` | `employeeController.update` | Cập nhật thông tin hồ sơ nhân viên. |
| `DELETE` | `/api/v1/employees/:id` | `employeeController.remove` | Xóa mềm nhân viên và tài khoản liên kết (chặn nếu còn đơn đang xử lý). |
| `GET` | `/api/v1/employees/:id/performance` | `employeeController.performance` | Thống kê hiệu suất bán hàng (tổng đơn, đơn đã giao, doanh thu) theo khoảng ngày. |

### 1.2. Backend Service (`backend/src/services/employee.service.ts`)
- `employeeService.list(q)`: Lấy danh sách nhân viên có phân trang, tích hợp `searchCache` (`TTL 60s`).
- `employeeService.getDetail(employeeId)`: Lấy chi tiết nhân viên, chuẩn hóa định dạng `dateOfBirth` (`YYYY-MM-DD`) và `createdAt` (ISO).
- `employeeService.create(actor, input)`: Chuẩn hóa SĐT, kiểm tra trùng SĐT và `username`, băm mật khẩu (`bcrypt`), tạo hồ sơ nhân viên + tài khoản trong `withTransaction` + `setActor`.
- `employeeService.update(actor, employeeId, input)`: Kiểm tra tồn tại và trùng SĐT với nhân viên khác, cập nhật hồ sơ trong transaction.
- `employeeService.remove(actor, employeeId)`: Kiểm tra ràng buộc `hasActiveOrders`, nếu hợp lệ thì xóa mềm cả `employees` và `users` trong transaction.
- `employeeService.performance(employeeId, range)`: Tính số lượng đơn và doanh thu của nhân viên trong khoảng `[from, to]`.
- `invalidateAfter(employeeService, ...)`: Tự động xóa cache `employees`, `orders`, `reviews` sau khi `create`, `update`, `remove`.

### 1.3. Backend Repository & Lệnh truy vấn SQL (`backend/src/repositories/employee.repository.ts`)

- **`phoneExists(phone, excludeEmployeeId)`** – Kiểm tra trùng SĐT:
```sql
SELECT 1 AS x FROM employees
WHERE phone = @phone AND is_deleted = 0 AND (@exclude IS NULL OR employee_id <> @exclude)
```

- **`insert(d)`** – Thêm mới nhân viên:
```sql
INSERT INTO employees (last_name, first_name, date_of_birth, address, phone, gender, email, hire_date, base_salary)
VALUES (@lastName, @firstName, @dob, @address, @phone, @gender, @email, @hire, @salary);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
```

- **`findById(employeeId)`** – Lấy thông tin cơ bản nhân viên:
```sql
SELECT employee_id AS employeeId, last_name AS lastName, first_name AS firstName,
       LTRIM(RTRIM(CONCAT(last_name, N' ', first_name))) AS fullName, date_of_birth AS dateOfBirth,
       address, phone, gender, email, hire_date AS hireDate, base_salary AS baseSalary
FROM employees WHERE employee_id = @id AND is_deleted = 0
```

- **`findDetailById(employeeId)`** – Lấy chi tiết nhân viên kèm tài khoản và vai trò:
```sql
SELECT e.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
       e.date_of_birth AS dateOfBirth,
       e.address, e.phone,
       u.created_at AS createdAt,
       u.user_id AS userId, u.username, r.role_name AS role, ISNULL(u.is_locked, 0) AS isLocked
FROM employees e
LEFT JOIN users u ON u.employee_id = e.employee_id AND u.is_deleted = 0
LEFT JOIN roles r ON r.role_id = u.role_id
WHERE e.employee_id = @id AND e.is_deleted = 0
```

- **`list(p)`** – Đếm và lấy danh sách nhân viên có tìm kiếm, lọc vai trò, phân trang:
```sql
-- Đếm tổng bản ghi
SELECT COUNT(*) AS total
FROM employees e
LEFT JOIN users u ON u.employee_id = e.employee_id AND u.is_deleted = 0
LEFT JOIN roles r ON r.role_id = u.role_id
WHERE e.is_deleted = 0
  AND (@q IS NULL OR LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) COLLATE Vietnamese_CI_AI LIKE @qLike OR e.phone LIKE @qLike OR u.username LIKE @qLike)
  AND (@role IS NULL OR r.role_name = @role)

-- Lấy trang dữ liệu
SELECT e.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
       e.phone,
       u.user_id AS userId, u.username, r.role_name AS role, ISNULL(u.is_locked, 0) AS isLocked
FROM employees e
LEFT JOIN users u ON u.employee_id = e.employee_id AND u.is_deleted = 0
LEFT JOIN roles r ON r.role_id = u.role_id
WHERE e.is_deleted = 0
  AND (@q IS NULL OR LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) COLLATE Vietnamese_CI_AI LIKE @qLike OR e.phone LIKE @qLike OR u.username LIKE @qLike)
  AND (@role IS NULL OR r.role_name = @role)
ORDER BY e.employee_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
```

- **`update(employeeId, d)`** – Cập nhật hồ sơ nhân viên:
```sql
UPDATE employees SET
  last_name = COALESCE(@lastName, last_name),
  first_name = COALESCE(@firstName, first_name),
  date_of_birth = COALESCE(@dob, date_of_birth),
  address = COALESCE(@address, address),
  phone = COALESCE(@phone, phone),
  base_salary = COALESCE(@salary, base_salary),
  gender = CASE WHEN @genderSet = 1 THEN @gender ELSE gender END,
  email = CASE WHEN @emailSet = 1 THEN @email ELSE email END
WHERE employee_id = @id AND is_deleted = 0
```

- **`hasActiveOrders(employeeId)`** – Kiểm tra đơn đang xử lý trước khi xóa:
```sql
SELECT 1 AS x FROM invoices
WHERE employee_id = @id AND order_status IN ('PENDING', 'CONFIRMED', 'SHIPPING') AND is_deleted = 0
```

- **`softDelete(employeeId)`** – Xóa mềm nhân viên:
```sql
UPDATE employees SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE employee_id = @id
```

- **`getPerformance(employeeId, from, to)`** – Thống kê hiệu suất bán hàng:
```sql
SELECT
  COUNT(*) AS totalOrders,
  SUM(CASE WHEN order_status = 'DELIVERED' THEN 1 ELSE 0 END) AS deliveredOrders,
  ISNULL(SUM(CASE WHEN order_status = 'DELIVERED' THEN amount_payable ELSE 0 END), 0) AS revenue
FROM invoices
WHERE employee_id = @id AND is_deleted = 0
  AND invoice_date >= @from AND invoice_date < @to
```

### 1.4. Admin Frontend (`admin/src/services/employee.service.ts` & `admin/src/components/employees/`)
- **Service (`employeeService`)**: `list`, `get`, `create`, `update`, `remove`, `performance`, `setLocked` (`PATCH /users/:id/lock`), `changeRole` (`PATCH /users/:id/role`), `resetPassword` (`PATCH /users/:id/reset-password`).
- **Components**: `EmployeeManager.tsx`, `EmployeeFormModal.tsx`, `EmployeeDetailView.tsx`, `ResetPasswordModal.tsx`.

---

## 2. M4 – Danh mục, Thương hiệu, Size, Màu sắc, Sản phẩm & Biến thể (`catalog`, `products`)

### 2.1. Backend API Endpoints
#### A. Danh mục cơ bản (`backend/src/routes/catalog.routes.ts`)
`GET` công khai; `POST/PUT/DELETE` yêu cầu quyền `ADMIN`.

| Nhóm | Endpoints | Controller | Mô tả |
| :--- | :--- | :--- | :--- |
| **Categories** | `GET/POST /categories`, `PUT/DELETE /categories/:id` | `listCategories`, `createCategory`, `updateCategory`, `removeCategory` | Quản lý danh mục sản phẩm (hỗ trợ `imageUrl`). |
| **Brands** | `GET/POST /brands`, `PUT/DELETE /brands/:id` | `listBrands`, `createBrand`, `updateBrand`, `removeBrand` | Quản lý thương hiệu. |
| **Sizes** | `GET/POST /sizes`, `PUT/DELETE /sizes/:id` | `listSizes`, `createSize`, `updateSize`, `removeSize` | Quản lý kích cỡ giày và thứ tự hiển thị (`sortOrder`). |
| **Colors** | `GET/POST /colors`, `PUT/DELETE /colors/:id` | `listColors`, `createColor`, `updateColor`, `removeColor` | Quản lý màu sắc và mã màu hex (`hexCode`). |

#### B. Sản phẩm & Biến thể (`backend/src/routes/product.routes.ts`)
`GET` dùng `optionalAuth`; `POST/PUT/PATCH` yêu cầu `ADMIN`/`SALES`/`WAREHOUSE`; `DELETE /products/:id` chỉ `ADMIN`.

| Method | Endpoint | Controller | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | `productController.list` | Danh sách sản phẩm (tìm kiếm, lọc danh mục/hãng/NCC/giá/trạng thái, phân trang). |
| `GET` | `/api/v1/products/:id` | `productController.get` | Xem chi tiết sản phẩm kèm biến thể, giá khuyến mãi, điểm đánh giá. |
| `POST` | `/api/v1/products` | `productController.create` | Tạo sản phẩm mới. |
| `PUT` | `/api/v1/products/:id` | `productController.update` | Cập nhật thông tin sản phẩm (đổi giá sẽ tự ghi audit log qua trigger). |
| `PATCH` | `/api/v1/products/:id/active` | `productController.setActive` | Bật/tắt trạng thái kinh doanh (`isActive`). |
| `DELETE` | `/api/v1/products/:id` | `productController.remove` | Xóa mềm sản phẩm và toàn bộ biến thể con. |
| `POST` | `/api/v1/products/:id/variants/bulk` | `productController.bulkVariants` | Sinh hàng loạt biến thể theo tích Descartes `Size × Màu`. |
| `PUT` | `/api/v1/variants/:id` | `productController.updateVariant` | Sửa mã SKU của 1 biến thể. |
| `DELETE` | `/api/v1/variants/:id` | `productController.removeVariant` | Xóa mềm 1 biến thể. |

### 2.2. Backend Services
- **`catalogService` (`backend/src/services/catalog.service.ts`)**: `listCategories`, `createCategory`, `updateCategory`, `removeCategory`, `listBrands`, `createBrand`, `updateBrand`, `removeBrand`, `listSizes`, `createSize`, `updateSize`, `removeSize`, `listColors`, `createColor`, `updateColor`, `removeColor`. Sau ghi gọi `invalidateAfter` xóa cache `['products', 'inventory']`.
- **`productService` (`backend/src/services/product.service.ts`)**: `colorNameToSkuCode`, `list` (`searchCache`, `TTL 60s`), `getDetail`, `create`, `update`, `setActive`, `remove`, `bulkVariants`, `updateVariant`, `removeVariant`. Sau ghi gọi `invalidateAfter` xóa cache `['products', 'inventory', 'reviews']`.

### 2.3. Backend Repositories & Lệnh truy vấn SQL

#### A. `catalogRepository` (`backend/src/repositories/catalog.repository.ts`)
- **`listCategories()`**:
```sql
SELECT c.category_id AS categoryId, c.category_name AS categoryName,
       COALESCE(c.image_url, (
         SELECT TOP 1 p.image_url FROM products p
         WHERE p.category_id = c.category_id AND p.image_url IS NOT NULL AND p.is_deleted = 0
         ORDER BY p.product_id ASC
       )) AS imageUrl
FROM categories c WHERE c.is_deleted = 0 ORDER BY c.category_name ASC
```
- **`categoryNameExists` / `hasProductsInCategory` / `insertCategory` / `updateCategory` / `softDeleteCategory`**:
```sql
-- Kiểm tra trùng tên danh mục
SELECT 1 AS x FROM categories
WHERE category_name = @name AND is_deleted = 0 AND (@exclude IS NULL OR category_id <> @exclude)

-- Kiểm tra danh mục còn sản phẩm trước khi xóa
SELECT 1 AS x FROM products WHERE category_id = @id AND is_deleted = 0

-- Thêm danh mục
INSERT INTO categories (category_name, image_url) VALUES (@name, @imageUrl);
SELECT category_id AS categoryId, category_name AS categoryName, image_url AS imageUrl
FROM categories WHERE category_id = SCOPE_IDENTITY();

-- Cập nhật danh mục
UPDATE categories
SET category_name = @name,
    image_url = CASE WHEN @hasImg = 1 THEN @imageUrl ELSE image_url END
WHERE category_id = @id AND is_deleted = 0;

-- Xóa mềm danh mục
UPDATE categories SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE category_id = @id
```
- **Brands / Sizes / Colors (CRUD tương tự)**:
```sql
-- Brands
SELECT brand_id AS brandId, brand_name AS brandName FROM brands WHERE is_deleted = 0 ORDER BY brand_name ASC;
INSERT INTO brands (brand_name) VALUES (@name);
UPDATE brands SET brand_name = @name WHERE brand_id = @id AND is_deleted = 0;
UPDATE brands SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE brand_id = @id;

-- Sizes
SELECT size_id AS sizeId, size_label AS sizeLabel, sort_order AS sortOrder
FROM sizes WHERE is_deleted = 0 ORDER BY sort_order ASC, size_label ASC;
INSERT INTO sizes (size_label, sort_order) VALUES (@label, @sortOrder);
UPDATE sizes SET size_label = COALESCE(@label, size_label), sort_order = COALESCE(@sortOrder, sort_order)
WHERE size_id = @id AND is_deleted = 0;
UPDATE sizes SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE size_id = @id;

-- Colors
SELECT color_id AS colorId, color_name AS colorName, hex_code AS hexCode
FROM colors WHERE is_deleted = 0 ORDER BY color_name ASC;
INSERT INTO colors (color_name, hex_code) VALUES (@name, @hexCode);
UPDATE colors SET color_name = COALESCE(@name, color_name), hex_code = COALESCE(@hexCode, hex_code)
WHERE color_id = @id AND is_deleted = 0;
UPDATE colors SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE color_id = @id;
```

#### B. `productRepository` (`backend/src/repositories/product.repository.ts`)
- **`list(p)`** – Truy vấn danh sách sản phẩm kèm tồn kho, lượt bán thực tế, khuyến mãi hiệu lực và đánh giá:
```sql
-- Đếm tổng sản phẩm
SELECT COUNT(*) AS total
FROM products p
WHERE p.is_deleted = 0
  AND (@q IS NULL OR p.product_name COLLATE Vietnamese_CI_AI LIKE @qLike)
  AND (@catId IS NULL OR p.category_id = @catId)
  AND (@brandId IS NULL OR p.brand_id = @brandId)
  AND (@supId IS NULL OR p.supplier_id = @supId)
  AND (@isActive IS NULL OR p.is_active = @isActive)
  AND (@minPrice IS NULL OR p.current_price >= @minPrice)
  AND (@maxPrice IS NULL OR p.current_price <= @maxPrice)

-- Lấy danh sách sản phẩm
SELECT p.product_id AS productId, p.product_name AS productName,
       p.category_id AS categoryId, c.category_name AS categoryName,
       p.brand_id AS brandId, b.brand_name AS brandName,
       p.supplier_id AS supplierId, s.supplier_name AS supplierName,
       p.current_price AS currentPrice, p.unit, p.image_url AS imageUrl,
       p.is_active AS isActive,
       ISNULL(v.totalStock, 0) AS totalStock,
       ISNULL(v.variantCount, 0) AS variantCount,
       ISNULL(sold.soldCount, 0) AS soldCount,
       ISNULL(promo.discountPercent, 0) AS discountPercent,
       pr.avgRating,
       ISNULL(pr.reviewCount, 0) AS reviewCount
FROM products p
LEFT JOIN categories c ON c.category_id = p.category_id
LEFT JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN suppliers s ON s.supplier_id = p.supplier_id
OUTER APPLY (
  SELECT SUM(stock_quantity) AS totalStock, COUNT(*) AS variantCount
  FROM product_variants WHERE product_id = p.product_id AND is_deleted = 0
) v
OUTER APPLY (
  SELECT ISNULL(SUM(d.quantity), 0) AS soldCount
  FROM product_variants pv
  JOIN invoice_details d ON d.variant_id = pv.variant_id
  JOIN invoices i ON i.invoice_id = d.invoice_id
  WHERE pv.product_id = p.product_id AND i.is_deleted = 0 AND i.order_status <> 'CANCELLED'
) sold
OUTER APPLY (
  SELECT ISNULL(MAX(pp.discount_percent), 0) AS discountPercent
  FROM promotion_products pp
  JOIN promotions prm ON prm.promotion_id = pp.promotion_id
  WHERE pp.product_id = p.product_id AND prm.promo_type = 'PRODUCT'
    AND prm.is_active = 1 AND prm.is_deleted = 0
    AND CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATE) BETWEEN prm.start_date AND prm.end_date
) promo
OUTER APPLY (
  SELECT AVG(CAST(rating AS FLOAT)) AS avgRating, COUNT(*) AS reviewCount
  FROM product_reviews WHERE product_id = p.product_id AND is_deleted = 0 AND status = 'APPROVED'
) pr
WHERE p.is_deleted = 0
  AND (@q IS NULL OR p.product_name COLLATE Vietnamese_CI_AI LIKE @qLike)
  AND (@catId IS NULL OR p.category_id = @catId)
  AND (@brandId IS NULL OR p.brand_id = @brandId)
  AND (@supId IS NULL OR p.supplier_id = @supId)
  AND (@isActive IS NULL OR p.is_active = @isActive)
  AND (@minPrice IS NULL OR p.current_price >= @minPrice)
  AND (@maxPrice IS NULL OR p.current_price <= @maxPrice)
ORDER BY p.product_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
```

- **`findVariantsByProductId(productId)`**:
```sql
SELECT v.variant_id AS variantId, v.product_id AS productId, v.sku,
       v.stock_quantity AS stockQuantity, v.size_id AS sizeId, s.size_label AS sizeLabel,
       v.color_id AS colorId, c.color_name AS colorName, c.hex_code AS hexCode
FROM product_variants v
JOIN sizes s ON s.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE v.product_id = @id AND v.is_deleted = 0
ORDER BY s.sort_order ASC, s.size_label ASC, c.color_name ASC
```

- **`insert` / `update` / `setActive` / `softDelete` / `softDeleteVariantsByProductId`**:
```sql
-- Thêm sản phẩm
INSERT INTO products (product_name, category_id, brand_id, supplier_id, current_price, unit, description, image_url)
VALUES (@name, @cat, @brand, @sup, @price, @unit, @desc, @img);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;

-- Cập nhật sản phẩm
UPDATE products SET
  product_name = COALESCE(@name, product_name),
  category_id = CASE WHEN @catProvided = 1 THEN @cat ELSE category_id END,
  brand_id = CASE WHEN @brandProvided = 1 THEN @brand ELSE brand_id END,
  supplier_id = CASE WHEN @supProvided = 1 THEN @sup ELSE supplier_id END,
  current_price = COALESCE(@price, current_price),
  unit = COALESCE(@unit, unit),
  description = CASE WHEN @descProvided = 1 THEN @desc ELSE description END,
  image_url = CASE WHEN @imgProvided = 1 THEN @img ELSE image_url END
WHERE product_id = @id AND is_deleted = 0;

-- Ẩn/hiện sản phẩm
UPDATE products SET is_active = @active WHERE product_id = @id AND is_deleted = 0;

-- Xóa mềm sản phẩm & biến thể con
UPDATE products SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE product_id = @id;
UPDATE product_variants SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE product_id = @id AND is_deleted = 0;
```

- **`skuExists` / `insertVariant` / `updateVariantSku` / `softDeleteVariant`**:
```sql
-- Kiểm tra trùng SKU
SELECT 1 AS x FROM product_variants
WHERE sku = @sku AND is_deleted = 0 AND (@exclude IS NULL OR variant_id <> @exclude);

-- Thêm biến thể (tồn = 0)
INSERT INTO product_variants (product_id, size_id, color_id, sku, stock_quantity)
VALUES (@pid, @sid, @cid, @sku, 0);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;

-- Sửa SKU biến thể
UPDATE product_variants SET sku = @sku WHERE variant_id = @id AND is_deleted = 0;

-- Xóa mềm biến thể
UPDATE product_variants SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE variant_id = @id AND is_deleted = 0;
```

### 2.4. Admin Frontend (`admin/src/services/product.service.ts` & `admin/src/components/products/`, `catalog/`)
- **Services**: `productService` (`list`, `get`, `create`, `update`, `setActive`, `remove`, `bulkVariants`, `updateVariant`, `removeVariant`), `catalogService` (`list`, `create`, `update`, `remove`).
- **Components**: `CatalogManager.tsx`, `ProductManager.tsx`, `ProductFormModal.tsx`, `ProductDetailView.tsx`, `BulkVariantModal.tsx`.

---

## 3. M5 – Nhà cung cấp & Phiếu nhập kho (`suppliers`, `purchase_receipts`)

### 3.1. Backend API Endpoints
#### A. Nhà cung cấp (`backend/src/routes/supplier.routes.ts`)
`GET` cho `ADMIN`/`WAREHOUSE`/`SALES`; `POST/PUT/DELETE` cho `ADMIN`/`WAREHOUSE`.

| Method | Endpoint | Controller | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/suppliers` | `supplierController.list` | Danh sách nhà cung cấp (tìm kiếm theo tên/SĐT/email, phân trang). |
| `GET` | `/api/v1/suppliers/:id` | `supplierController.get` | Xem chi tiết 1 nhà cung cấp. |
| `POST` | `/api/v1/suppliers` | `supplierController.create` | Tạo nhà cung cấp mới. |
| `PUT` | `/api/v1/suppliers/:id` | `supplierController.update` | Cập nhật thông tin nhà cung cấp. |
| `DELETE` | `/api/v1/suppliers/:id` | `supplierController.remove` | Xóa mềm nhà cung cấp. |

#### B. Phiếu nhập kho (`backend/src/routes/receipt.routes.ts`)
`GET/POST` cho `ADMIN`/`WAREHOUSE`; `DELETE` chỉ `ADMIN`.

| Method | Endpoint | Controller | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/purchase-receipts` | `receiptController.list` | Danh sách phiếu nhập (lọc từ ngày–đến ngày, NCC, trạng thái). |
| `GET` | `/api/v1/purchase-receipts/:id` | `receiptController.get` | Xem chi tiết phiếu nhập kèm danh sách dòng hàng. |
| `POST` | `/api/v1/purchase-receipts` | `receiptController.create` | Lập phiếu nhập mới (trigger CSDL tự cộng tồn kho `IMPORT` và tính tổng tiền). |
| `DELETE` | `/api/v1/purchase-receipts/:id` | `receiptController.remove` | Hủy (xóa mềm) phiếu nhập, hoàn tác tồn kho `IMPORT_REVERSAL` và ghi audit log. |

### 3.2. Backend Services
- **`supplierService` (`backend/src/services/supplier.service.ts`)**: `list` (`searchCache`, `TTL 120s`), `getDetail`, `create`, `update`, `remove`, `invalidateAfter`.
- **`receiptService` (`backend/src/services/receipt.service.ts`)**: `list`, `getDetail`, `create` (gộp dòng trùng `variantId`, chạy transaction), `remove` (bắt lỗi `51011`, ghi audit), `invalidateAfter` (`['products', 'inventory']`).

### 3.3. Backend Repositories & Lệnh truy vấn SQL

#### A. `supplierRepository` (`backend/src/repositories/supplier.repository.ts`)
```sql
-- list (đếm & lấy trang)
SELECT COUNT(*) AS total FROM suppliers
WHERE is_deleted = 0
  AND (@q IS NULL OR supplier_name COLLATE Vietnamese_CI_AI LIKE @qLike OR phone LIKE @qLike OR email LIKE @qLike);

SELECT supplier_id AS supplierId, supplier_name AS supplierName, phone, email, address
FROM suppliers
WHERE is_deleted = 0
  AND (@q IS NULL OR supplier_name COLLATE Vietnamese_CI_AI LIKE @qLike OR phone LIKE @qLike OR email LIKE @qLike)
ORDER BY supplier_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;

-- findById
SELECT supplier_id AS supplierId, supplier_name AS supplierName, phone, email, address
FROM suppliers WHERE supplier_id = @id AND is_deleted = 0;

-- insert
INSERT INTO suppliers (supplier_name, phone, email, address)
VALUES (@name, @phone, @email, @address);
SELECT supplier_id AS supplierId, supplier_name AS supplierName, phone, email, address
FROM suppliers WHERE supplier_id = SCOPE_IDENTITY();

-- update
UPDATE suppliers SET
  supplier_name = COALESCE(@name, supplier_name),
  phone = CASE WHEN @phoneProvided = 1 THEN @phone ELSE phone END,
  email = CASE WHEN @emailProvided = 1 THEN @email ELSE email END,
  address = CASE WHEN @addrProvided = 1 THEN @address ELSE address END
WHERE supplier_id = @id AND is_deleted = 0;

-- softDelete
UPDATE suppliers SET is_deleted = 1, deleted_at = SYSUTCDATETIME() WHERE supplier_id = @id;
```

#### B. `receiptRepository` (`backend/src/repositories/receipt.repository.ts`)
```sql
-- list (lấy trang phiếu nhập)
SELECT r.receipt_id AS receiptId, r.receipt_date AS receiptDate,
       r.total_amount AS totalAmount, r.supplier_id AS supplierId,
       s.supplier_name AS supplierName, r.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS employeeName,
       COUNT(d.variant_id) AS itemCount,
       ISNULL(SUM(d.quantity), 0) AS totalQuantity,
       r.is_deleted AS isDeleted
FROM purchase_receipts r
JOIN suppliers s ON s.supplier_id = r.supplier_id
JOIN employees e ON e.employee_id = r.employee_id
LEFT JOIN purchase_receipt_details d ON d.receipt_id = r.receipt_id
WHERE (@supId IS NULL OR r.supplier_id = @supId)
  AND (@from IS NULL OR r.receipt_date >= @from)
  AND (@to IS NULL OR r.receipt_date <= @to)
  AND (@isDel IS NULL OR r.is_deleted = @isDel)
GROUP BY r.receipt_id, r.receipt_date, r.total_amount, r.supplier_id,
         s.supplier_name, r.employee_id, e.last_name, e.first_name, r.is_deleted
ORDER BY r.receipt_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;

-- findLinesByReceiptId (chi tiết các dòng hàng)
SELECT d.variant_id AS variantId, v.sku, p.product_name AS productName,
       s.size_label AS sizeLabel, c.color_name AS colorName, p.unit,
       d.quantity, d.import_price AS importPrice, d.line_total AS lineTotal
FROM purchase_receipt_details d
JOIN product_variants v ON v.variant_id = d.variant_id
JOIN products p ON p.product_id = v.product_id
JOIN sizes s ON s.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE d.receipt_id = @id
ORDER BY v.sku ASC;

-- insertReceipt & insertReceiptLine
INSERT INTO purchase_receipts (supplier_id, employee_id) VALUES (@supId, @empId);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;

INSERT INTO purchase_receipt_details (receipt_id, variant_id, quantity, import_price)
VALUES (@rid, @vid, @qty, @price);

-- softDelete & recordCancelAudit
UPDATE purchase_receipts SET is_deleted = 1, deleted_at = SYSUTCDATETIME()
WHERE receipt_id = @id AND is_deleted = 0;

INSERT INTO audit_logs (actor_user_id, action_type, entity_type, entity_id, old_values, new_values, reason)
VALUES (@uid, 'RECEIPT_CANCEL', 'purchase_receipts', @id, '{"is_deleted":0}', '{"is_deleted":1}', @reason);
```

### 3.4. Admin Frontend (`admin/src/services/inventory.service.ts` & `admin/src/components/receipts/`, `suppliers/`)
- **Services**: `supplierService` (`list`, `create`, `update`, `remove`), `receiptService` (`list`, `get`, `create`, `remove`).
- **Components**: `ReceiptManager.tsx`, `ReceiptCreateModal.tsx`, `ReceiptDetailModal.tsx`.

---

## 4. M6 – Tồn kho, Thẻ kho & Điều chỉnh tồn (`inventory`)

### 4.1. Backend API Endpoints (`backend/src/routes/inventory.routes.ts`)
| Method | Endpoint | Quyền | Controller | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/inventory` | `ADMIN`, `WAREHOUSE`, `SALES` | `inventoryController.list` | Danh sách tồn kho theo biến thể (tìm tên/SKU không dấu, lọc sắp hết hàng, lọc theo NCC). |
| `GET` | `/api/v1/inventory/low-stock` | `ADMIN`, `WAREHOUSE` | `inventoryController.lowStock` | Lấy danh sách toàn bộ biến thể có tồn kho $\le$ ngưỡng (`threshold`). |
| `GET` | `/api/v1/inventory/:id/ledger` | `ADMIN`, `WAREHOUSE` | `inventoryController.ledger` | Xem thẻ kho (lịch sử biến động nhập/xuất/điều chỉnh) của 1 biến thể theo khoảng ngày. |
| `POST` | `/api/v1/inventory/adjust` | `ADMIN`, `WAREHOUSE` | `inventoryController.adjust` | Điều chỉnh tồn kho thủ công (kiểm kê, hỏng, mất mát) qua Stored Procedure `sp_adjust_stock`. |

### 4.2. Backend Service (`backend/src/services/inventory.service.ts`)
- `inventoryService.list(q)`: Trả danh sách tồn kho có phân trang, tích hợp `searchCache` (`TTL 20s`).
- `inventoryService.lowStock(threshold)`: Lấy danh sách hàng sắp hết.
- `inventoryService.ledger(variantId, q)`: Lấy lịch sử sổ cái tồn kho kèm thông tin biến thể.
- `inventoryService.adjust(actor, input)`: Kiểm tra biến thể tồn tại, gọi `sp_adjust_stock`, bắt mã lỗi `51011` nếu tồn kho không đủ.
- `invalidateAfter`: Xóa cache `['products', 'inventory']` sau `adjust`.

### 4.3. Backend Repository & Lệnh truy vấn SQL (`backend/src/repositories/inventory.repository.ts`)

- **`listStock(f)`** – Truy vấn tồn kho theo biến thể:
```sql
SELECT v.variant_id AS variantId, p.product_id AS productId, v.sku, v.stock_quantity AS stockQuantity,
       p.product_name AS productName, p.image_url AS imageUrl, p.is_active AS isActive,
       cat.category_name AS categoryName, b.brand_name AS brandName,
       sz.size_label AS sizeLabel, c.color_name AS colorName, c.hex_code AS hexCode,
       p.supplier_id AS supplierId, sup.supplier_name AS supplierName
FROM product_variants v
JOIN products p ON p.product_id = v.product_id
LEFT JOIN categories cat ON cat.category_id = p.category_id
LEFT JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN suppliers sup ON sup.supplier_id = p.supplier_id
JOIN sizes sz ON sz.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE v.is_deleted = 0 AND p.is_deleted = 0
  AND (@pattern IS NULL OR p.product_name COLLATE Vietnamese_CI_AI LIKE @pattern ESCAPE '\' OR v.sku COLLATE Vietnamese_CI_AI LIKE @pattern ESCAPE '\')
  AND (@lowStockOnly = 0 OR v.stock_quantity <= @threshold)
  AND (@supId IS NULL OR p.supplier_id = @supId)
ORDER BY v.variant_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
```

- **`listLowStock(threshold)`** – Danh sách biến thể sắp hết hàng:
```sql
SELECT v.variant_id AS variantId, p.product_id AS productId, v.sku, v.stock_quantity AS stockQuantity,
       p.product_name AS productName, p.image_url AS imageUrl, p.is_active AS isActive,
       cat.category_name AS categoryName, b.brand_name AS brandName,
       sz.size_label AS sizeLabel, c.color_name AS colorName, c.hex_code AS hexCode,
       p.supplier_id AS supplierId, sup.supplier_name AS supplierName
FROM product_variants v
JOIN products p ON p.product_id = v.product_id
LEFT JOIN categories cat ON cat.category_id = p.category_id
LEFT JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN suppliers sup ON sup.supplier_id = p.supplier_id
JOIN sizes sz ON sz.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE v.is_deleted = 0 AND p.is_deleted = 0 AND v.stock_quantity <= @threshold
ORDER BY v.stock_quantity ASC
```

- **`listLedger(f)`** – Truy vấn thẻ kho (`inventory_transactions`):
```sql
SELECT l.transaction_id AS transactionId, l.transaction_type AS transactionType,
       l.quantity_change AS quantityChange, l.stock_before AS stockBefore, l.stock_after AS stockAfter,
       l.reason, l.created_at AS createdAt, l.purchase_receipt_id AS purchaseReceiptId,
       l.invoice_id AS invoiceId, l.return_id AS returnId,
       COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))), N''), u.username) AS createdByName
FROM inventory_transactions l
LEFT JOIN users u ON u.user_id = l.created_by
LEFT JOIN employees e ON e.employee_id = u.employee_id
WHERE l.variant_id = @variantId
  AND (@fromUtc IS NULL OR l.created_at >= @fromUtc)
  AND (@toUtc IS NULL OR l.created_at < @toUtc)
ORDER BY l.transaction_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
```

- **`adjustStock(variantId, quantityChange, reason, userId)`** – Gọi Stored Procedure điều chỉnh tồn kho:
```sql
EXEC dbo.sp_adjust_stock
  @variant_id = @variantId,
  @quantity_change = @quantityChange,
  @reason = @reason,
  @user_id = @userId;
```

### 4.4. Admin Frontend (`admin/src/services/inventory.service.ts` & `admin/src/components/inventory/`)
- **Service (`inventoryService`)**: `list`, `lowStock`, `ledger`, `adjust`.
- **Components**: `InventoryManager.tsx`, `LedgerModal.tsx`, `StockAdjustModal.tsx`.

---

## 5. M15 – Báo cáo & Thống kê (`reports`)

### 5.1. Backend API Endpoints (`backend/src/routes/report.routes.ts`)
Mọi endpoint hỗ trợ trả về JSON hoặc tải file Excel khi truyền `?format=xlsx`.

| Method | Endpoint | Quyền | Controller | Mô tả báo cáo |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reports/revenue` | `ADMIN` | `reportController.revenue` | Doanh thu gộp, hoàn tiền và doanh thu thuần theo ngày/tháng. |
| `GET` | `/api/v1/reports/top-products` | `ADMIN`, `SALES` | `reportController.topProducts` | Top sản phẩm bán chạy theo số lượng hoặc doanh thu. |
| `GET` | `/api/v1/reports/orders` | `ADMIN`, `SALES` | `reportController.orders` | Thống kê số lượng đơn theo trạng thái và số đơn `PENDING` quá hạn > 24h. |
| `GET` | `/api/v1/reports/stock` | `ADMIN`, `WAREHOUSE` | `reportController.stock` | Cảnh báo tồn kho: hàng sắp hết (`lowStock`) và hàng tồn lâu (`staleStock`). |
| `GET` | `/api/v1/reports/inventory-movement` | `ADMIN`, `WAREHOUSE` | `reportController.inventoryMovement` | Báo cáo Nhập – Xuất – Tồn (tồn đầu, nhập, xuất, tồn cuối). |
| `GET` | `/api/v1/reports/top-customers` | `ADMIN` | `reportController.topCustomers` | Top khách hàng mua nhiều nhất trong kỳ. |
| `GET` | `/api/v1/reports/employees` | `ADMIN` | `reportController.employees` | Doanh số bán hàng theo từng nhân viên. |
| `GET` | `/api/v1/reports/returns` | `ADMIN` | `reportController.returns` | Thống kê tỷ lệ đổi/trả hàng theo sản phẩm. |
| `GET` | `/api/v1/reports/locations` | `ADMIN` | `reportController.locations` | Thống kê đơn hàng và doanh thu theo Tỉnh/Thành phố. |
| `GET` | `/api/v1/reports/financial-matrix` | `ADMIN` | `reportController.financialMatrix` | Ma trận Thu – Chi – Lợi nhuận theo 4 Quý trong năm. |
| `GET` | `/api/v1/reports/employee-matrix` | `ADMIN` | `reportController.employeeMatrix` | Ma trận doanh số Nhân viên theo 4 Quý trong năm. |
| `GET` | `/api/v1/reports/customer-matrix` | `ADMIN` | `reportController.customerMatrix` | Ma trận doanh số Khách hàng qua 3 năm liên tiếp. |
| `GET` | `/api/v1/reports/product-matrix` | `ADMIN` | `reportController.productMatrix` | Ma trận doanh thu từng Sản phẩm theo 4 Quý trong năm. |
| `GET` | `/api/v1/reports/:key` | `ADMIN`, `SALES`, `WAREHOUSE` | `reportController.exportByKey` | Endpoint xuất file Excel (`.xlsx`) theo khóa báo cáo `key`. |

### 5.2. Backend Service (`backend/src/services/report.service.ts`)
- Các hàm lấy dữ liệu: `getRevenue`, `getTopProducts`, `getOrders`, `getStock`, `getInventoryMovement`, `getTopCustomers`, `getEmployeeSales`, `getReturns`, `getLocationReport`, `getFinancialMatrix`, `getEmployeeSalesMatrix`, `getCustomerSalesMatrix`, `getProductSalesMatrix`.
- `exportExcel(key, queryParams)`: Dùng thư viện `ExcelJS` tạo workbook `.xlsx` cho toàn bộ 13 loại báo cáo.

### 5.3. Backend Repository & Lệnh truy vấn SQL (`backend/src/repositories/report.repository.ts`)

- **`getRevenue(from, to, groupBy)`** – Doanh thu thuần theo ngày/tháng (GMT+7):
```sql
-- Doanh thu gộp từ hóa đơn đã giao
SELECT FORMAT(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt) AS period,
       COUNT(*) AS orders,
       ISNULL(SUM(i.amount_payable), 0) AS grossRevenue
FROM invoices i
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
  AND i.invoice_date >= @from AND i.invoice_date <= @to
GROUP BY FORMAT(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt)
ORDER BY period ASC;

-- Tổng tiền hoàn trả thành công
SELECT FORMAT(r.completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt) AS period,
       ISNULL(SUM(r.amount), 0) AS refunded
FROM refunds r
WHERE r.status = 'SUCCESS' AND r.is_deleted = 0
  AND r.completed_at >= @from AND r.completed_at <= @to
GROUP BY FORMAT(r.completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time', @fmt);
```

- **`getTopProducts(from, to, limit, by)`** – Top sản phẩm bán chạy:
```sql
SELECT TOP (@limit)
  p.product_id AS productId, p.product_name AS productName, p.image_url AS imageUrl,
  ISNULL(SUM(d.quantity), 0) AS quantity,
  ISNULL(SUM(d.line_total), 0) AS revenue
FROM invoice_details d
JOIN invoices i ON i.invoice_id = d.invoice_id
JOIN product_variants v ON v.variant_id = d.variant_id
JOIN products p ON p.product_id = v.product_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
  AND i.invoice_date >= @from AND i.invoice_date <= @to
GROUP BY p.product_id, p.product_name, p.image_url
ORDER BY quantity DESC -- hoặc revenue DESC
```

- **`getOrdersReport(from, to)`** – Trạng thái đơn hàng & đơn quá hạn > 24h:
```sql
SELECT order_status AS status, COUNT(*) AS count
FROM invoices
WHERE is_deleted = 0 AND invoice_date >= @from AND invoice_date <= @to
GROUP BY order_status;

SELECT COUNT(*) AS count
FROM invoices
WHERE order_status = 'PENDING' AND is_deleted = 0
  AND invoice_date < DATEADD(HOUR, -24, SYSUTCDATETIME());
```

- **`getStockReport(threshold, staleDays)`** – Cảnh báo hàng sắp hết & hàng tồn lâu:
```sql
-- Hàng sắp hết (lowStock)
SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
       s.size_label AS sizeLabel, c.color_name AS colorName, v.stock_quantity AS stockQuantity,
       (SELECT MAX(created_at) FROM inventory_transactions WHERE variant_id = v.variant_id) AS lastMovementAt
FROM product_variants v
JOIN products p ON p.product_id = v.product_id
JOIN sizes s ON s.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE v.is_deleted = 0 AND p.is_deleted = 0 AND v.stock_quantity <= @threshold
ORDER BY v.stock_quantity ASC;

-- Hàng tồn lâu không biến động (staleStock)
SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
       s.size_label AS sizeLabel, c.color_name AS colorName, v.stock_quantity AS stockQuantity,
       m.lastMovementAt
FROM product_variants v
JOIN products p ON p.product_id = v.product_id
JOIN sizes s ON s.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
OUTER APPLY (
  SELECT MAX(created_at) AS lastMovementAt
  FROM inventory_transactions WHERE variant_id = v.variant_id
) m
WHERE v.is_deleted = 0 AND p.is_deleted = 0 AND v.stock_quantity > 0
  AND (m.lastMovementAt IS NULL OR m.lastMovementAt < DATEADD(DAY, -@staleDays, SYSUTCDATETIME()))
ORDER BY m.lastMovementAt ASC, v.stock_quantity DESC;
```

- **`getInventoryMovement(from, to)`** – Báo cáo Nhập – Xuất – Tồn:
```sql
SELECT v.variant_id AS variantId, v.sku, p.product_name AS productName,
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
ORDER BY v.variant_id ASC
```

- **`getTopCustomers(from, to, limit)`** – Top khách hàng:
```sql
SELECT TOP (@limit)
  c.customer_id AS customerId,
  LTRIM(RTRIM(CONCAT(c.last_name, N' ', c.first_name))) AS fullName,
  c.phone,
  COUNT(i.invoice_id) AS orders,
  ISNULL(SUM(i.amount_payable), 0) AS totalPurchased
FROM customers c
JOIN invoices i ON i.customer_id = c.customer_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
  AND i.invoice_date >= @from AND i.invoice_date <= @to
GROUP BY c.customer_id, c.last_name, c.first_name, c.phone
ORDER BY totalPurchased DESC
```

- **`getEmployeeSales(from, to)`** – Doanh số nhân viên:
```sql
SELECT e.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
       COUNT(i.invoice_id) AS orders,
       ISNULL(SUM(i.amount_payable), 0) AS revenue
FROM employees e
JOIN invoices i ON i.employee_id = e.employee_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
  AND i.invoice_date >= @from AND i.invoice_date <= @to
GROUP BY e.employee_id, e.last_name, e.first_name
ORDER BY revenue DESC
```

- **`getReturns(from, to)`** – Tỷ lệ đổi/trả hàng theo sản phẩm:
```sql
SELECT p.product_id AS productId, p.product_name AS productName,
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
ORDER BY returnedQuantity DESC, soldQuantity DESC
```

- **`getLocationReport(from, to, limit)`** – Thống kê theo Tỉnh/Thành phố:
```sql
SELECT TOP (@limit)
  COALESCE(NULLIF(LTRIM(RTRIM(ca.province)), ''), N'Khác / Chưa rõ') AS province,
  COUNT(DISTINCT i.invoice_id) AS orders,
  ISNULL(SUM(i.amount_payable), 0) AS revenue
FROM invoices i
LEFT JOIN customer_addresses ca ON ca.address_id = i.shipping_address_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0
  AND i.invoice_date >= @from AND i.invoice_date <= @to
GROUP BY COALESCE(NULLIF(LTRIM(RTRIM(ca.province)), ''), N'Khác / Chưa rõ')
ORDER BY revenue DESC
```

- **`getFinancialMatrix(year)`** – Ma trận Thu – Chi – Lợi nhuận theo 4 Quý:
```sql
-- Tổng thu theo Quý
SELECT DATEPART(QUARTER, i.invoice_date) AS q, ISNULL(SUM(i.amount_payable), 0) AS revenue
FROM invoices i
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND YEAR(i.invoice_date) = @year
GROUP BY DATEPART(QUARTER, i.invoice_date);

-- Tổng chi (nhập hàng) theo Quý
SELECT DATEPART(QUARTER, pr.receipt_date) AS q, ISNULL(SUM(pr.total_amount), 0) AS expense
FROM purchase_receipts pr
WHERE pr.is_deleted = 0 AND YEAR(pr.receipt_date) = @year
GROUP BY DATEPART(QUARTER, pr.receipt_date);
```

- **`getEmployeeSalesMatrix(year)`** – Ma trận doanh số Nhân viên theo Quý:
```sql
SELECT e.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
       ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 1 THEN i.amount_payable ELSE 0 END), 0) AS q1,
       ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 2 THEN i.amount_payable ELSE 0 END), 0) AS q2,
       ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 3 THEN i.amount_payable ELSE 0 END), 0) AS q3,
       ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 4 THEN i.amount_payable ELSE 0 END), 0) AS q4,
       ISNULL(SUM(i.amount_payable), 0) AS total
FROM employees e
JOIN invoices i ON i.employee_id = e.employee_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND e.is_deleted = 0
  AND YEAR(i.invoice_date) = @year
GROUP BY e.employee_id, e.last_name, e.first_name
ORDER BY total DESC
```

- **`getCustomerSalesMatrix(year)`** – Ma trận doanh số Khách hàng qua 3 năm (`@y1`, `@y2`, `@y3`):
```sql
SELECT TOP 50
  c.customer_id AS customerId,
  LTRIM(RTRIM(CONCAT(c.last_name, N' ', c.first_name))) AS fullName,
  c.phone,
  ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y1 THEN i.amount_payable ELSE 0 END), 0) AS val1,
  ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y2 THEN i.amount_payable ELSE 0 END), 0) AS val2,
  ISNULL(SUM(CASE WHEN YEAR(i.invoice_date) = @y3 THEN i.amount_payable ELSE 0 END), 0) AS val3,
  ISNULL(SUM(i.amount_payable), 0) AS total
FROM customers c
JOIN invoices i ON i.customer_id = c.customer_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND c.is_deleted = 0
  AND YEAR(i.invoice_date) IN (@y1, @y2, @y3)
GROUP BY c.customer_id, c.last_name, c.first_name, c.phone
ORDER BY total DESC
```

- **`getProductSalesMatrix(year)`** – Ma trận doanh thu Sản phẩm theo 4 Quý:
```sql
SELECT TOP 100
  p.product_id AS productId, p.product_name AS productName, p.image_url AS imageUrl,
  ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 1 THEN d.line_total ELSE 0 END), 0) AS q1,
  ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 2 THEN d.line_total ELSE 0 END), 0) AS q2,
  ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 3 THEN d.line_total ELSE 0 END), 0) AS q3,
  ISNULL(SUM(CASE WHEN DATEPART(QUARTER, i.invoice_date) = 4 THEN d.line_total ELSE 0 END), 0) AS q4,
  ISNULL(SUM(d.line_total), 0) AS total
FROM products p
JOIN product_variants v ON v.product_id = p.product_id
JOIN invoice_details d ON d.variant_id = v.variant_id
JOIN invoices i ON i.invoice_id = d.invoice_id
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND p.is_deleted = 0
  AND YEAR(i.invoice_date) = @year
GROUP BY p.product_id, p.product_name, p.image_url
ORDER BY total DESC
```

### 5.4. Admin Frontend (`admin/src/services/report.service.ts` & `admin/src/components/reports/ReportsManager.tsx`)
- **Service (`reportService`)**: `revenue`, `topProducts`, `orders`, `stock`, `inventoryMovement`, `topCustomers`, `employees`, `returns`, `locations`, `financialMatrix`, `employeeMatrix`, `customerMatrix`, `productMatrix`, `exportExcel`.
- **Component (`ReportsManager.tsx`)**: Phân quyền tab theo `role` (`ADMIN`: 13 tab; `WAREHOUSE`: 2 tab; `SALES`: 2 tab), bộ lọc nhanh (`Hôm nay`, `7 ngày qua`, `Tháng này`, `Tháng trước`), chọn năm cho ma trận, phân trang client (`useClientPagination`), xuất Excel (`.xlsx`), đọc/chỉnh sửa dữ liệu Excel kèm vẽ biểu đồ, và in PDF báo cáo.

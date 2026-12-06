# TÀI LIỆU CHUẨN BỊ VẤN ĐÁP — PHÂN HỆ M3, M4, M5, M6 & M15

**Dự án:** Shoes Store Application (Hệ thống Quản lý Cửa hàng Bán Giày)  
**Công nghệ:** React + TypeScript + Vite (Admin Web) · Expo React Native (Mobile) · Node.js + Express + TypeScript (Backend) · Microsoft SQL Server (`mssql`)  
**Phạm vi tài liệu:**
- **M3:** Quản lý tài khoản nhân viên
- **M4:** Quản lý sản phẩm, biến thể & danh mục (Danh mục, Thương hiệu, Size, Màu sắc)
- **M5:** Quản lý nhà cung cấp & phiếu nhập kho
- **M6:** Quản lý tồn kho, kiểm kê & thẻ kho (sổ cái tồn kho)
- **M15:** Báo cáo & thống kê (5 bảng ma trận, biểu đồ Recharts, xuất Excel, in PDF)
- **Kiến trúc hệ thống:** Mô hình 3 lớp / MVC mở rộng, kết nối CSDL, Transaction, Trigger & kỹ thuật **Main–Subform**

---

## MỤC LỤC

1. [Kiến trúc 3 lớp / MVC hoạt động như thế nào trong dự án](#1-kiến-trúc-3-lớp--mvc-hoạt-động-như-thế-nào-trong-dự-án)
2. [Các hàm kết nối CSDL, Transaction & Session Context](#2-các-hàm-kết-nối-csdl-transaction--session-context)
3. [Danh sách các thực thể (Entities) quản lý được](#3-danh-sách-các-thực-thể-entities-quản-lý-được)
4. [Tổng hợp câu truy vấn SQL & hàm quan trọng theo từng phân hệ](#4-tổng-hợp-câu-truy-vấn-sql--hàm-quan-trọng-theo-từng-phân-hệ)
   - [4.1. Phân hệ M3 — Quản lý nhân viên](#41-phân-hệ-m3--quản-lý-nhân-viên)
   - [4.2. Phân hệ M4 — Sản phẩm, biến thể, danh mục & xử lý nhiều ảnh](#42-phân-hệ-m4--sản-phẩm-biến-thể-danh-mục--xử-lý-nhiều-ảnh)
   - [4.3. Phân hệ M5 — Nhà cung cấp & phiếu nhập kho](#43-phân-hệ-m5--nhà-cung-cấp--phiếu-nhập-kho)
   - [4.4. Phân hệ M6 — Tồn kho, kiểm kê & sổ cái kho](#44-phân-hệ-m6--tồn-kho-kiểm-kê--sổ-cái-kho)
   - [4.5. Phân hệ M15 — Các câu truy vấn báo cáo & thống kê](#45-phân-hệ-m15--các-câu-truy-vấn-báo-cáo--thống-kê)
5. [Chi tiết Code phân hệ Thống kê (M15)](#5-chi-tiết-code-phân-hệ-thống-kê-m15)
6. [Hàm & kỹ thuật tạo Main–Subform (Master–Detail)](#6-hàm--kỹ-thuật-tạo-mainsubform-masterdetail)
7. [Bộ câu hỏi vấn đáp thường gặp & gợi ý trả lời](#7-bộ-câu-hỏi-vấn-đáp-thường-gặp--gợi-ý-trả-lời)

---

## 1. KIẾN TRÚC 3 LỚP / MVC HOẠT ĐỘNG NHƯ THẾ NÀO TRONG DỰ ÁN

Hệ thống áp dụng **kiến trúc 3 lớp (3-Tier / 3-Layer Architecture)** kết hợp biến thể **MVC phía Backend (Route – Controller – Service – Repository)** để tách biệt rõ ràng giữa giao diện, xử lý nghiệp vụ và truy cập dữ liệu.

### 1.1. Sơ đồ luồng xử lý Request – Response

![Sơ đồ luồng xử lý Request – Response](./so_do_luong_xu_ly.png)

```mermaid
flowchart LR
    subgraph P["1. Presentation Layer (View / Client)"]
        FE1["Admin Web\n(React + Vite + Recharts)"]
        FE2["Mobile App\n(Expo React Native)"]
        API["Axios Client (api.ts)\nGắn Bearer JWT + Auto Refresh"]
        FE1 --> API
        FE2 --> API
    end

    subgraph B["2. Application / Business Layer (Backend Express)"]
        RT["Routes (*.routes.ts)\nĐịnh tuyến RESTful /api/v1/..."]
        MW["Middleware Chain\nauthenticate → requireRole → validate"]
        CT["Controller (*.controller.ts)\nNhận req, gọi Service, trả res"]
        SV["Service (*.service.ts)\nLogic nghiệp vụ, Transaction, setActor"]
        RT --> MW --> CT --> SV
    end

    subgraph D["3. Data Access Layer & Database (Model / DAL)"]
        RP["Repository (*.repository.ts)\nCâu lệnh T-SQL tham số hóa"]
        DB["database.ts\ngetPool · query · withTransaction"]
        SQL["SQL Server (ShoeStore)\nTables · Views · SP · Triggers"]
        RP --> DB --> SQL
    end

    API -- "HTTP JSON / XLSX" --> RT
    SV --> RP
    SQL -- "Recordset / Scope Identity" --> RP
    CT -- "JSON / Excel Buffer" --> API
```

### 1.2. Ánh xạ giữa 3-Layer và MVC trong mã nguồn thực tế

| Tầng 3-Layer | Vai trò MVC | Thư mục / File trong dự án | Trách nhiệm cốt lõi |
| :--- | :--- | :--- | :--- |
| **Presentation (Giao diện)** | **View** | `admin/src/pages/`, `admin/src/components/`, `mobile/src/app/` | Render giao diện, thu thập input, gọi API qua `admin/src/services/*.service.ts` (Axios) và hiển thị biểu đồ / bảng / Main–Subform. |
| **Routing & Guard** | **Front Controller** | `backend/src/routes/*.routes.ts`, `backend/src/middleware/` | Khai báo endpoint REST (`/api/v1/products`, `/api/v1/reports/...`), kiểm tra xác thực JWT (`authenticate`), phân quyền RBAC (`requireRole`), kiểm tra schema đầu vào bằng Zod (`validate`). |
| **Business Logic** | **Controller + Service** | `backend/src/controllers/*.controller.ts`, `backend/src/services/*.service.ts` | **Controller** mỏng: bóc tách `req.params`, `req.query`, `req.body`, `req.user` rồi trả HTTP status/JSON/file.<br>**Service** chứa nghiệp vụ: kiểm tra ràng buộc (trùng SĐT, trùng SKU, còn đơn đang chạy...), mở `withTransaction`, gọi `setActor`, điều phối nhiều repository. |
| **Data Access (DAL)** | **Model / Repository** | `backend/src/repositories/*.repository.ts`, `backend/src/config/database.ts`, `backend/src/types/*.types.ts` | Chỉ chứa các câu SQL thuần (`T-SQL`) có tham số hóa (`@param`), chuyển đổi kiểu dữ liệu (`Number`, `Boolean`, `Date`), KHÔNG chứa logic HTTP hay nghiệp vụ phức tạp. |
| **Database Engine** | **Integrity Layer** | `database/shoestore_schema.sql` | Bảo toàn tính toàn vẹn dữ liệu ở tầng thấp nhất bằng `CHECK`, Filtered `UNIQUE INDEX`, **Stored Procedure** (`sp_adjust_stock`, `sp_change_order_status`), **Trigger** tự động cập nhật tồn kho & ghi `audit_logs`. |

### 1.3. Chuỗi Middleware bảo mật thực tế

- **`authenticate`** (`backend/src/middleware/auth.middleware.ts`): Đọc header `Authorization: Bearer <token>`, gọi `verifyAccessToken()` giải mã JWT, gắn payload `{ userId, role, employeeId, customerId }` vào `req.user`. Nếu hết hạn trả `401 TOKEN_EXPIRED`, sai token trả `401 TOKEN_INVALID`.
- **`requireRole(...roles)`** (`backend/src/middleware/role.middleware.ts`): Kiểm tra `roles.includes(req.user.role)`. Không đủ quyền trả `403 Forbidden`.
- **`validate(zodSchema, target)`** (`backend/src/middleware/validate.middleware.ts`): Parse & sanitize `req.body` / `req.query` / `req.params` bằng thư viện **Zod** trước khi vào Controller.
- **`asyncHandler(fn)`** (`backend/src/utils/asyncHandler.ts`): Bọc hàm `async`, tự động chuyển mọi ngoại lệ (kể cả `AppError` hoặc lỗi `THROW` từ SQL Trigger) sang `errorHandler` trung tâm.

### 1.4. Ví dụ luồng chạy End-to-End (Tạo phiếu nhập kho — M5)

1. **View (`ReceiptCreateModal.tsx`)**: Nhân viên kho chọn Nhà cung cấp, thêm các dòng biến thể `(variantId, quantity, importPrice)` và bấm **Lưu**.
2. **Service Frontend (`inventory.service.ts`)**: Gọi `POST /api/v1/receipts` kèm JWT trong header.
3. **Route + Middleware (`receipt.routes.ts`)**: `authenticate` $\rightarrow$ `requireRole(ADMIN, WAREHOUSE)` $\rightarrow$ `validate(createReceiptSchema, 'body')`.
4. **Controller (`receipt.controller.ts`)**: Lấy `req.user` và `req.body`, gọi `receiptService.create(req.user, req.body)`.
5. **Service (`receipt.service.ts`)**:
   - Kiểm tra NCC tồn tại (`supplierRepository.findById`), gộp các dòng trùng `variantId`, kiểm tra từng biến thể tồn tại.
   - Mở `withTransaction(async (tx) => { ... })`.
   - Gọi `await setActor(tx, actor.userId)` để nạp `user_id` vào `SESSION_CONTEXT` của SQL Server.
   - Gọi `receiptRepository.insertReceipt(..., tx)` và lặp `receiptRepository.insertReceiptLine(..., tx)`.
6. **SQL Server Trigger**:
   - Ngay khi `INSERT INTO purchase_receipt_details`, trigger `trg_receipt_details_ai` tự động chèn dòng `IMPORT` vào `inventory_transactions` và tính lại `purchase_receipts.total_amount`.
   - Khi chèn `inventory_transactions`, trigger `trg_invtx_apply` khóa dòng biến thể `WITH (UPDLOCK, HOLDLOCK)`, tính `stock_before` / `stock_after`, mở cổng `SESSION_CONTEXT(N'stock_apply') = 1` và cộng dồn `product_variants.stock_quantity`.
7. **Commit & Response**: Nếu toàn bộ thành công $\rightarrow$ `tx.commit()` $\rightarrow$ trả về JSON chi tiết phiếu nhập (`201 Created`). Nếu bất kỳ bước nào lỗi $\rightarrow$ `tx.rollback()`, CSDL hoàn toàn không bị lệch.

---

## 2. CÁC HÀM KẾT NỐI CSDL, TRANSACTION & SESSION CONTEXT

### 2.1. Module kết nối CSDL (`backend/src/config/database.ts`)

File `database.ts` cung cấp 3 hàm nền tảng dùng chung cho toàn bộ các Repository và Service:

```ts
export type SqlType = sql.ISqlType | (() => sql.ISqlType);
export type Param = [type: SqlType, value: unknown];
export type Executor = sql.ConnectionPool | sql.Transaction;

let pool: sql.ConnectionPool | null = null;

// 1. Singleton Connection Pool (tối đa 10 kết nối đồng thời, tự đóng sau 30s nhàn rỗi)
export async function getPool(): Promise<sql.ConnectionPool> {
  if (!pool) {
    pool = await new sql.ConnectionPool({
      server: env.DB_SERVER,
      port: env.DB_PORT,
      database: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      options: {
        encrypt: env.DB_ENCRYPT === 'true',
        trustServerCertificate: env.DB_TRUST_SERVER_CERT === 'true',
      },
      pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    }).connect();
  }
  return pool;
}

// 2. Hàm truy vấn tham số hóa (Parameterized Query) — chống SQL Injection 100%
export async function query<T = Record<string, any>>(
  text: string,
  params: Record<string, Param> = {},
  exec?: Executor,
): Promise<sql.IResult<T>> {
  const target = exec ?? (await getPool());
  const request = new sql.Request(target as sql.ConnectionPool);
  for (const [name, [type, value]] of Object.entries(params)) {
    request.input(name, type as sql.ISqlType, value);
  }
  return request.query<T>(text);
}

// 3. Hàm bao bọc Transaction (đảm bảo tính nguyên tử ACID)
export async function withTransaction<T>(fn: (tx: sql.Transaction) => Promise<T>): Promise<T> {
  const tx = new sql.Transaction(await getPool());
  await tx.begin();
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback(); // trigger THROW trong SQL Server có thể đã rollback trước đó
    } catch {
      /* bỏ qua lỗi double-rollback */
    }
    throw err;
  }
}
```

**Điểm thiết kế nổi bật cần nêu khi vấn đáp:**
1. **Singleton Connection Pool (`getPool`)**: Không mở/đóng kết nối TCP mới cho mỗi request; tái sử dụng pool tối đa 10 kết nối giúp giảm độ trễ và tránh cạn kiệt socket.
2. **Union Type `Executor = sql.ConnectionPool | sql.Transaction`**: Mọi hàm trong Repository đều nhận tham số tùy chọn `exec?: Executor`. Nhờ đó, cùng một hàm `insert`/`update` có thể chạy độc lập (dùng `pool`) hoặc gộp chung vào một giao dịch lớn (truyền `tx` từ `withTransaction`).
3. **Chống SQL Injection tuyệt đối**: Mọi giá trị người dùng đều đi qua `request.input(name, type, value)` với kiểu SQL tường minh (`sql.Int`, `sql.NVarChar`, `sql.Decimal`, `sql.DateTime2`), không bao giờ nối chuỗi input vào câu SQL.
4. **An toàn khi kết hợp Transaction với SQL Trigger**: Trong `catch`, `tx.rollback()` được bọc `try/catch` riêng vì khi SQL Trigger gọi `ROLLBACK TRANSACTION; THROW ...`, giao dịch đã đóng từ phía SQL Server.

### 2.2. Truyền danh tính người thực hiện xuống SQL Server (`backend/src/utils/session.ts`)

```ts
export async function setActor(exec: Executor, userId: number | null): Promise<void> {
  await query(
    `EXEC sp_set_session_context @key = N'user_id', @value = @userId;`,
    { userId: [sql.Int, userId] },
    exec,
  );
}
```

**Tại sao cần `setActor`?**
- Nhiều thao tác ghi nhật ký (`audit_logs`), lịch sử đơn hàng (`order_status_history`) và sổ cái tồn kho (`inventory_transactions.created_by`) được thực hiện tự động bởi **SQL Trigger**.
- SQL Server không tự biết `userId` từ JWT của Node.js; vì vậy đầu mỗi transaction, Service gọi `setActor(tx, actor.userId)` để lưu vào `SESSION_CONTEXT` gắn riêng với phiên kết nối `tx` đó. Trigger chỉ cần đọc `TRY_CAST(SESSION_CONTEXT(N'user_id') AS INT)`.

---

## 3. DANH SÁCH CÁC THỰC THỂ (ENTITIES) QUẢN LÝ ĐƯỢC

Dưới đây là toàn bộ thực thể mà hệ thống quản lý trong 5 phân hệ **M3, M4, M5, M6, M15** (cùng các thực thể liên kết để thống kê):

| Phân hệ | Thực thể (Entity) | Bảng SQL Server | Khóa chính (PK) & Khóa ngoại (FK) | Ràng buộc & Cơ chế bảo vệ dữ liệu |
| :---: | :--- | :--- | :--- | :--- |
| **M3** | **Vai trò** | `roles` | PK: `role_id` | `UNIQUE (role_id, user_type)`, `CHECK user_type IN ('EMPLOYEE','CUSTOMER')`. Ngăn khách hàng mang role `ADMIN`/`SALES`/`WAREHOUSE`. |
| **M3** | **Nhân viên** | `employees` | PK: `employee_id` | Lưu `last_name`, `first_name`, `date_of_birth`, `phone`, `email`, `address`, `base_salary >= 0`, xóa mềm `is_deleted`. Không cho xóa nếu còn đơn hàng đang xử lý. |
| **M3** | **Tài khoản đăng nhập** | `users` | PK: `user_id`<br>FK: `(role_id, user_type)`, `employee_id`, `customer_id` | `password_hash` băm bằng **bcrypt**; `uq_users_username WHERE is_deleted = 0`; `is_locked` khóa/mở tài khoản; Trigger `trg_users_audit` tự ghi `audit_logs` khi khóa/đổi quyền. |
| **M4** | **Danh mục** | `categories` | PK: `category_id` | `uq_categories_name WHERE is_deleted = 0`; chặn xóa mềm nếu còn sản phẩm đang thuộc danh mục. |
| **M4** | **Thương hiệu** | `brands` | PK: `brand_id` | `uq_brands_name WHERE is_deleted = 0`; xóa mềm bảo lưu lịch sử sản phẩm. |
| **M4** | **Kích cỡ (Size)** | `sizes` | PK: `size_id` | `uq_sizes_label WHERE is_deleted = 0`; có cột `sort_order` sắp xếp kích cỡ chuẩn. |
| **M4** | **Màu sắc (Color)** | `colors` | PK: `color_id` | `uq_colors_name WHERE is_deleted = 0`; lưu thêm mã màu `hex_code` (`#RRGGBB`) hiển thị chấm màu UI. |
| **M4** | **Sản phẩm** | `products` | PK: `product_id`<br>FK: `category_id`, `brand_id`, `supplier_id` | `current_price >= 0`; `image_url` hỗ trợ nhiều URL ngăn cách bởi dấu phẩy; phân biệt `is_active` (ẩn/ngừng bán) và `is_deleted` (xóa mềm); Trigger `trg_products_audit` log mọi thay đổi giá bán. |
| **M4** | **Biến thể sản phẩm** | `product_variants` | PK: `variant_id`<br>FK: `product_id`, `size_id`, `color_id` | `uq_variants_sku` & `uq_variants_combo (product_id, size_id, color_id) WHERE is_deleted = 0`; `stock_quantity >= 0` **cấm sửa trực tiếp** (`trg_variants_guard_stock`). |
| **M5** | **Nhà cung cấp** | `suppliers` | PK: `supplier_id` | Quản lý `supplier_name`, `phone`, `email`, `address`, xóa mềm `is_deleted`. |
| **M5** | **Phiếu nhập kho** | `purchase_receipts` | PK: `receipt_id`<br>FK: `employee_id`, `supplier_id` | `total_amount` do Trigger tự tính từ chi tiết; xóa mềm = hủy phiếu $\rightarrow$ Trigger `trg_receipts_au` tự sinh `IMPORT_REVERSAL` trừ lại tồn kho (chặn hủy nếu hàng đã bán). |
| **M5** | **Chi tiết phiếu nhập** | `purchase_receipt_details` | PK: `(receipt_id, variant_id)`<br>FK: `receipt_id`, `variant_id` | `line_total` là cột tính toán `PERSISTED (quantity * import_price)`; Trigger `trg_receipt_details_lock` cấm sửa/xóa dòng đã nhập kho. |
| **M6** | **Sổ cái tồn kho (Thẻ kho)** | `inventory_transactions` | PK: `transaction_id` (`BIGINT`)<br>FK: `variant_id`, `purchase_receipt_id`, `invoice_id`, `return_id`, `created_by` | **Append-only** (`trg_invtx_immutable` cấm `UPDATE`/`DELETE`); 7 loại giao dịch (`IMPORT`, `IMPORT_REVERSAL`, `SALE`, `SALE_CANCEL`, `RETURN_RESTOCK`, `ADJUST_IN`, `ADJUST_OUT`); Filtered `UNIQUE INDEX` chống ghi sổ trùng chứng từ. |
| **M6** | **Nhật ký hệ thống** | `audit_logs` | PK: `audit_id` (`BIGINT`)<br>FK: `actor_user_id` | **Append-only** (`trg_audit_immutable`); lưu `old_values`/`new_values` dạng JSON (`ISJSON = 1`), cấm ghi chuỗi chứa `password`/`token`. |
| **M15** | **Nguồn dữ liệu thống kê** | `invoices`, `invoice_details`, `refunds`, `purchase_receipts`, `customers`, `customer_addresses`, `employees`, `products`, `returns` | Liên kết qua `invoice_id`, `customer_id`, `employee_id`, `variant_id`, `product_id`, `shipping_address_id` | Chỉ tính doanh thu từ hóa đơn `order_status = 'DELIVERED' AND is_deleted = 0`; trừ tiền hoàn từ `refunds` (`status = 'SUCCESS'`); chi phí nhập lấy từ `purchase_receipts` (`is_deleted = 0`). |

---

## 4. TỔNG HỢP CÂU TRUY VẤN SQL & HÀM QUAN TRỌNG THEO TỪNG PHÂN HỆ

---

### 4.1. Phân hệ M3 — Quản lý nhân viên

**Các file chính:**
- Backend: `employee.routes.ts` $\rightarrow$ `employee.controller.ts` $\rightarrow$ `employee.service.ts` $\rightarrow$ `employee.repository.ts`, `user.repository.ts`
- Frontend: `admin/src/components/employees/EmployeeManager.tsx`, `EmployeeFormModal.tsx`, `EmployeeDetailView.tsx`, `ResetPasswordModal.tsx`

#### Các hàm nghiệp vụ quan trọng (`employee.service.ts`)
| Hàm | Chức năng & Xử lý nghiệp vụ |
| :--- | :--- |
| `list(q)` | Lấy danh sách nhân viên có tìm kiếm không phân biệt dấu (`Vietnamese_CI_AI`), lọc theo `role`, phân trang `toPaged`. |
| `getDetail(employeeId)` | Xem hồ sơ chi tiết nhân viên kèm tài khoản (`username`, `role`, `isLocked`, `createdAt`). |
| `create(actor, input)` | Chuẩn hóa SĐT (`normalizePhone`), kiểm tra trùng SĐT & `username`, băm mật khẩu bằng `bcrypt.hash(password, BCRYPT_COST)`, mở `withTransaction` + `setActor` để `INSERT` đồng thời vào `employees` và `users` (`user_type = 'EMPLOYEE'`). |
| `update(actor, employeeId, input)` | Kiểm tra trùng SĐT (loại trừ chính `employeeId`), cập nhật thông tin hồ sơ trong transaction. |
| `remove(actor, employeeId)` | Kiểm tra `hasActiveOrders(employeeId)` (nếu còn đơn `PENDING`/`CONFIRMED`/`SHIPPING` thì chặn xóa với mã `409 EMPLOYEE_HAS_ACTIVE_ORDERS`). Sau đó xóa mềm đồng thời cả `employees` và `users` trong cùng 1 transaction. |
| `performance(employeeId, range)` | Tính tổng số đơn phụ trách, số đơn `DELIVERED` và tổng doanh thu của nhân viên trong khoảng `[from, to]`. |

#### Các câu truy vấn SQL tiêu biểu (`employee.repository.ts`)

1. **Danh sách nhân viên + tìm kiếm tiếng Việt không dấu + lọc vai trò + phân trang (`list`)**:
```sql
SELECT e.employee_id AS employeeId,
       LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
       e.phone,
       u.user_id AS userId, u.username, r.role_name AS role, ISNULL(u.is_locked, 0) AS isLocked
FROM employees e
LEFT JOIN users u ON u.employee_id = e.employee_id AND u.is_deleted = 0
LEFT JOIN roles r ON r.role_id = u.role_id
WHERE e.is_deleted = 0
  AND (@q IS NULL
       OR LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) COLLATE Vietnamese_CI_AI LIKE @qLike
       OR e.phone LIKE @qLike
       OR u.username LIKE @qLike)
  AND (@role IS NULL OR r.role_name = @role)
ORDER BY e.employee_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```

2. **Thêm nhân viên & lấy ID vừa sinh (`insert`)**:
```sql
INSERT INTO employees (last_name, first_name, date_of_birth, address, phone, gender, email, hire_date, base_salary)
VALUES (@lastName, @firstName, @dob, @address, @phone, @gender, @email, @hire, @salary);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
```

3. **Cập nhật linh hoạt từng trường (`update`)** — dùng `COALESCE` cho trường không cho phép NULL và cờ `@genderSet`/`@emailSet` cho trường có thể xóa về `NULL`:
```sql
UPDATE employees SET
  last_name     = COALESCE(@lastName, last_name),
  first_name    = COALESCE(@firstName, first_name),
  date_of_birth = COALESCE(@dob, date_of_birth),
  address       = COALESCE(@address, address),
  phone         = COALESCE(@phone, phone),
  base_salary   = COALESCE(@salary, base_salary),
  gender        = CASE WHEN @genderSet = 1 THEN @gender ELSE gender END,
  email         = CASE WHEN @emailSet = 1 THEN @email ELSE email END
WHERE employee_id = @id AND is_deleted = 0;
```

4. **Kiểm tra đơn đang xử lý trước khi xóa (`hasActiveOrders`) & Xóa mềm (`softDelete`)**:
```sql
-- Kiểm tra đơn đang chạy
SELECT 1 AS x FROM invoices
WHERE employee_id = @id
  AND order_status IN ('PENDING', 'CONFIRMED', 'SHIPPING')
  AND is_deleted = 0;

-- Xóa mềm
UPDATE employees SET is_deleted = 1, deleted_at = SYSUTCDATETIME()
WHERE employee_id = @id;
```

5. **Thống kê hiệu suất từng nhân viên (`getPerformance`)**:
```sql
SELECT
  COUNT(*) AS totalOrders,
  SUM(CASE WHEN order_status = 'DELIVERED' THEN 1 ELSE 0 END) AS deliveredOrders,
  ISNULL(SUM(CASE WHEN order_status = 'DELIVERED' THEN amount_payable ELSE 0 END), 0) AS revenue
FROM invoices
WHERE employee_id = @id AND is_deleted = 0
  AND invoice_date >= @from AND invoice_date < @to;
```

6. **Trigger kiểm toán tài khoản (`trg_users_audit`)**: Tự động ghi `USER_LOCK`, `USER_UNLOCK`, `USER_ROLE_CHANGE` vào `audit_logs` khi cột `is_locked` hoặc `role_id` thay đổi (tuyệt đối không lưu `password_hash`).

---

### 4.2. Phân hệ M4 — Sản phẩm, biến thể, danh mục & xử lý nhiều ảnh

**Các file chính:**
- Backend: `product.routes.ts`, `catalog.routes.ts`, `product.service.ts`, `catalog.service.ts`, `product.repository.ts`, `catalog.repository.ts`
- Frontend: `ProductManager.tsx`, `ProductDetailPanel.tsx`, `ProductFormModal.tsx`, `BulkVariantModal.tsx`, `CatalogManager.tsx`, `admin/src/utils/format.ts`

#### Các hàm quan trọng (`product.service.ts` & `catalog.repository.ts`)
| Hàm | Chức năng |
| :--- | :--- |
| `productService.list(q, user)` | Phân tách quyền hiển thị: nhân viên nội bộ (`ADMIN`/`SALES`/`WAREHOUSE`) lọc được cả sản phẩm ẩn; khách hàng chỉ thấy `isActive = true`. |
| `productService.getDetail(productId)` | Lấy thông tin sản phẩm, danh sách biến thể `variants`, khuyến mãi tốt nhất đang áp dụng (`finalPrice`), số lượt bán (`soldCount`), điểm đánh giá trung bình (`avgRating`). |
| `productService.bulkVariants(actor, productId, input)` | Tạo hàng loạt tổ hợp tích Descartes `sizeIds × colorIds` trong 1 transaction; tự sinh mã SKU duy nhất (`BRAND-ID-SIZE-COLOR`, kiểm tra `skuExists` và thêm hậu tố `-1`, `-2` nếu trùng); tự bỏ qua tổ hợp đã tồn tại. |
| `productService.remove(actor, id)` | Xóa mềm đồng bộ cả sản phẩm (`softDelete`) lẫn toàn bộ biến thể (`softDeleteVariantsByProductId`) trong 1 transaction để bảo lưu hóa đơn cũ. |
| `catalogRepository.*` | CRUD đầy đủ + kiểm tra trùng tên (`categoryNameExists`, `brandNameExists`, `sizeLabelExists`, `colorNameExists`) và chặn xóa danh mục đang có sản phẩm (`hasProductsInCategory`). |

#### Các câu truy vấn SQL tiêu biểu (`product.repository.ts`)

1. **Danh sách sản phẩm đa chiều dùng `OUTER APPLY` (`list`)** — tính đồng thời tổng tồn kho, số biến thể, số lượng đã bán, % khuyến mãi tốt nhất theo giờ Việt Nam (GMT+7) và điểm đánh giá trung bình mà **không gây nhân bản dòng (Cartesian fan-out)** như khi `JOIN` nhiều bảng 1-N cùng lúc:
```sql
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
  FROM product_variants
  WHERE product_id = p.product_id AND is_deleted = 0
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
  WHERE pp.product_id = p.product_id
    AND prm.promo_type = 'PRODUCT' AND prm.is_active = 1 AND prm.is_deleted = 0
    AND CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATE)
        BETWEEN prm.start_date AND prm.end_date
) promo
OUTER APPLY (
  SELECT AVG(CAST(rating AS FLOAT)) AS avgRating, COUNT(*) AS reviewCount
  FROM product_reviews
  WHERE product_id = p.product_id AND is_deleted = 0 AND status = 'APPROVED'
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
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```

2. **Lấy danh sách biến thể theo sản phẩm sắp xếp theo `sort_order` (`findVariantsByProductId`)**:
```sql
SELECT v.variant_id AS variantId, v.product_id AS productId, v.sku,
       v.stock_quantity AS stockQuantity, v.size_id AS sizeId, s.size_label AS sizeLabel,
       v.color_id AS colorId, c.color_name AS colorName, c.hex_code AS hexCode
FROM product_variants v
JOIN sizes s ON s.size_id = v.size_id
JOIN colors c ON c.color_id = v.color_id
WHERE v.product_id = @id AND v.is_deleted = 0
ORDER BY s.sort_order ASC, s.size_label ASC, c.color_name ASC;
```

3. **Thêm biến thể (tồn kho khởi tạo luôn = 0 để tuân thủ Trigger `trg_variants_guard_stock`)**:
```sql
INSERT INTO product_variants (product_id, size_id, color_id, sku, stock_quantity)
VALUES (@pid, @sid, @cid, @sku, 0);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
```

4. **Trigger ghi log đổi giá sản phẩm (`trg_products_audit`)**: Mỗi khi `UPDATE products` có thay đổi `current_price`, trigger tự động ghi `PRODUCT_PRICE_CHANGE` cùng JSON giá cũ / giá mới vào `audit_logs`.

#### Xử lý nhiều ảnh sản phẩm (`admin/src/utils/format.ts`)
Vì cột `products.image_url` lưu danh sách nhiều đường dẫn ảnh ngăn cách bằng dấu phẩy (VD: `"/uploads/a.jpg,/uploads/b.jpg"`), hai hàm chuẩn hóa được xây dựng để:
- **`parseImageUrls(src)`**: Tách chuỗi ảnh thành mảng URL hoàn chỉnh (tự ghép `backendBase` cho đường dẫn tương đối `/uploads/...`, giữ nguyên nếu là `http(s)://` hoặc `data:` URL).
- **`resolveImageUrl(src)`**: Luôn trả về `parseImageUrls(src)[0] ?? ''` $\rightarrow$ **ảnh đại diện mặc định hiển thị ngoài bảng danh sách luôn là ảnh đầu tiên**, còn trong Subform `ProductDetailPanel` hiển thị đủ bộ sưu tập ảnh (gallery + thumbnail chuyển ảnh).

---

### 4.3. Phân hệ M5 — Nhà cung cấp & phiếu nhập kho

**Các file chính:**
- Backend: `supplier.routes.ts`, `receipt.routes.ts`, `supplier.service.ts`, `receipt.service.ts`, `supplier.repository.ts`, `receipt.repository.ts`
- Frontend: `SupplierManager.tsx`, `ReceiptManager.tsx`, `ReceiptCreateModal.tsx`, `ReceiptDetailModal.tsx`

#### Luồng nghiệp vụ đặc thù của Phiếu nhập (`receipt.service.ts`)
- **`create(actor, input)`**:
  1. Xác thực NCC tồn tại và tài khoản thực hiện có gắn `employeeId`.
  2. **Gộp dòng trùng `variantId`** bằng `Map` (cộng dồn `quantity`, cập nhật `importPrice` mới nhất) vì PK bảng `purchase_receipt_details` là `(receipt_id, variant_id)`.
  3. Mở `withTransaction`: gọi `setActor(tx, actor.userId)` $\rightarrow$ `insertReceipt` $\rightarrow$ lặp `insertReceiptLine`.
  4. Phần tính `total_amount` và tăng tồn kho được **Database Trigger** đảm nhiệm tự động trong cùng transaction.
- **`remove(actor, id, reason)`** (Hủy / Xóa mềm phiếu nhập):
  1. Mở `withTransaction`: gọi `setActor(tx, actor.userId)` $\rightarrow$ `receiptRepository.softDelete(id, tx)` $\rightarrow$ `receiptRepository.recordCancelAudit(...)`.
  2. Trigger `trg_receipts_au` tự động sinh dòng `IMPORT_REVERSAL` (số lượng âm) vào `inventory_transactions`.
  3. Nếu hàng đã bán làm tồn kho không đủ để hoàn tác, Trigger `trg_invtx_apply` ném mã lỗi **`51011`** (`Không đủ tồn kho`). Backend bắt lỗi `51011` và trả về HTTP `409 Conflict` thông báo rõ ràng cho người dùng.

#### Các câu truy vấn SQL tiêu biểu (`supplier.repository.ts` & `receipt.repository.ts`)

1. **Danh sách phiếu nhập kèm lọc theo NCC, khoảng ngày, trạng thái hoạt động/đã hủy (`receiptRepository.list`)**:
```sql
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
```

2. **Chi tiết dòng hàng của phiếu nhập (`findLinesByReceiptId`)**:
```sql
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
```

3. **Bộ 3 Trigger bảo vệ nghiệp vụ nhập hàng (`database/shoestore_schema.sql`)**:
- **`trg_receipt_details_ai` (AFTER INSERT)**: Chặn thêm dòng nếu phiếu đã xóa (`51020`); tự chèn dòng `IMPORT` vào `inventory_transactions`; cập nhật lại `purchase_receipts.total_amount = SUM(line_total)`.
- **`trg_receipt_details_lock` (INSTEAD OF UPDATE, DELETE)**: Khóa cứng chi tiết phiếu nhập đã ghi kho (`51021`) để tránh sửa lậu lịch sử nhập.
- **`trg_receipts_au` (AFTER UPDATE)**: Cấm khôi phục phiếu đã xóa (`51022`); khi `is_deleted` chuyển `0 -> 1` sẽ tự động sinh dòng `IMPORT_REVERSAL` hoàn tác tồn kho.

---

### 4.4. Phân hệ M6 — Tồn kho, kiểm kê & sổ cái kho

**Các file chính:**
- Backend: `inventory.routes.ts`, `inventory.controller.ts`, `inventory.service.ts`, `inventory.repository.ts`
- Frontend: `InventoryManager.tsx`, `AdjustStockModal.tsx`, `LedgerModal.tsx`

#### Nguyên tắc thiết kế cốt lõi (Single Source of Truth)
> **Mọi thay đổi của `product_variants.stock_quantity` CHỈ ĐƯỢC PHÉP đi qua bảng sổ cái `inventory_transactions`.** Không một câu `UPDATE product_variants SET stock_quantity = ...` nào từ bên ngoài được phép chạy trực tiếp.

#### Các câu truy vấn SQL & Stored Procedure tiêu biểu (`inventory.repository.ts`)

1. **Danh sách tồn kho kèm tìm kiếm không dấu & lọc hàng sắp hết (`listStock`)**:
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
  AND (@pattern IS NULL
       OR p.product_name COLLATE Vietnamese_CI_AI LIKE @pattern ESCAPE '\'
       OR v.sku COLLATE Vietnamese_CI_AI LIKE @pattern ESCAPE '\')
  AND (@lowStockOnly = 0 OR v.stock_quantity <= @threshold)
  AND (@supId IS NULL OR p.supplier_id = @supId)
ORDER BY v.variant_id DESC
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```

2. **Cảnh báo hàng sắp hết (`listLowStock`)**: Lọc `v.stock_quantity <= @threshold` (mặc định `5`), sắp xếp `ORDER BY v.stock_quantity ASC` để ưu tiên hiển thị hàng hết trước.

3. **Thẻ kho / Lịch sử biến động tồn kho (`listLedger`)**:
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
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```

4. **Điều chỉnh kiểm kê thủ công qua Stored Procedure (`adjustStock` $\rightarrow$ `dbo.sp_adjust_stock`)**:
```ts
// Backend gọi Stored Procedure
const req = new sql.Request((exec as sql.Transaction) ?? undefined);
req.input('variant_id', sql.Int, variantId);
req.input('quantity_change', sql.Int, quantityChange);
req.input('reason', sql.NVarChar(500), reason);
req.input('user_id', sql.Int, userId);
await req.execute('dbo.sp_adjust_stock');
```
```sql
-- Định nghĩa Stored Procedure trong database/shoestore_schema.sql
CREATE PROCEDURE dbo.sp_adjust_stock
    @variant_id INT, @quantity_change INT, @reason NVARCHAR(255), @user_id INT
AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    IF @quantity_change = 0 THROW 51071, N'Số lượng điều chỉnh phải khác 0.', 1;
    BEGIN TRANSACTION;
    INSERT INTO inventory_transactions (variant_id, transaction_type, quantity_change, reason, created_by)
    VALUES (@variant_id,
            CASE WHEN @quantity_change > 0 THEN 'ADJUST_IN' ELSE 'ADJUST_OUT' END,
            @quantity_change, @reason, @user_id);
    COMMIT TRANSACTION;
END;
```

5. **Bộ 3 Trigger tồn kho trọng tâm (`database/shoestore_schema.sql`)**:
- **`trg_invtx_apply` (INSTEAD OF INSERT ON `inventory_transactions`)**:
  - Khóa dòng biến thể bằng **`WITH (UPDLOCK, HOLDLOCK)`** $\rightarrow$ giải quyết triệt để **Race Condition** khi 2 giao dịch cùng trừ đôi giày cuối cùng (người sau đợi khóa, tính ra `stock_after < 0` $\rightarrow$ `ROLLBACK` và báo lỗi `51011: Không đủ tồn kho`).
  - Dùng Window Function `SUM(...) OVER (PARTITION BY variant_id ORDER BY rn ...)` tính chính xác `stock_before` và `stock_after` ngay cả khi 1 câu `INSERT` chèn nhiều dòng cho cùng 1 biến thể.
  - Nếu là `ADJUST_IN`/`ADJUST_OUT`, tự động ghi log `STOCK_ADJUST` vào `audit_logs`.
  - Mở khóa tạm `EXEC sp_set_session_context @key = N'stock_apply', @value = 1`, cộng dồn vào `product_variants.stock_quantity`, rồi đóng khóa (`@value = NULL`).
- **`trg_invtx_immutable` (INSTEAD OF UPDATE, DELETE)**: Cấm sửa/xóa sổ kho (`51012`).
- **`trg_variants_guard_stock` (AFTER INSERT, UPDATE ON `product_variants`)**: Chặn mọi thao tác sửa trực tiếp `stock_quantity` khi `SESSION_CONTEXT(N'stock_apply') <> 1` (`51013`).

---

### 4.5. Phân hệ M15 — Các câu truy vấn báo cáo & thống kê

**File nguồn:** `backend/src/repositories/report.repository.ts` (trên nhánh `M15/update`)

#### 1. Thống kê Tổng Thu – Chi – Lợi nhuận (`getFinancialMatrix`)
Chạy song song 3 truy vấn bằng `Promise.all([revRes, refRes, expRes])`:
- **Tổng thu thuần** = `SUM(invoices.amount_payable)` (đơn `DELIVERED`, chưa xóa) $-$ `SUM(refunds.amount)` (hoàn tiền `SUCCESS`, chưa xóa).
- **Tổng chi nhập hàng** = `SUM(purchase_receipts.total_amount)` (phiếu nhập chưa xóa).
- **Lợi nhuận** = `Tổng thu thuần − Tổng chi nhập hàng`.

Hỗ trợ **5 chế độ gom nhóm thời gian (`mode`)**:
- `mode = '3years'`: Gom theo `YEAR(...) IN (@y1, @y2, @y3)` (3 cột: Năm `y-2`, `y-1`, `y`).
- `mode = 'year'`: Gom theo `DATEPART(QUARTER, ...)` (4 cột: Q1, Q2, Q3, Q4).
- `mode = 'quarter'`: Gom theo `MONTH(...)` của 3 tháng trong quý được chọn.
- `mode = 'month'`: Chia 4 tuần bằng biểu thức `CASE WHEN DAY(col) <= 7 THEN 1 WHEN DAY(col) <= 14 THEN 2 WHEN DAY(col) <= 21 THEN 3 ELSE 4 END`.
- `mode = 'range'`: Nếu khoảng `<= 14 ngày` gom theo ngày `FORMAT(col, 'yyyy-MM-dd')`; nếu `> 14 ngày` (vd 3/6/9 tháng) gom theo tháng `FORMAT(col, 'yyyy-MM')`, đồng thời **điền đầy đủ các kỳ trống (giá trị 0 đ)** để biểu đồ liên tục.

```sql
-- Ví dụ truy vấn mode = 'year' (Q1–Q4)
SELECT DATEPART(QUARTER, i.invoice_date) AS q, ISNULL(SUM(i.amount_payable), 0) AS revenue
FROM invoices i
WHERE i.order_status = 'DELIVERED' AND i.is_deleted = 0 AND YEAR(i.invoice_date) = @year
GROUP BY DATEPART(QUARTER, i.invoice_date);

SELECT DATEPART(QUARTER, r.completed_at) AS q, ISNULL(SUM(r.amount), 0) AS refunded
FROM refunds r
WHERE r.status = 'SUCCESS' AND r.is_deleted = 0 AND YEAR(r.completed_at) = @year
GROUP BY DATEPART(QUARTER, r.completed_at);

SELECT DATEPART(QUARTER, pr.receipt_date) AS q, ISNULL(SUM(pr.total_amount), 0) AS expense
FROM purchase_receipts pr
WHERE pr.is_deleted = 0 AND YEAR(pr.receipt_date) = @year
GROUP BY DATEPART(QUARTER, pr.receipt_date);
```

#### 2. Thống kê doanh thu theo Sản phẩm (`getProductSalesMatrix`)
Dùng `OUTER APPLY` kết hợp **Conditional Aggregation (`SUM(CASE WHEN ...)`)** để lấy cả 4 quý (`q1..q4`), cả 3 năm gần nhất (`val1..val3`) và `total` trong duy nhất 1 lượt quét:
```sql
SELECT TOP 100
  p.product_id AS productId, p.product_name AS productName, p.image_url AS imageUrl,
  ISNULL(sales.q1, 0) AS q1, ISNULL(sales.q2, 0) AS q2,
  ISNULL(sales.q3, 0) AS q3, ISNULL(sales.q4, 0) AS q4,
  ISNULL(sales.val1, 0) AS val1, ISNULL(sales.val2, 0) AS val2, ISNULL(sales.val3, 0) AS val3,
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
    AND i.order_status = 'DELIVERED' AND i.is_deleted = 0
    AND (/* YEAR(i.invoice_date) = @year HOẶC i.invoice_date BETWEEN @from AND @to */)
) sales
WHERE p.is_deleted = 0 AND (sales.total > 0 OR p.is_active = 1)
ORDER BY total DESC, p.product_id DESC;
```

#### 3. Thống kê doanh số theo Nhân viên (`getEmployeeSalesMatrix`)
```sql
SELECT TOP 50
  e.employee_id AS employeeId,
  LTRIM(RTRIM(CONCAT(e.last_name, N' ', e.first_name))) AS fullName,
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
  ON i.employee_id = e.employee_id AND i.order_status = 'DELIVERED' AND i.is_deleted = 0
  /* + điều kiện thời gian */
WHERE e.is_deleted = 0
GROUP BY e.employee_id, e.last_name, e.first_name
HAVING SUM(i.amount_payable) > 0 OR e.employee_id <= 15
ORDER BY total DESC, e.employee_id ASC;
```

#### 4. Thống kê chi tiêu theo Khách hàng 3 năm (`getCustomerSalesMatrix`)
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
LEFT JOIN invoices i
  ON i.customer_id = c.customer_id AND i.order_status = 'DELIVERED' AND i.is_deleted = 0
  /* + điều kiện thời gian */
WHERE c.is_deleted = 0
GROUP BY c.customer_id, c.last_name, c.first_name, c.phone
HAVING SUM(i.amount_payable) > 0
ORDER BY total DESC, c.customer_id ASC;
```

#### 5. Thống kê theo Địa điểm / Tỉnh Thành (`getLocationReport`)
Sử dụng `LEFT JOIN` địa chỉ giao hàng của đơn + `OUTER APPLY` fallback sang địa chỉ mặc định của khách + `CROSS APPLY` gán nhãn `'Mua trực tiếp tại quầy'` cho đơn POS không có địa chỉ:
```sql
SELECT TOP (@limit)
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
ORDER BY revenue DESC;
```

#### 6. Các báo cáo vận hành bổ trợ (Dashboard & Kho)
- **`getRevenue(from, to, groupBy)`**: Tính doanh thu thuần theo ngày/tháng (chuyển múi giờ `AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time'`). Khi `groupBy = 'day'` và khoảng $\le 31$ ngày (như biểu đồ *"Doanh thu 7 ngày gần nhất"* trên `AdminHomePage.tsx`), tự động điền đủ 7 ngày lịch kể cả ngày `0 đ`.
- **`getInventoryMovement(from, to)`**: Báo cáo **Nhập – Xuất – Tồn** dựa hoàn toàn vào `inventory_transactions` (Tồn đầu = `SUM(created_at < @from)`, Nhập trong kỳ = `SUM(quantity_change > 0)`, Xuất trong kỳ = `SUM(-quantity_change < 0)`, Tồn cuối = `SUM(created_at <= @to)`).
- **`getStockReport(threshold, staleDays)`**: Cảnh báo hàng sắp hết (`<= 5`) và hàng tồn đọng lâu ngày (`> 30 ngày` không có giao dịch mới).
- **`getReturns(from, to)`**: Tỷ lệ trả hàng theo từng sản phẩm (`returnedQuantity / soldQuantity * 100`).

---

## 5. CHI TIẾT CODE PHÂN HỆ THỐNG KÊ (M15)

### 5.1. Phân quyền truy cập (RBAC 2 tầng: Backend + Frontend)

| Vai trò | Báo cáo được phép xem | Xuất Excel (`.xlsx`) | In báo cáo PDF |
| :--- | :--- | :---: | :---: |
| **`ADMIN`** | Toàn bộ 5 tab: **Tổng thu chi lợi nhuận**, **Sản phẩm**, **Nhân viên**, **Khách hàng**, **Địa điểm** | Có | Có |
| **`SALES`** | Chỉ tab **Sản phẩm** (`GET /reports/product-matrix`, chế độ chỉ đọc) | Không (`403`) | Không |
| **`WAREHOUSE`** | Không vào trang Báo cáo tài chính (được điều hướng sang `/warehouse/inventory`) | Không (`403`) | Không |

Bảo vệ tại **`backend/src/routes/report.routes.ts`**:
```ts
r.get('/locations',        requireRole(ADMIN),        validate(locationReportQuery, 'query'),  h(c.locations));
r.get('/financial-matrix', requireRole(ADMIN),        validate(financialMatrixQuery, 'query'), h(c.financialMatrix));
r.get('/employee-matrix',  requireRole(ADMIN),        validate(yearQuery, 'query'),            h(c.employeeMatrix));
r.get('/customer-matrix',  requireRole(ADMIN),        validate(yearQuery, 'query'),            h(c.customerMatrix));
r.get('/product-matrix',   requireRole(ADMIN, SALES), validate(yearQuery, 'query'),            h(c.productMatrix));
r.get('/:key',             requireRole(ADMIN),                                                 h(c.exportByKey));
```
Ngoài ra, trong **`report.controller.ts`**, hàm `sendExcelOrJson` kiểm tra thêm `if (req.query.format === 'xlsx' && req.user?.role !== ROLES.ADMIN) throw AppError.forbidden(...)` để chặn `SALES` gắn `?format=xlsx` vào `/product-matrix`.

### 5.2. Cơ chế lọc thời gian hợp nhất (`ReportsManager.tsx`)

Thanh công cụ 1 dòng với thẻ `<select>` nhóm theo `<optgroup>` dùng chung đồng nhất cho cả 5 tab:
- **Theo năm**: `3 năm gần nhất (2024–2026)` (hiển thị bảng 3 cột `2024 | 2025 | 2026 | Tổng cộng` đồng bộ trên cả 5 báo cáo), `Theo năm (Q1–Q4)`.
- **Theo quý / tháng**: `Theo quý` (chọn Q1–Q4), `Theo tháng` (chọn Tháng 1–12), `Tháng này`, `Tháng trước`.
- **Khoảng gần đây & tùy chọn**: `3 tháng gần nhất`, `6 tháng gần nhất`, `9 tháng gần nhất`, `Từ ngày a → b` (chọn `date` đầu – cuối có kiểm tra `from <= to`).

### 5.3. Biểu đồ trực quan Recharts (`admin/src/components/reports/ReportCharts.tsx`)

Mỗi báo cáo hiển thị theo bố cục sạch gồm **Biểu đồ cột đứng (Top 5)** ở trên và **Bảng số liệu chi tiết (Top 10)** ở dưới:
1. **`FinancialComboChart`** (`ComposedChart`): Cột đứng ghép **Tổng thu** (xanh dương) + **Tổng chi** (cam/đỏ) kết hợp **đường xu hướng Lợi nhuận** (`Line` màu xanh lá) và trục chuẩn `ReferenceLine y={0}`.
2. **`ProductRankingChart`**, **`EmployeeRankingChart`**, **`CustomerRankingChart`**, **`LocationRankingChart`** (`BarChart`):
   - Khi ở chế độ `3 năm gần nhất`: biểu đồ cột đứng nhóm 3 năm (`2024`, `2025`, `2026`) với bảng màu `YEAR_COLORS = ['#64748b', '#0ea5e9', '#2563eb']`.
   - Khi ở chế độ theo năm: biểu đồ cột theo 4 quý (`QUARTER_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6']`) hoặc cột tổng theo khoảng ngày.
   - Có hàm rút gọn nhãn trục X (`shortProductName`, `shortPersonName`, `shortProvinceName`) và `formatVndShort` (`1,2 tr`, `3,4 tỷ`) cho trục Y, đi kèm `VndTooltip` tùy biến hiển thị chính xác VNĐ khi rê chuột.

### 5.4. Xuất Excel động (`report.service.ts` dùng `ExcelJS`)

- Endpoint chung: chỉ cần thêm query `?format=xlsx` vào bất kỳ URL báo cáo nào (VD: `GET /api/v1/reports/financial-matrix?mode=3years&year=2026&format=xlsx`).
- `reportService.exportExcel(key, queryParams)` khởi tạo `new ExcelJS.Workbook()`, thêm worksheet tương ứng từng `key`, định nghĩa `sheet.columns` động theo số cột thực tế (3 năm / 4 quý / 3 tháng / 4 tuần), in đậm + căn giữa dòng tiêu đề (`headerRow`), ghi ra `Buffer` và trả về với header:
  - `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
  - `Content-Disposition: attachment; filename=bao-cao-<key>-YYYY-MM-DD.xlsx`
- Phía Frontend (`admin/src/services/report.service.ts`) tải `responseType: 'blob'`, tạo `URL.createObjectURL(blob)` và kích hoạt thẻ `<a download>` để lưu file tự động.

### 5.5. In báo cáo PDF 2 tầng (`@media print` trong `admin/src/styles/global.css`)

- Nút **In báo cáo / Lưu PDF** gọi `window.print()`.
- CSS `@media print` cấu hình trang in A4 Portrait gọn gàng:
  - Giữ nguyên màu biểu đồ và badge bằng `-webkit-print-color-adjust: exact; print-color-adjust: exact;`.
  - Ẩn hoàn toàn `.sidebar`, `.topbar`, `.tabs`, `.search-bar`, `.btn`, `.no-print`.
  - Dàn bố cục **2 tầng mạch lạc**: Tầng 1 là **Biểu đồ cột Recharts** (`break-inside: avoid`), Tầng 2 là **Bảng số liệu tối giản** không chứa các ghi chú thừa.

---

## 6. HÀM & KỸ THUẬT TẠO MAIN–SUBFORM (MASTER–DETAIL)

### 6.1. Nguyên lý hoạt động của Main–Subform

**Main–Subform (Master–Detail Split View)** chia màn hình thành 2 khung song song:
- **Main Form (trái):** Bảng danh sách bản ghi kèm thanh tìm kiếm, lọc và phân trang.
- **Subform (phải):** Khung chi tiết của bản ghi đang được chọn, tự động xuất hiện khi người dùng bấm vào một dòng bất kỳ trên bảng và ẩn đi khi đóng hoặc bấm lại dòng đó.

**Lợi ích nghiệp vụ:** Người quản trị duyệt nhanh nhiều sản phẩm/hóa đơn liên tiếp mà **không mất vị trí cuộn, không mất bộ lọc đang tìm và không phải chuyển trang đi/về**.

Hệ thống đã triển khai nhất quán kỹ thuật này ở **Quản lý Sản phẩm** (`ProductManager.tsx` + `ProductDetailPanel.tsx`), **Quản lý Hóa đơn** (`InvoiceManager.tsx` + `InvoiceDetailPanel.tsx`) và **Quản lý Đơn hàng** (`OrderManager.tsx` + `OrderDetailPanel.tsx`).

### 6.2. 6 kỹ thuật cốt lõi trong code thực tế (`ProductManager.tsx` & `ProductDetailPanel.tsx`)

#### Kỹ thuật 1: State chọn dòng (`selectedId`) & đồng bộ tải lại (`detailRefreshKey`)
```tsx
// admin/src/components/products/ProductManager.tsx
const [selectedId, setSelectedId] = useState<number | null>(null);
const [detailRefreshKey, setDetailRefreshKey] = useState(0);

// Khi thao tác ở Main Form (ẩn/hiện, sửa, thêm biến thể), tăng detailRefreshKey để Subform tự fetch lại:
async function toggleActive(p: ProductListItem) {
  await productService.setActive(p.productId, !p.isActive);
  await reload();
  if (selectedId === p.productId) setDetailRefreshKey((k) => k + 1);
}

// Khi xóa sản phẩm đang mở, tự động đóng Subform:
async function remove(p: ProductListItem) {
  await productService.remove(p.productId);
  if (selectedId === p.productId) setSelectedId(null);
  await reload();
}
```

#### Kỹ thuật 2: Bố cục CSS Grid 2 cột co giãn động + chống tràn ngang (`minWidth: 0`)
```tsx
<div
  style={{
    display: 'grid',
    // Chưa chọn dòng -> 1 cột chiếm 100%; đã chọn -> Main linh hoạt + Subform cố định 460px
    gridTemplateColumns: selectedId ? 'minmax(0, 1fr) 460px' : 'minmax(0, 1fr)',
    gap: 20,
    alignItems: 'start',
  }}
>
  <div className="card" style={{ marginBottom: 0, minWidth: 0 }}>
    {/* Main Form: SearchBar + Table + Pagination */}
  </div>

  {selectedId !== null && (
    <aside
      style={{
        position: 'sticky',
        top: 16,
        maxHeight: 'calc(100vh - 32px)',
        overflowY: 'auto',
        minWidth: 0,
        width: '100%',
      }}
    >
      <ProductDetailPanel
        productId={selectedId}
        basePath={basePath}
        canEdit={canEdit}
        refreshKey={detailRefreshKey}
        onEdit={(prod) => setModal({ product: prod })}
        onAddVariants={(prod) => setBulkModal({ productId: prod.productId, productName: prod.productName })}
        onClose={() => setSelectedId(null)}
      />
    </aside>
  )}
</div>
```
> **Lưu ý CSS quan trọng:** Dùng `minmax(0, 1fr)` và `minWidth: 0` là bắt buộc trong CSS Grid khi bên trong có `<table>` cuộn ngang, nếu không bảng sẽ đẩy vỡ layout tràn khỏi màn hình.

#### Kỹ thuật 3: Sự kiện click vùng trống của dòng + chặn nổi bọt (`e.stopPropagation()`)
```tsx
<tr
  key={p.productId}
  onClick={() => setSelectedId((cur) => (cur === p.productId ? null : p.productId))}
  onKeyDown={(e) => {
    if (e.key === 'Enter') setSelectedId(p.productId);
  }}
  tabIndex={0}
  style={{
    cursor: 'pointer',
    background: selectedId === p.productId ? '#eef2ff' : undefined, // Highlight dòng đang chọn
  }}
>
  <td><Thumb src={p.imageUrl} alt={p.productName} /></td>
  <td>
    {/* Bấm vào link tên SP sẽ điều hướng sang trang chi tiết đầy đủ, không toggle Subform */}
    <Link to={`${basePath}/${p.productId}`} className="link" onClick={(e) => e.stopPropagation()}>
      {p.productName}
    </Link>
  </td>
  ...
  {/* Cột nút thao tác (Chi tiết / Biến thể / Ẩn / Xóa) chặn nổi bọt để không đóng/mở nhầm Subform */}
  <td className="actions" onClick={(e) => e.stopPropagation()}>
    ...
  </td>
</tr>
```

#### Kỹ thuật 4: Khung Subform trượt dính (`position: sticky`) & tự nạp dữ liệu theo `productId` / `refreshKey`
```tsx
// admin/src/components/products/ProductDetailPanel.tsx
const load = useCallback(async () => {
  setError('');
  try {
    setProduct(await productService.get(productId));
  } catch (err) {
    setError(getErrorMessage(err));
  }
}, [productId]);

useEffect(() => {
  setProduct(null);     // Xóa dữ liệu cũ tránh hiển thị nhầm sản phẩm trước
  setActiveImgIdx(0);   // Reset gallery về ảnh đầu tiên mặc định
  void load();
}, [load, refreshKey]);
```

#### Kỹ thuật 5: Tab điều hướng nội bộ trong Subform & Gallery nhiều ảnh
- Subform `ProductDetailPanel` chia làm **2 tab** giống `InvoiceDetailPanel`:
  1. **`Thông tin sản phẩm`**: Hiển thị Gallery ảnh (dùng `parseImageUrls(product.imageUrl)`, mặc định ảnh `index = 0`, có thanh thumbnail bấm chuyển ảnh + bộ đếm `Ảnh 1 / N`), giá bán, trạng thái, danh mục, thương hiệu, nhà cung cấp, tổng tồn kho, mô tả.
  2. **`Biến thể (n)`**: Bảng gọn (`table--compact`) hiển thị `SKU`, `Size`, `Màu` (kèm `ColorDot`) và tồn kho từng biến thể + nút `+ Thêm biến thể` gọi ngược `onAddVariants` lên `ProductManager`.

#### Kỹ thuật 6: So sánh nhanh với `InvoiceManager.tsx` (Hóa đơn)
`InvoiceManager.tsx` dùng chung chuẩn layout `gridTemplateColumns: selectedId ? 'minmax(0, 1fr) 460px' : 'minmax(0, 1fr)'` và `<aside style={{ position: 'sticky', top: 16, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' }}>`, ngoài ra còn bổ sung cơ chế **auto-polling mỗi 6 giây** (`setInterval(() => void load(true), 6000)`) và tự làm mới khi cửa sổ nhận lại focus (`window.addEventListener('focus', ...)`) để cập nhật trạng thái thanh toán theo thời gian thực.

---

## 7. BỘ CÂU HỎI VẤN ĐÁP THƯỜNG GẶP & GỢI Ý TRẢ LỜI

### Câu 1: Tại sao dự án tách thêm tầng `Service` và `Repository` thay vì viết SQL luôn trong `Controller`?
> **Trả lời:**
> - **Tách biệt trách nhiệm (Separation of Concerns):** `Controller` chỉ lo giao thức HTTP (`req`/`res`, status code, header file Excel). `Service` lo logic nghiệp vụ và điều phối `Transaction` (ví dụ tạo nhân viên phải ghi cả bảng `employees` và `users`). `Repository` chỉ lo câu lệnh T-SQL.
> - **Tái sử dụng:** Cùng một hàm trong `productRepository` hay `reportRepository` được gọi bởi nhiều Service/endpoint khác nhau (API JSON, API xuất Excel, POS, Mobile).
> - **Dễ bảo trì & kiểm thử:** Đổi cấu trúc bảng hoặc tối ưu SQL chỉ sửa trong `Repository`, không ảnh hưởng tới `Controller`.

### Câu 2: Làm sao hệ thống chống được lỗi SQL Injection?
> **Trả lời:**
> Toàn bộ câu truy vấn đều đi qua hàm `query(text, params, exec)` trong `backend/src/config/database.ts`. Mọi tham số đầu vào được bind bằng `request.input(name, sqlType, value)` (Parameterized Query) kết hợp validate chặt kiểu dữ liệu trước bằng **Zod**. Kể cả các điều kiện sắp xếp động (như `by: 'quantity' | 'revenue'`) cũng chỉ chọn từ whitelist cố định, không bao giờ nối trực tiếp chuỗi người dùng nhập vào SQL.

### Câu 3: Hệ thống xử lý trường hợp 2 người cùng mua hoặc xuất đôi giày cuối cùng trong kho (Race Condition) như thế nào?
> **Trả lời:**
> Mọi thay đổi tồn kho bắt buộc đi qua bảng `inventory_transactions`. Trigger `trg_invtx_apply` (INSTEAD OF INSERT) đọc số tồn hiện tại bằng gợi ý khóa **`FROM product_variants pv WITH (UPDLOCK, HOLDLOCK)`**. Giao dịch thứ nhất giữ khóa cập nhật cho tới khi commit; giao dịch thứ hai phải đợi, sau đó đọc số tồn mới nhất, thấy `stock_after < 0` nên tự động `ROLLBACK TRANSACTION` và ném lỗi `51011: Không đủ tồn kho`.

### Câu 4: Tại sao không cho sửa trực tiếp cột `stock_quantity` trong bảng `product_variants`?
> **Trả lời:**
> Vì `stock_quantity` là trạng thái dẫn xuất, còn `inventory_transactions` là **sổ cái nguồn chân lý duy nhất (Single Source of Truth)** theo mô hình append-only. Nhờ 3 trigger (`trg_variants_guard_stock`, `trg_invtx_immutable`, `trg_invtx_apply`) cùng cơ chế cờ `SESSION_CONTEXT(N'stock_apply')`, mọi biến động nhập/bán/hủy/trả/kiểm kê đều truy vết được rõ ràng (`stock_before`, `stock_after`, chứng từ gốc, người thao tác) và không bao giờ lệch giữa tồn kho thực tế với thẻ kho.

### Câu 5: Cơ chế xóa mềm (`is_deleted`) hoạt động ra sao và tại sao cần Filtered Unique Index?
> **Trả lời:**
> Các bảng chính (`employees`, `users`, `products`, `product_variants`, `suppliers`, `purchase_receipts`...) đều dùng `is_deleted = 1, deleted_at = SYSUTCDATETIME()` thay vì `DELETE` vật lý để bảo toàn lịch sử hóa đơn và báo cáo tài chính cũ.
> Tuy nhiên nếu tạo `UNIQUE` thông thường trên `username` hoặc `sku`, bản ghi đã xóa mềm sẽ chiếm chỗ mãi mãi. Vì vậy dự án dùng **Filtered Unique Index** của SQL Server: `CREATE UNIQUE INDEX uq_variants_sku ON product_variants(sku) WHERE is_deleted = 0;` — đảm bảo không trùng ở dữ liệu đang sống nhưng vẫn tái sử dụng được mã sau khi xóa mềm.

### Câu 6: Trong `product.repository.ts` và `report.repository.ts`, tại sao dùng `OUTER APPLY` thay vì `LEFT JOIN` + `GROUP BY`?
> **Trả lời:**
> Khi một sản phẩm cần tổng hợp đồng thời nhiều nhánh 1-N độc lập (biến thể `product_variants`, lượt bán `invoice_details`, khuyến mãi `promotion_products`, đánh giá `product_reviews`), nếu `LEFT JOIN` tất cả rồi `GROUP BY` sẽ xảy ra **tích Descartes làm nhân bản dòng** khiến `SUM()` và `COUNT()` bị sai lệch. Dùng `OUTER APPLY` tính tổng gọn từng nhánh theo `product_id` giúp kết quả chính xác tuyệt đối, câu SQL mạch lạc và tận dụng tốt các index theo `product_id`.

### Câu 7: Hàm `setActor` (`sp_set_session_context`) có tác dụng gì trong `withTransaction`?
> **Trả lời:**
> Vì ứng dụng dùng chung 1 tài khoản SQL Server (Connection Pool), Trigger trong SQL Server không biết ai là người đăng nhập ứng dụng. Đầu mỗi `withTransaction`, Backend gọi `EXEC sp_set_session_context @key = N'user_id', @value = @userId` để gắn `user_id` từ JWT vào ngữ cảnh của đúng connection/transaction đó. Nhờ vậy các Trigger (`trg_receipt_details_ai`, `trg_receipts_au`, `trg_products_audit`, `trg_users_audit`) tự động ghi đúng `created_by` / `actor_user_id`.

### Câu 8: Nếu hủy phiếu nhập kho (M5) nhưng hàng trong phiếu đó đã đem bán rồi thì sao?
> **Trả lời:**
> Khi gọi `receiptService.remove`, Backend cập nhật `purchase_receipts.is_deleted = 1` trong transaction. Trigger `trg_receipts_au` tự động chèn các dòng `IMPORT_REVERSAL` với số lượng âm (`-quantity`) vào `inventory_transactions`. Trigger `trg_invtx_apply` kiểm tra tồn kho từng biến thể; nếu `stock_after < 0` sẽ rollback toàn bộ và ném mã `51011`. `receiptService.remove` bắt đúng mã `51011` và trả HTTP `409 Conflict` thông báo không thể hủy vì hàng đã xuất bán.

### Câu 9: Báo cáo Tổng thu – chi – lợi nhuận (M15) tính công thức ra sao? Tại sao phải trừ bảng `refunds`?
> **Trả lời:**
> - **Tổng thu thuần** = `SUM(invoices.amount_payable)` của đơn `order_status = 'DELIVERED'` trừ đi `SUM(refunds.amount)` của các giao dịch hoàn tiền `status = 'SUCCESS'`. Nếu không trừ `refunds`, các đơn đã giao nhưng sau đó khách trả hàng hoàn tiền sẽ làm doanh thu bị đội ảo.
> - **Tổng chi** = `SUM(purchase_receipts.total_amount)` của các phiếu nhập còn hiệu lực (`is_deleted = 0`).
> - **Lợi nhuận** = `Tổng thu thuần − Tổng chi`.
> - Ngoài ra, khi lọc khoảng thời gian (3/6/9 tháng hoặc 7 ngày), Backend tự điền đủ các mốc thời gian có giá trị `0 đ` để trục X của biểu đồ không bị nhảy cóc.

### Câu 10: Phân quyền báo cáo M15 được bảo vệ như thế nào? Nếu nhân viên `SALES` tự gọi API xuất Excel bằng Postman thì sao?
> **Trả lời:**
> Phân quyền được áp dụng **2 lớp**:
> - **Frontend:** Ẩn các tab tài chính/nhân viên/khách hàng/địa điểm và ẩn nút Xuất Excel / In PDF đối với `SALES`.
> - **Backend (bảo vệ thực sự):** Middleware `requireRole(ADMIN)` chặn cứng ở `report.routes.ts` cho `/financial-matrix`, `/employee-matrix`, `/customer-matrix`, `/locations`, `/:key`. Riêng `/product-matrix` cho phép `(ADMIN, SALES)` xem JSON, nhưng trong `sendExcelOrJson` của `report.controller.ts` vẫn kiểm tra lại `req.user?.role !== ROLES.ADMIN` khi `format === 'xlsx'` và trả về `403 Forbidden`.

### Câu 11: Giải thích cách làm Main–Subform ở màn hình Sản phẩm và cách tránh xung đột sự kiện click?
> **Trả lời:**
> - `ProductManager` dùng state `selectedId` để điều khiển CSS Grid 2 cột động (`minmax(0, 1fr) 460px` khi mở, `minmax(0, 1fr)` khi đóng) và đặt `ProductDetailPanel` trong thẻ `<aside>` có `position: sticky`.
> - Mỗi dòng `<tr>` có `onClick` để bật/tắt `selectedId`.
> - Để tránh xung đột khi bấm vào `<Link>` tên sản phẩm hoặc các nút **Chi tiết / Biến thể / Ẩn / Xóa**, các phần tử này gọi `e.stopPropagation()` để chặn sự kiện nổi bọt lên `<tr>`.
> - Khi chỉnh sửa hoặc ẩn/hiện sản phẩm ở bảng chính, state `detailRefreshKey` tăng lên giúp Subform tự động tải lại dữ liệu mới nhất.

### Câu 12: Khi một sản phẩm có nhiều ảnh, làm sao hiển thị đúng ảnh đại diện ở bảng danh sách và đầy đủ ảnh trong Subform?
> **Trả lời:**
> Chuỗi nhiều đường dẫn lưu trong `image_url` (ngăn cách bởi dấu phẩy) được xử lý qua 2 hàm tiện ích tại `admin/src/utils/format.ts`:
> - `parseImageUrls(src)` tách thành mảng URL hoàn chỉnh (tự gắn host backend cho `/uploads/...`) để `ProductDetailPanel` render thành Gallery có ảnh lớn + dải thumbnail chuyển ảnh.
> - `resolveImageUrl(src)` trả về `parseImageUrls(src)[0] ?? ''`, giúp component `<Thumb />` ở bảng danh sách và POS luôn tự động lấy **ảnh đầu tiên** làm ảnh đại diện mặc định, không bị lỗi ảnh vỡ khi lưu nhiều URL.

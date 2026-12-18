# Tasks

## 1. Dữ liệu và API món (catalog)

- [ ] 1.1 `apps/api/prisma/schema.prisma`: thêm `subUnit String?`, `subUnitFactor Decimal? @db.Decimal(10,3)` vào `Product`; `prisma migrate dev --name product-sub-unit` tạo migration và `pnpm --filter @qlbh/api build` qua
- [ ] 1.2 `apps/api/src/catalog/catalog.controller.ts` / `catalog.service.ts`: thêm hai trường vào DTO tạo/sửa món, kiểm tra "Đơn vị phụ cần có tên và hệ số quy đổi" và "Hệ số quy đổi phải > 0", trả `subUnit`, `subUnitFactor` (number) trong danh sách và chi tiết món; `packages/shared/src/api.ts` `ProductView` thêm hai trường; kiểm bằng `curl` 4 scenario của spec catalog
- [ ] 1.3 `apps/web/src/pages/Products.tsx`: thêm ô "Đơn vị phụ" và "= ? <đơn vị chính>" vào form món; kiểm tay: khai báo "lạng = 0,1" cho món kg rồi mở lại thấy đúng

## 2. Nhập theo đơn vị phụ (orders)

- [ ] 2.1 `packages/shared/src/money.ts`: thêm `toMainQty(n, factor)` (làm tròn 3 chữ số), xuất qua `index.ts`; test vitest trong `packages/shared/src/core.test.ts` (3 × 0,1 = 0,3; 7 × 0,1 = 0,7 không lỗi dấu phẩy động; 1 × 1/3 = 0,333); `pnpm --filter @qlbh/shared test` qua
- [ ] 2.2 `apps/web/src/pages/OrderForm.tsx`: ô món có đơn vị phụ thêm công tắc đơn vị chính/phụ; chế độ phụ thì +/− bước 1, ô nhập theo đơn vị phụ, lưu vào `qty` bằng `toMainQty`, hiện "N <phụ> = X <chính>"; kiểm tay 4 scenario của spec orders; `pnpm --filter @qlbh/web build` qua

## 3. Đồng bộ tài liệu

- [ ] 3.1 `README.md` bỏ "Đơn vị phụ "lạng"" khỏi mục "Chưa làm"; dòng §5 "Đơn vị phụ" trong `docs/requirements-vs-code.md` thành "Đúng"; `pnpm test` toàn repo qua

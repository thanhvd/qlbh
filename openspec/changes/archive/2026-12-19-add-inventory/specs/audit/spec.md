# Spec Delta

## ADDED Requirements

### Requirement: Thao tác phiếu kho được ghi
Hệ thống SHALL ghi nhật ký `entity` "stockEntry" với `entityId` là id phiếu, trong cùng transaction với thao tác: `create` (`after` = phiếu kèm danh sách trừ nếu là phiếu nấu), `update` (`before`/`after` = phiếu kèm danh sách trừ), `delete` (`before` = phiếu, kèm id các phiếu huỷ, kiểm kê bị xoá theo lô).

#### Scenario: Sửa số lượng nấu
- **WHEN** người dùng sửa phiếu nấu 21 từ 30 hộp thành 28 hộp
- **THEN** có bản ghi `stockEntry`/`21`/`update` với `before.qty = 30` và `after.qty = 28`

# Spec Delta

## ADDED Requirements

### Requirement: Thao tác nguyên liệu và công thức được ghi
Hệ thống SHALL ghi nhật ký: `ingredient` `create` (`after` = dữ liệu gửi lên), `update` (`before`/`after` = nguyên liệu), `delete` (`before` = nguyên liệu); `ingredientPrice` `create` (`after` = mức giá) và `delete` (`before` = mức giá); `recipe` `save` và `delete` với `entityId` dạng `product:<id>` hoặc `ingredient:<id>`, `before` = công thức cũ kèm các dòng (null nếu chưa có), `after` = công thức mới kèm các dòng (null khi bỏ).

#### Scenario: Sửa công thức
- **WHEN** admin đổi số lượng chân gà trong công thức món 12 từ 2 kg thành 2,2 kg
- **THEN** có bản ghi `recipe`/`product:12`/`save` với `before` chứa dòng chân gà 2 kg và `after` chứa dòng chân gà 2,2 kg

#### Scenario: Xoá giá nguyên liệu
- **WHEN** admin xoá mức giá 90.000đ áp dụng 15/12 của "Chân gà"
- **THEN** có bản ghi `ingredientPrice`/`delete` với `before` là mức giá đó, và mức giá vẫn tra được theo id vì bị xoá mềm

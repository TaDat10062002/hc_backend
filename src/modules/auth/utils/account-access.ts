// Tài khoản còn sử dụng được; còn đăng nhập được hay không tùy trạng thái tenant.
export const isUsableStatus = (status: string) =>
  status === 'ACTIVE' || status === 'RETAINED';

// Xét tenant trước, user sau. Tài khoản không thuộc tenant bỏ qua bước tenant.
export function canAccess(
  tenantStatus: string | null,
  userStatus: string,
  role: string | null,
): boolean {
  if (tenantStatus === null || tenantStatus === 'ACTIVE')
    return userStatus === 'ACTIVE';
  if (tenantStatus === 'EXCEEDED')
    return (
      userStatus === 'RETAINED' || (userStatus === 'ACTIVE' && role === 'ADMIN')
    );
  return false;
}

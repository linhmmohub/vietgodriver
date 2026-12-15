/** Đổi lỗi kỹ thuật (Firebase, mạng) sang câu tiếng Việt dễ hiểu. */
export const QUOTA_MSG = 'Hệ thống dữ liệu đã dùng hết hạn mức miễn phí trong ngày. Web sẽ dùng lại được sau 15:00 (giờ VN). Bot Zalo vẫn điểm danh bình thường và sẽ tự gửi bù.';

export function friendlyError(e: unknown): string {
  const m = String((e as any)?.message ?? e ?? '');
  const code = String((e as any)?.code ?? '');
  if (/RESOURCE_EXHAUSTED|Quota exceeded|quota/i.test(m) || code === 'resource-exhausted') return QUOTA_MSG;
  if (/permission|PERMISSION_DENIED|insufficient permissions/i.test(m) || code === 'permission-denied') return 'Tài khoản không có quyền xem mục này, hoặc phiên đăng nhập đã hết. Đăng nhập lại.';
  if (/unauthenticated|UNAUTHENTICATED|auth\/|id-token-expired/i.test(m) || code === 'unauthenticated') return 'Phiên đăng nhập đã hết. Đăng nhập lại.';
  if (/Failed to fetch|NetworkError|network|offline|UNAVAILABLE|DEADLINE_EXCEEDED|ETIMEDOUT/i.test(m) || code === 'unavailable') return 'Mất kết nối mạng hoặc máy chủ đang chậm. Kiểm tra Internet rồi thử lại.';
  return m || 'Có lỗi, thử lại sau.';
}
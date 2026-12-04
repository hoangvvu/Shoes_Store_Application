import { create } from 'zustand';
import { notificationService } from '@/services/notification.service';

interface NotificationState {
  /** Số thông báo chưa đọc — nguồn duy nhất cho chấm đỏ trên chuông ở trang chủ. */
  unreadCount: number;
  /** Hỏi lại server; nếu lỗi mạng thì giữ nguyên số cũ (không nhảy về 0). */
  refresh: () => Promise<void>;
}

/** Thời điểm bắt đầu request đang chạy (0 = không có). Quá 10s coi như treo và cho phép gọi lại. */
const dbg = (...a: unknown[]) => { if (__DEV__) console.log('[notif]', ...a); };
let inFlightSince = 0;
const STUCK_MS = 10_000;
let requestSeq = 0;

export const useNotificationStore = create<NotificationState>((set) => ({
  unreadCount: 0,
  async refresh() {
    // Đang có request chạy thì bỏ qua, tránh chồng request khi poll nhanh
    if (inFlightSince && Date.now() - inFlightSince < STUCK_MS) {
      dbg('bỏ qua: request trước chưa xong');
      return;
    }
    inFlightSince = Date.now();
    dbg('gọi unread-count...');
    const seq = ++requestSeq;
    try {
      const count = await notificationService.fetchUnreadCount();
      // Chỉ nhận kết quả của request mới nhất
      dbg('server trả về unreadCount =', count);
      if (seq === requestSeq) set({ unreadCount: count });
    } catch (e: any) {
      // giữ số cũ, nhưng log để biết vì sao không cập nhật (401 hết hạn token? 429 rate limit? mất mạng?)
      if (__DEV__) console.warn('[notif] unread-count lỗi:', e?.response?.status ?? e?.message);
    } finally {
      if (seq === requestSeq) inFlightSince = 0;
    }
  },
}));

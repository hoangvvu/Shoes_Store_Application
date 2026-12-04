import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useNotificationStore } from '@/store/useNotificationStore';

/** Khoảng thời gian tự hỏi lại server khi màn hình đang mở. */
const POLL_MS = 5_000;

/**
 * Số thông báo chưa đọc cho chấm đỏ trên chuông. Tự cập nhật, không cần reload:
 * - lấy ngay khi màn hình được focus,
 * - cứ 5 giây hỏi lại 1 lần khi màn hình đang mở,
 * - lấy ngay khi mở lại app từ nền.
 */
export function useUnreadBadge(): number {
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  if (__DEV__) console.log('[badge] render, unreadCount =', unreadCount);

  useFocusEffect(
    useCallback(() => {
      if (__DEV__) console.log('[badge] FOCUS -> bắt đầu polling');
      const refresh = () => void useNotificationStore.getState().refresh();
      refresh();
      const timer = setInterval(refresh, POLL_MS);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => {
        if (__DEV__) console.log('[badge] BLUR -> dừng polling');
        clearInterval(timer);
        sub.remove();
      };
    }, []),
  );

  return unreadCount;
}

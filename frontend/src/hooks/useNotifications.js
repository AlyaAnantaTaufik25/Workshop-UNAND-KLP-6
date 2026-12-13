import { useCallback, useEffect, useState } from 'react';
import { notificationsApi } from '../api';
import { subscribeNotifications } from '../api/realtime';
import useAutoRefresh from './useAutoRefresh';

export default function useNotifications({ onNew } = {}) {
  const [items, setItems] = useState([]);

  const reload = useCallback(async () => {
    try { setItems(await notificationsApi.list()); } catch { }
  }, []);

  // oxlint-disable-next-line react/set-state-in-effect -- ambil data dari server (sinkronisasi sistem eksternal)
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => subscribeNotifications(payload => { reload(); onNew?.(payload); }), [reload, onNew]);
  useAutoRefresh(reload, { interval: 120000, minGap: 10000 });

  const markRead = useCallback(async id => {
    try { await notificationsApi.markRead(id); } catch { }
    reload();
  }, [reload]);

  return { items, unread: items.filter(n => n.belumDibaca).length, markRead, reload };
}

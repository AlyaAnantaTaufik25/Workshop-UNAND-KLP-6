import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export default function useUrlState(key, initial = '') {
  const [params, setParams] = useSearchParams();
  const value = params.has(key) ? params.get(key) : initial;

  const setValue = useCallback(next => {
    setParams(() => {
      const out = new URLSearchParams(window.location.search);
      const current = out.has(key) ? out.get(key) : initial;
      const resolved = typeof next === 'function' ? next(current) : next;
      if (resolved === initial || resolved === '' || resolved === null || resolved === undefined) out.delete(key);
      else out.set(key, String(resolved));
      return out;
    }, { replace: true });
  }, [key, initial, setParams]);

  return [value, setValue];
}

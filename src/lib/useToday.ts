import { useEffect, useState } from 'react';
import { vnNow } from '../../shared/model';

/** Ngày giờ VN, tự cập nhật mỗi phút. */
export function useVnNow() {
  const [n, setN] = useState(() => vnNow());
  useEffect(() => { const t = setInterval(() => setN(vnNow()), 60_000); return () => clearInterval(t); }, []);
  return n;
}

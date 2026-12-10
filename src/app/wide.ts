import { useEffect, useState } from 'react';

/** Pantalla ancha (escritorio o tableta apaisada): a partir de acá se usan dos columnas. */
const QUERY = '(min-width: 1100px)';

export function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return;
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

import { useEffect, useState } from 'react';

/**
 * Tracks connectivity. navigator.onLine only tells us whether the phone has
 * *a* network, not whether our server is reachable - good enough for the
 * banner; real sync failures are handled by the sync engine in milestone 2.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  return online;
}

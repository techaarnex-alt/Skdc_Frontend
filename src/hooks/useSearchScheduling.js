import { useEffect, useRef, useState } from 'react';

// Delay expensive work until typing pauses. Suitable for server-backed search.
export function useDebouncedValue(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedValue(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

// Keep text input responsive while limiting repeated work during rapid typing.
export function useThrottledValue(value, interval = 100) {
  const [throttledValue, setThrottledValue] = useState(value);
  const lastRunRef = useRef(0);
  const queuedValueRef = useRef(value);
  const timerRef = useRef(null);

  useEffect(() => {
    queuedValueRef.current = value;
    const elapsed = Date.now() - lastRunRef.current;
    const publish = () => {
      lastRunRef.current = Date.now();
      timerRef.current = null;
      setThrottledValue(queuedValueRef.current);
    };

    if (elapsed >= interval) {
      window.clearTimeout(timerRef.current);
      publish();
    } else {
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(publish, interval - elapsed);
    }

    return () => window.clearTimeout(timerRef.current);
  }, [value, interval]);

  return throttledValue;
}

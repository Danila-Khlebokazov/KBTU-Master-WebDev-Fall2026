import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

// Loads data with loading/error state. `loader` is called on mount and on reload().
export function useApi(loader, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const requestId = useRef(0);

  // Only the latest request may update state, so slow, outdated responses
  // (e.g. a previous page or search) never overwrite newer results
  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loaderRef.current();
      if (id === requestId.current) setData(result);
    } catch (e) {
      if (id === requestId.current) setError(e.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, setData, loading, error, reload };
}

// Wraps a mutation: tracks pending state and error.
// Returns the result (or true for empty 204 responses), undefined on error.
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(async (fn) => {
    setPending(true);
    setError(null);
    try {
      return (await fn()) ?? true;
    } catch (e) {
      setError(e.message);
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);

  return { pending, error, setError, run };
}

// Filters / sorting / pagination stored in the URL query string, so they survive
// page reloads and can be shared as links. Values equal to the default are omitted.
export function useUrlState(defaults) {
  const [searchParams, setSearchParams] = useSearchParams();

  const state = useMemo(() => {
    const result = { ...defaults };
    Object.keys(defaults).forEach((key) => {
      const raw = searchParams.get(key);
      if (raw !== null) result[key] = typeof defaults[key] === "number" ? Number(raw) || defaults[key] : raw;
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Changing a filter jumps back to page 1 unless the patch sets a "*page" key itself
  const update = useCallback(
    (patch) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const touchesPaging = Object.keys(patch).some((k) => k.endsWith("page"));
          const changes = "page" in defaults && !touchesPaging ? { ...patch, page: defaults.page } : patch;
          Object.entries(changes).forEach(([key, value]) => {
            if (value === undefined || value === null || value === "" || value === defaults[key]) next.delete(key);
            else next.set(key, String(value));
          });
          return next;
        },
        { replace: false },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setSearchParams],
  );

  return [state, update];
}

// Converts {page, pageSize} into the API's limit/offset parameters
export const pageParams = (page, pageSize) => ({ limit: pageSize, offset: (page - 1) * pageSize });

import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client.js";

// Schedule the next poll only after this request settles. Never render data belonging to a previous URL.
export function useResource(path, interval = 0, loader = api, shouldPoll) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({});
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      let poll = true;
      try {
        const data = await loader(path, { signal: controller.signal });
        if (!controller.signal.aborted) setState({ path, data });
        if (shouldPoll) poll = shouldPoll(data);
      } catch (error) {
        if (!controller.signal.aborted)
          setState((previous) => ({
            path,
            data: previous.path === path ? previous.data : null,
            error: error.message,
          }));
      }
      if (interval && poll && !controller.signal.aborted)
        timer = setTimeout(load, interval);
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, interval, loader, version, shouldPoll]);
  return { ...(state.path === path ? state : {}), reload };
}

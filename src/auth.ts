import { useEffect, useRef, useState } from "react";
import { apiPost, quiet } from "./voice";

const enabled = import.meta.env.VITE_GOOGLE_SIGN_IN === "1";
type User = { id: string; name: string; email: string };
type Session = { user: User; expires: number } | { user: null };

export class AccountError extends Error {
  status: number;
  constructor(status: number) {
    super("Account request failed");
    this.status = status;
  }
}

export async function authRequest<T>(
  action: "challenge" | "google" | "session" | "logout" | "sync",
  data: object = {},
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/auth/" + action, {
    ...(await apiPost(data)),
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new AccountError(res.status);
  return res.json();
}

// Only a non-identifying wake-up signal. A signed-in screen always requires
// a fresh server response, including on reload and in other tabs.
const signalKey = "forma.checkSession";
function shouldCheck() {
  try {
    return localStorage.getItem(signalKey) !== null;
  } catch {
    return true;
  }
}
function notifyTabs(active: boolean) {
  try {
    if (active) localStorage.setItem(signalKey, String(Date.now()));
    else localStorage.removeItem(signalKey);
  } catch {
    /* Other tabs also check on focus. */
  }
}

export function useAccount() {
  const [session, setSession] = useState<Session | undefined>(() =>
    enabled && shouldCheck() ? undefined : { user: null },
  );
  const version = useRef(0);
  const changing = useRef(false);
  const user = session?.user ?? null;
  const expires = session?.user ? session.expires : 0;

  useEffect(() => {
    if (!enabled) return;
    function apply(next: Session) {
      if (next.user?.id !== user?.id) quiet();
      setSession(next);
    }
    async function check() {
      if (changing.current || (!user && !shouldCheck())) return;
      const request = ++version.current;
      try {
        const next = await authRequest<Session>("session");
        if (request !== version.current) return;
        if (!next.user) notifyTabs(false);
        apply(next);
      } catch (error) {
        // Preserve an already authenticated workout through a network loss,
        // only until its original expiry. Never hydrate from a local hint.
        if (
          request === version.current &&
          (!user ||
            (error instanceof AccountError &&
              [401, 403].includes(error.status)) ||
            Date.now() >= expires * 1000)
        )
          apply({ user: null });
      }
    }
    function sync(event: StorageEvent) {
      if (event.key !== signalKey && event.key !== null) return;
      ++version.current;
      if (!event.newValue) apply({ user: null });
      else void check();
    }
    function resume() {
      if (document.visibilityState === "visible") void check();
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) void check();
    }
    if (!session) void check();
    const timer = expires
      ? window.setTimeout(
          () => {
            ++version.current;
            apply({ user: null });
            void check();
          },
          Math.max(0, expires * 1000 - Date.now()),
        )
      : undefined;
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", restored);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      ++version.current;
      window.clearTimeout(timer);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [user?.id, expires, session === undefined]);

  async function change(credential?: string) {
    if (changing.current) throw Error("Account request in progress");
    changing.current = true;
    ++version.current;
    try {
      if (credential !== undefined) {
        const login = await authRequest<Session>("google", { credential });
        // Verify the browser accepted our HttpOnly cookie before switching.
        const current = await authRequest<Session>("session");
        if (!current.user || current.user.id !== login.user?.id)
          throw Error("Session unavailable");
        quiet();
        setSession(current);
        notifyTabs(true);
      } else {
        await authRequest("logout");
        quiet();
        setSession({ user: null });
        notifyTabs(false);
      }
    } finally {
      changing.current = false;
    }
  }
  return {
    enabled,
    ready: session !== undefined,
    user,
    signIn: (credential: string) => change(credential),
    signOut: () => change(),
  };
}

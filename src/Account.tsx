import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { LogOut, Monitor, UserRound, X } from "lucide-react";
import { authRequest } from "./auth";
import { SyncPanel } from "./SyncPanel";
import type { WorkoutSync } from "./useWorkoutSync";
import { quiet } from "./voice";
import "./account.css";

type Props = {
  workoutSync: WorkoutSync;
  user: { name: string; email: string; id: string } | null;
  signIn: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
  onOpenChange?: (open: boolean) => void;
};

type Identity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    auto_select: false;
    ux_mode: "popup";
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      theme: "outline";
      size: "large";
      shape: "pill";
      width: number;
      click_listener: () => void;
    },
  ): void;
};

let library: Promise<Identity> | undefined;
function loadIdentity() {
  return (library ??= new Promise<Identity>((resolve, reject) => {
    const script = document.createElement("script");
    function fail() {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
      script.remove();
      library = undefined;
      reject(new Error("Google Sign-In unavailable"));
    }
    const timeout = window.setTimeout(fail, 15000);
    script.async = true;
    script.src = "https://accounts.google.com/gsi/client";
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timeout);
      const id = (
        window as Window & { google?: { accounts?: { id?: Identity } } }
      ).google?.accounts?.id;
      if (id) resolve(id);
      else fail();
    };
    document.head.appendChild(script);
  }));
}

type Challenge = { clientId: string; nonce: string };
type Attempt = {
  ready: Promise<[Identity, Challenge]>;
  expires: number;
  initialized?: boolean;
  clicked?: boolean;
};
type Status =
  "loading" | "ready" | "working" | "unavailable" | "expired" | "failed";

export function Account({
  user,
  signIn,
  signOut,
  onOpenChange,
  workoutSync,
}: Props) {
  const needsAttention = ["conflict", "offline", "error"].includes(
    workoutSync.state.status,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const attempt = useRef<Attempt | null>(null);
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<Status>("ready");
  const working = status === "working";
  // An IP loopback origin can load the GIS library but fail to load its
  // cross-origin button. Keep existing guest data on its original origin.
  const localIP = location.hostname === "127.0.0.1";
  const name = user?.name.trim() || user?.email || "";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();

  function toggle(next: boolean) {
    if (next) {
      quiet();
      setStatus(user ? "ready" : "loading");
    }
    setOpen(next);
    onOpenChange?.(next);
  }

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, [open]);

  async function changeAccount(action: () => Promise<void>) {
    setStatus("working");
    try {
      await action();
      toggle(false);
    } catch {
      setStatus("failed");
    }
  }

  const accept = useEffectEvent((credential?: string) => {
    if (!credential) return setStatus("failed");
    void changeAccount(() => signIn(credential));
  });

  useEffect(() => {
    const target = slot.current;
    if (!open || user || !target) return;
    // Reuse an unclicked Google button’s configuration until shortly before
    // the server's ten-minute deadline. A used challenge is never retried.
    if (!attempt.current || attempt.current.expires <= Date.now()) {
      attempt.current = {
        ready: Promise.all([
          loadIdentity(),
          authRequest<Challenge>("challenge"),
        ]),
        expires: Date.now() + 9 * 60_000,
      };
    }
    const current = attempt.current;
    let closed = false;
    const timer = window.setTimeout(() => {
      if (attempt.current !== current) return;
      attempt.current = null;
      setStatus("expired");
    }, current.expires - Date.now());

    current.ready
      .then(([id, challenge]) => {
        if (closed || current !== attempt.current) return;
        if (!current.initialized) {
          id.initialize({
            client_id: challenge.clientId,
            nonce: challenge.nonce,
            auto_select: false,
            ux_mode: "popup",
            callback: ({ credential }) => {
              if (!dialog.current?.open || current !== attempt.current) return;
              attempt.current = null;
              accept(credential);
            },
          });
          current.initialized = true;
        }
        id.renderButton(target, {
          theme: "outline",
          size: "large",
          shape: "pill",
          width: Math.min(360, target.clientWidth),
          click_listener: () => {
            current.clicked = true;
          },
        });
        setStatus("ready");
      })
      .catch(() => {
        if (current !== attempt.current) return;
        attempt.current = null;
        if (!closed) setStatus("unavailable");
      });

    return () => {
      closed = true;
      clearTimeout(timer);
      target.replaceChildren();
      if (current.clicked && attempt.current === current)
        attempt.current = null;
    };
  }, [open, user, retry]);

  const error =
    status === "unavailable"
      ? "Google Sign-In couldn’t load. Check your connection and try again."
      : status === "expired"
        ? "Your sign-in window expired. Start again to continue."
        : status === "failed"
          ? user
            ? "Sign-out failed. Please try again."
            : "Forma couldn’t verify your sign-in. Try again."
          : null;

  return (
    <>
      <button
        className={user ? "account-trigger signed-in" : "account-trigger"}
        aria-label={user ? "Your account" : "Sign in"}
        data-sync={user && needsAttention ? "review" : undefined}
        title={user && needsAttention ? "Review workout sync" : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => toggle(true)}
      >
        {user ? (
          initials
        ) : (
          <>
            <UserRound size={17} aria-hidden />
            <span>Sign in</span>
          </>
        )}
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="account-dialog"
            aria-labelledby="account-title"
            aria-describedby="account-storage"
            onCancel={(event) => {
              event.preventDefault();
              if (!working) toggle(false);
            }}
            onClick={(event) => {
              if (!working && event.target === event.currentTarget)
                toggle(false);
            }}
          >
            <div className="account-body">
              <button
                className="icon close"
                aria-label="Close"
                disabled={working}
                onClick={() => toggle(false)}
              >
                <X size={18} />
              </button>
              <div className="account-symbol" aria-hidden>
                {user ? initials : <img src="/forma.svg" width={28} alt="" />}
              </div>
              <h2 id="account-title">
                {user ? "Your account" : "Sign in to Forma"}
              </h2>
              {user && (
                <div className="account-person">
                  {user.name && <strong>{user.name}</strong>}
                  <p>{user.email}</p>
                </div>
              )}
              {user ? (
                <SyncPanel {...workoutSync} />
              ) : (
                <p id="account-storage">
                  <Monitor size={18} aria-hidden />
                  <span>
                    Guest workouts stay separate. After signing in, you can
                    choose to sync your plans and progress.
                  </span>
                </p>
              )}
              <p className="account-privacy">
                {user
                  ? "Sessions last up to eight hours."
                  : "Forma uses your Google ID, name and email for your profile and session."}{" "}
                <a
                  href="/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Privacy policy
                </a>
              </p>
              {error && <p role="alert">{error}</p>}
              {user ? (
                <button
                  className="secondary"
                  disabled={working}
                  onClick={() => changeAccount(signOut)}
                >
                  <LogOut size={17} />
                  {working ? "Signing out…" : "Sign out"}
                </button>
              ) : localIP ? (
                <>
                  <p>
                    For Google sign-in, open Forma on localhost and choose Sign
                    in. Your guest workouts stay at this address.
                  </p>
                  <a
                    href={`http://localhost:${location.port}/`}
                    className="primary local-account"
                  >
                    Open localhost
                  </a>
                </>
              ) : (
                <>
                  <div
                    className="account-google"
                    ref={slot}
                    style={{
                      display:
                        status === "ready" || status === "loading"
                          ? undefined
                          : "none",
                    }}
                  />
                  {error ? (
                    <button
                      className="secondary"
                      onClick={() => {
                        setStatus("loading");
                        setRetry((value) => value + 1);
                      }}
                    >
                      Try again
                    </button>
                  ) : (
                    status !== "ready" && (
                      <p role="status">
                        {working ? "Signing in…" : "Loading Google Sign-In…"}
                      </p>
                    )
                  )}
                </>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}

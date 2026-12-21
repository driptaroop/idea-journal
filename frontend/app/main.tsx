/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  Outlet,
  Link,
  useNavigate,
} from "@tanstack/react-router";
import { DropdownMenu } from "radix-ui";
import {
  Bot,
  Trash2,
  History,
  ArrowRightLeft,
  House,
  LibraryBig,
  Info,
  Plus,
  ChevronDown,
  LogOut,
  CodeXml,
  ArrowRight,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
import { api, queries, result, session, type Model } from "./api";
import { detailSearch, Home, Detail, About, validate } from "./pages";
import { Editor } from "./editor";
import { Mark } from "../shared/mark";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/space-grotesk";
import "../prototype/style.css";
import "../prototype/journal.css";
import "../prototype/color.css";
import "../prototype/browse.css";
import "../prototype/research.css";
import "../prototype/delivery.css";
import "./app.css";

import {
  CompareButton,
  SelectionProvider,
  comparisonSearch,
} from "./selection";
import "./evaluation.css";
import "./agents.css";
import "./resilience.css";
import { Trash } from "./organize";
import Transfer from "./transfer";
import { ActivityPage } from "./activity";
import { KeyboardHelp, Skip, useShortcuts } from "./keyboard";
import "./reader.css";
const Changes = lazy(() =>
  import("./browse").then((m) => ({ default: m.Changes })),
);
const Browse = lazy(() => import("./browse"));
const Agents = lazy(() => import("./agents"));
const Comparison = lazy(() => import("./comparison"));
const root = createRootRoute({ component: App });
const routes = [
  createRoute({ getParentRoute: () => root, path: "/trash", component: Trash }),
  createRoute({
    getParentRoute: () => root,
    path: "/transfer",
    component: Transfer,
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/agents",
    component: () => (
      <Suspense
        fallback={<main className="live-page">Opening agent access…</main>}
      >
        <Agents />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/changes",
    component: () => (
      <Suspense fallback={<main>Opening changes…</main>}>
        <Changes />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/activity",
    component: ActivityPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/compare",
    validateSearch: comparisonSearch,
    component: () => (
      <Suspense
        fallback={<main className="live-page">Opening comparison…</main>}
      >
        <Comparison />
      </Suspense>
    ),
  }),
  createRoute({ getParentRoute: () => root, path: "/", component: Home }),
  createRoute({
    getParentRoute: () => root,
    path: "/browse",
    validateSearch: validate,
    component: () => (
      <Suspense fallback={<main className="live-page">Opening library…</main>}>
        <Browse />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/ideas/$ideaId",
    validateSearch: detailSearch,
    component: Detail,
  }),
  createRoute({ getParentRoute: () => root, path: "/about", component: About }),
];
const router = createRouter({ routeTree: root.addChildren(routes) });
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const channel = new BroadcastChannel("idea-journal-session");
channel.onmessage = () => {
  queries.clear();
  location.reload();
};

function App() {
  const auth = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const response = await api.GET("/session");
      if (response.response.status === 401) return null;
      return result(Promise.resolve(response));
    },
  });
  const [capture, setCapture] = useState(false);
  const navigate = useNavigate();
  const help = useShortcuts(!!auth.data, setCapture);
  const logout = useMutation({
    mutationFn: async () => {
      await result(api.DELETE("/session"));
      setCapture(false);
      session();
      channel.postMessage("logout");
      await navigate({ to: "/" });
    },
  });
  useEffect(() => {
    if (!auth.data) return;
    const timer = setTimeout(
      () => session(),
      Math.max(0, Date.parse(auth.data.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [auth.data]);
  if (auth.isError)
    return (
      <main className="signed-out">
        <p role="alert">Cannot reach the installation.</p>
        <button className="primary" onClick={() => auth.refetch()}>
          Try again
        </button>
      </main>
    );
  if (auth.isPending)
    return <main className="signed-out">Opening your library…</main>;
  if (!auth.data) return <SignIn />;
  const name = auth.data.username;
  return (
    <SelectionProvider>
      <div className="journal live">
        <Skip />
        <header className="journal-header">
          <Link to="/" className="brand">
            <Mark reverse />
          </Link>
          <nav aria-label="Main">
            <Link to="/" activeOptions={{ exact: true }}>
              <House />
              Home
            </Link>
            <Link to="/browse">
              <LibraryBig />
              Browse
            </Link>
            <Link to="/about">
              <Info />
              About
            </Link>
          </nav>
          <Theme />
          <CompareButton />
          <button
            className="primary"
            aria-keyshortcuts="Alt+n"
            onClick={() => setCapture(true)}
          >
            <Plus />
            New idea
          </button>
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger
              className="account"
              aria-label={name + " account"}
            >
              <span
                className="avatar"
                aria-hidden
                data-initials={name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join("")
                  .toUpperCase()}
              />
              <span>{name}</span>
              <ChevronDown />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="account-menu"
                align="end"
                sideOffset={10}
                collisionPadding={12}
              >
                <DropdownMenu.Label>
                  <small>Signed in as</small>
                  <strong>{name}</strong>
                </DropdownMenu.Label>
                <DropdownMenu.Item asChild>
                  <Link to="/agents">
                    <Bot /> Agent access
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <Link to="/transfer">
                    <ArrowRightLeft /> Import and export
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <a href="/api/" target="_blank" rel="noreferrer">
                    <CodeXml /> API reference
                  </a>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => logout.mutate()}>
                  <LogOut />
                  Log out
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </header>
        {logout.error && <p role="alert">{logout.error.message}</p>}
        <Outlet />
        <footer className="live-footer">
          <Mark symbol />
          <span>Idea Journal</span>
          <span>Private · Stored on this server</span>
          <Link to="/activity">
            <History />
            Activity
          </Link>
          <Link to="/trash">
            <Trash2 />
            Trash
          </Link>
          <KeyboardHelp {...help} />
          <Link to="/about">About</Link>
        </footer>
        {capture && <Editor close={() => setCapture(false)} />}
      </div>
    </SelectionProvider>
  );
}

function Theme() {
  const [theme, set] = useState(
    document.documentElement.dataset.theme || "system",
  );
  const choices = [
    ["light", Sun],
    ["dark", Moon],
    ["system", Monitor],
  ] as const;
  const [pointer, animate] = useState(false);
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="theme-switch"
      data-motion={pointer}
    >
      <span
        className="theme-indicator"
        style={{
          transform:
            "translateX(" +
            choices.findIndex(([mode]) => mode === theme) * 100 +
            "%)",
        }}
      />
      {choices.map(([mode, Icon]) => {
        const label = mode[0].toUpperCase() + mode.slice(1);
        return (
          <label
            key={mode}
            title={label}
            onPointerDown={() => animate(true)}
            onKeyDown={() => animate(false)}
          >
            <input
              type="radio"
              name="theme"
              aria-label={label}
              checked={mode === theme}
              onChange={() => {
                set(mode);
                const update = () => {
                  document.documentElement.dataset.theme = mode;
                };
                if (
                  pointer &&
                  document.startViewTransition &&
                  !matchMedia("(prefers-reduced-motion: reduce)").matches
                )
                  document.startViewTransition(update);
                else update();
                localStorage.setItem("idea-journal-theme", JSON.stringify(mode));
              }}
            />
            <Icon aria-hidden />
          </label>
        );
      })}
    </div>
  );
}

function SignIn() {
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: () => result(api.GET("/setup")),
  });
  const first = setup.data?.setupRequired;
  const login = useMutation({
    mutationFn: async (body: Model["Credentials"]) => {
      const info = first
        ? await result(api.POST("/setup", { body }))
        : await result(api.POST("/session", { body }));
      queries.setQueryData(["setup"], { setupRequired: false });
      session(info);
      channel.postMessage("login");
    },
    onError: () => {
      void setup.refetch();
    },
  });
  return (
    <main className="signed-out owner">
      <Mark symbol />
      <Mark symbol reverse />
      <h1>Idea Journal</h1>
      {setup.isError ? (
        <button onClick={() => setup.refetch()}>Retry connection</button>
      ) : setup.isPending ? (
        <p>Opening your library…</p>
      ) : (
        <form
          className="owner-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            login.mutate({
              username: String(form.get("username")).trim(),
              password: String(form.get("password")),
            });
          }}
        >
          <h2>
            {first ? "Create your owner account" : "Sign in to your library"}
          </h2>
          {first && (
            <p>
              This account will manage the private library on this installation.
            </p>
          )}
          <label>
            Username
            <input
              name="username"
              required
              maxLength={240}
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              name="password"
              required
              type="password"
              autoComplete={first ? "new-password" : "current-password"}
            />
          </label>
          {login.error && <p role="alert">{login.error.message}</p>}
          <button type="submit" className="primary" disabled={login.isPending}>
            {first ? "Create account" : "Sign in"}
            <ArrowRight />
          </button>
        </form>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queries}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);

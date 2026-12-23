import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { api, ApiError, describe, storedToken, storeToken, type Project, type Summary, type TaskState } from "./api";
import { Shortcuts, useHotkeys, type Bindings } from "./hotkeys";
import { smallScreen, usePanel } from "./panel";
import { arrange, DEFAULT_VIEW, groupTasks, KIND_FILTERS, matchesState, neighbour, ORDERS, parseView, splitAsset, STATE_FILTERS, type QueueView } from "./queue";
import { formatRoute, parseRoute, type Route } from "./route";
import { TaskView } from "./TaskView";

export const STATE_LABEL: Record<TaskState, string> = {
  pending: "Pending",
  in_review: "In review",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  approved: "Approved",
};

/** A development sign-in link carries the token in the fragment (`#token=…`); keep it in this tab only. */
function takeFragmentToken(): string | null {
  const match = location.hash.match(/^#token=([^&]+)$/);
  if (!match) { return null; }
  const token = decodeURIComponent(match[1]);
  history.replaceState(null, "", `${location.pathname}#/`);
  storeToken(token);
  return token;
}

export function App() {
  // A pasted or linked token, else "" (the browser's Moenarch session, if any); null: signed out.
  const [token, setToken] = useState<string | null>(() => takeFragmentToken() ?? storedToken() ?? "");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [principal, setPrincipal] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  // The Moenarch account page, when the studio accepts Moenarch sessions.
  const [accounts, setAccounts] = useState<string | null>(null);
  const [identityOpen, setIdentityOpen] = useState(false);
  // The service said how to sign in; an anonymous request before that would race the local sign-in.
  const [described, setDescribed] = useState(false);

  useEffect(() => {
    let alive = true;
    void describe().then((service) => {
      if (!alive) { return; }
      setAccounts(service.sign_in?.moenarch ?? null);
      setDescribed(true);
      // A local studio (`serve --local`) signs its reviewer in without asking.
      const local = service.sign_in?.local;
      if (local && !takeFragmentToken()) { storeToken(local); setProblem(null); setToken(local); }
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onHash = () => {
      // A sign-in link opened in a tab that already shows the studio.
      const fresh = takeFragmentToken();
      if (fresh) { setProjects(null); setProblem(null); setToken(fresh); }
      setRoute(parseRoute(location.hash));
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const signOut = useCallback((reason: string | null) => {
    storeToken(null);
    setToken(null);
    setProjects(null);
    setProblem(reason);
  }, []);

  useEffect(() => {
    if (token === null || (token === "" && !described)) { return; }
    let alive = true;
    api.projects(token).then(
      (answer) => { if (alive) { setProjects(answer.projects); setPrincipal(answer.principal ?? null); } },
      (error) => {
        if (!alive) { return; }
        if (error instanceof ApiError && error.status === 401) {
          // No session yet is simply the sign-in page; a refused token says why.
          signOut(token ? `Sign-in refused: ${error.message}.` : null);
        } else { setProblem(String(error.message ?? error)); }
      },
    );
    return () => { alive = false; };
  }, [token, described, signOut]);

  // The first project is the default; a link to a project the caller is not a member of says so.
  const project = projects?.find((candidate) => candidate.id === route.project) ?? null;
  useEffect(() => {
    // The address, not only the route read from it: a link opened a moment ago must not be replaced.
    if (projects && projects.length > 0 && !route.project && !parseRoute(location.hash).project) {
      location.replace(formatRoute({ project: projects[0].id }));
    }
  }, [projects, route.project]);

  if (token === null) {
    return (
      <SignIn
        problem={problem}
        accounts={accounts}
        onSession={() => { setProblem(null); setToken(""); }}
        onToken={(value) => { storeToken(value); setProblem(null); setToken(value); }}
      />
    );
  }

  return (
    <div className="studio">
      <header className="bar">
        <h1>Production Studio</h1>
        {projects && projects.length > 0 && (
          <label className="project">
            <span>Project</span>
            <select
              value={project?.id ?? ""}
              onChange={(event) => { location.hash = formatRoute({ project: event.target.value }); }}
            >
              {!project && <option value="">Choose a project</option>}
              {projects.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.title} ({candidate.id})</option>
              ))}
            </select>
          </label>
        )}
        <Shortcuts />
        {/* On a phone the identity is a short label; the full ID and the account link open below it. */}
        <span className={`who${project ? " collapsible" : ""}${identityOpen ? " open" : ""}`}>
          {project && (
            <button type="button" className="who-toggle" aria-expanded={identityOpen} aria-controls="who-details"
              title={project.actor} onClick={() => setIdentityOpen((open) => !open)}>
              {project.role === "reviewer" ? <span className="sr-only">Reviewing as </span> : "Producer "}<code>{actorLabel(project.actor)}</code>
            </button>
          )}
          <span id="who-details" className="who-details">
            {project && <span>{project.role === "reviewer" ? "Reviewing as" : "Producer (read only)"} <code>{project.actor}</code></span>}
            {token
              ? <button className="quiet" onClick={() => signOut(null)}>Sign out</button>
              : accounts && <a href={accounts}>Moenarch account</a>}
          </span>
        </span>
      </header>
      {problem && <p className="problem banner" role="alert">{problem}</p>}
      {projects && projects.length === 0 && (
        <p className="banner">
          {principal
            ? <>Signed in as <code>{principal}</code>, which no project lists as a reviewer yet. The studio's operator adds it to a project's reviewers.</>
            : "This credential is not a member of any project."}
        </p>
      )}
      {projects && route.project && !project && (
        <p className="banner problem" role="alert">No project <code>{route.project}</code> for this credential.</p>
      )}
      {project && <Workspace key={project.id} token={token} project={project} route={route} onUnauthorized={signOut} />}
    </div>
  );
}

function SignIn({ problem, accounts, onSession, onToken }: {
  problem: string | null;
  accounts: string | null;
  onSession: () => void;
  onToken: (token: string) => void;
}) {
  const [value, setValue] = useState("");
  const tokenFields = (
    <>
      <label>
        <span>Token</span>
        <input type="password" autoComplete="off" autoFocus={!accounts} value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <button className={accounts ? undefined : "primary"} type="submit">Sign in with the token</button>
    </>
  );
  return (
    <main className="signin">
      <form onSubmit={(event) => { event.preventDefault(); if (value.trim()) { onToken(value.trim()); } }}>
        <h1>Production Studio</h1>
        {problem && <p className="problem" role="alert">{problem}</p>}
        {accounts
          ? (
            <>
              <p>Review generated content candidates. Sign in with your Moenarch account, then come back to this page.</p>
              <p className="signin-actions">
                <a className="primary" href={accounts}>Sign in with your Moenarch account</a>
                <button type="button" onClick={onSession}>I have signed in</button>
              </p>
              <details>
                <summary>Use a token instead</summary>
                {tokenFields}
              </details>
            </>
          )
          : (
            <>
              <p>Review generated content candidates. Sign in with an ID token from the studio's identity provider, or the development reviewer token that <code>serve --dev</code> prints.</p>
              {tokenFields}
            </>
          )}
      </form>
    </main>
  );
}

function Workspace({ token, project, route, onUnauthorized }: {
  token: string;
  project: Project;
  route: Route;
  onUnauthorized: (reason: string) => void;
}) {
  const [tasks, setTasks] = useState<Summary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The filters and the order are remembered in this browser; a search is not.
  const [view, setView] = useState<QueueView>(rememberedView);
  const [search, setSearch] = useState("");
  const show = (change: Partial<QueueView>) => setView((now) => {
    const next = { ...now, ...change };
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(next)); } catch { /* private mode: not remembered */ }
    return next;
  });
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((value) => value + 1), []);
  // Phone only (studio.css): the queue shows when no task is open; opening a task folds it away.
  const [queueOpen, setQueueOpen] = useState(route.task === null);
  useEffect(() => { setQueueOpen(route.task === null); }, [route.task]);
  const [filtersOpen, toggleFilters] = usePanel("queue.filters", false);
  const [moreOpen, toggleMore] = usePanel("queue.more", false);
  // Wide screen only: the queue as a narrow strip, leaving its room to the task.
  const [sidebarOpen, toggleSidebar] = usePanel("queue.sidebar", true);
  const moreFilters = Number(view.assigned !== "all") + Number(view.kind !== "all") + Number(view.checks !== "all");
  const activeFilters = moreFilters + Number(view.status !== "open") + Number(search.trim() !== "");

  useEffect(() => {
    let alive = true;
    const load = () => api.tasks(token, project.id).then(
      (list) => { if (alive) { setTasks(list); setProblem(null); } },
      (error) => {
        if (!alive) { return; }
        if (error instanceof ApiError && error.status === 401) { onUnauthorized(`Signed out: ${error.message}.`); } else { setProblem(error.message); }
      },
    );
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => { alive = false; clearInterval(timer); };
  }, [token, project.id, generation, onUnauthorized]);

  const shown = useMemo(() => arrange(tasks ?? [], view, search, project.actor), [tasks, view, search, project.actor]);

  // A kit's tasks stand together; "next" and "previous" follow the list as it is seen.
  const groups = useMemo(() => view.grouped ? groupTasks(shown) : shown.map((task) => ({ group: String(task.id), tasks: [task] })), [shown, view.grouped]);
  const listed = useMemo(() => groups.flatMap((each) => each.tasks), [groups]);
  const place = listed.findIndex((task) => task.id === route.task);
  const lastPlace = useRef(0);
  useEffect(() => { if (place >= 0) { lastPlace.current = place; } }, [place]);
  const reviewable = (task: Summary) => task.state === "pending" || (task.state === "in_review" && task.reviewer === project.actor);
  const next = neighbour(listed, route.task, lastPlace.current, 1, reviewable);
  const previous = neighbour(listed, route.task, lastPlace.current, -1, reviewable);
  const open = useCallback((task: Summary | null) => {
    if (task) { location.hash = formatRoute({ project: project.id, task: task.id, revision: task.revision }); }
  }, [project.id]);

  // The open task stays in sight in the queue, however it was opened: a link, "n" or a click.
  const list = useRef<HTMLUListElement>(null);
  const currentListed = shown.some((task) => task.id === route.task);
  useEffect(() => {
    if (!smallScreen()) { list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }
  }, [route.task, currentListed, sidebarOpen, view]);

  const searchBox = useRef<HTMLInputElement>(null);
  const keys = useRef<Bindings>({});
  keys.current = {
    n: () => open(next),
    p: () => open(previous),
    b: toggleSidebar,
    "/": () => {
      if (!sidebarOpen) { toggleSidebar(); }
      if (!filtersOpen && smallScreen()) { toggleFilters(); }
      // Shown again only after this render.
      setTimeout(() => searchBox.current?.select());
    },
  };
  useHotkeys(keys);

  return (
    <main className={`workspace${sidebarOpen ? "" : " slim"}`}>
      <nav className={`queue${queueOpen ? " open" : ""}`} aria-label={`${project.title} review queue`}>
        {/* Phone only: the queue folds away while a task is open, and the filters behind their own toggle. */}
        <div className="queue-head">
          <button type="button" className="queue-toggle" aria-expanded={queueOpen} aria-controls="queue-tasks" onClick={() => setQueueOpen((open) => !open)}>
            Queue <span className="small">{tasks ? `${shown.length} of ${tasks.length}` : "…"}</span>
          </button>
          <button type="button" className="filters-toggle" aria-expanded={filtersOpen} aria-controls="queue-filters" onClick={toggleFilters}>
            Filters{activeFilters > 0 && <span className="small"> · {activeFilters} on</span>}
          </button>
        </div>
        <div className="queue-actions">
          <button type="button" className="sidebar-toggle" aria-expanded={sidebarOpen} onClick={toggleSidebar}
            title={`${sidebarOpen ? "Hide" : "Show"} the queue (b)`} aria-label={`${sidebarOpen ? "Hide" : "Show"} the queue`}>{sidebarOpen ? "«" : "»"}</button>
          <button className="primary next" disabled={!next} onClick={() => open(next)} aria-keyshortcuts="n" title="n opens the next task, p the previous one">
            <span className="next-label">Review next </span><kbd>n</kbd>
          </button>
        </div>
        <div id="queue-filters" className={`filters${filtersOpen ? " open" : ""}`}>
          <label className="wide">
            <span className="sr-only">Search</span>
            <input ref={searchBox} type="search" placeholder="Search: barrel garden, #12" value={search} onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); event.currentTarget.blur(); } }} />
          </label>
          <Choice label="Status" value={view.status} options={STATE_FILTERS.map((each) => ({ ...each, label: `${each.label} (${(tasks ?? []).filter((task) => matchesState(task, each.value)).length})` }))}
            onChoose={(status) => show({ status })} />
          <Choice label="Order" value={view.order} options={ORDERS} onChoose={(order) => show({ order })} />
          <div className="wide filter-row">
            <button type="button" className="quiet more-toggle" aria-expanded={moreOpen} aria-controls="queue-more" onClick={toggleMore}>
              {moreOpen ? "Fewer filters" : "More filters"}{moreFilters > 0 && ` (${moreFilters} on)`}
            </button>
            {activeFilters > 0 && <button type="button" className="quiet" onClick={() => { setSearch(""); show({ ...DEFAULT_VIEW, order: view.order, grouped: view.grouped }); }}>Reset</button>}
          </div>
          <div id="queue-more" className="wide more" hidden={!moreOpen}>
            <Choice label="Checks" value={view.checks} options={[{ value: "all", label: "Passing or failing" }, { value: "passing", label: "All pass" }, { value: "failing", label: "Some fail" }]} onChoose={(checks) => show({ checks })} />
            <Choice label="Assigned" value={view.assigned} options={[{ value: "all", label: "Anyone or nobody" }, { value: "mine", label: "To me" }, { value: "unassigned", label: "Unassigned" }]} onChoose={(assigned) => show({ assigned })} />
            <Choice label="Kind" value={view.kind} options={KIND_FILTERS} onChoose={(kind) => show({ kind })} />
            <label className="inline"><input type="checkbox" checked={view.grouped} onChange={() => show({ grouped: !view.grouped })} /> Group by kit</label>
          </div>
        </div>
        {problem && <p className="problem" role="alert">{problem}</p>}
        {tasks === null && !problem && <p className="small">Loading tasks…</p>}
        <p className="small queue-count" aria-live="polite">{tasks && `${shown.length} of ${tasks.length} tasks`}</p>
        <ul id="queue-tasks" className="tasks" ref={list}>
          {tasks !== null && shown.length === 0 && <li className="small">No task matches{activeFilters > 0 ? " these filters" : ""}.</li>}
          {groups.map(({ group, tasks: members }) => (
            <Fragment key={group}>
              {members.length > 1 && <li className="group">{group} <span className="small">{members.length}</span></li>}
              {members.map((task) => {
                const current = route.task === task.id;
                const { prefix, name } = splitAsset(task.asset);
                return (
                  <li key={task.id}>
                    <a
                      className={current ? "current" : undefined}
                      aria-current={current ? "page" : undefined}
                      title={task.asset}
                      href={formatRoute({ project: project.id, task: task.id, revision: task.revision })}
                    >
                      <span className="asset">{members.length > 1 ? <><span className="sr-only">{prefix}</span>{breakable(name)}</> : breakable(task.asset)}</span>
                      {/* Pending is what the queue is for; only another state needs saying. */}
                      <span className={`state ${task.state}${task.state === "pending" ? " sr-only" : ""}`}>{STATE_LABEL[task.state]}</span>
                      <span className="meta">
                        #{task.id} · r{task.revision}{task.established ? " · established" : ""}{task.reviewer ? ` · ${task.reviewer === project.actor ? "assigned to me" : shortActor(task.reviewer)}` : ""}
                      </span>
                      {task.failed_checks > 0 && <span className="checks failing">{task.failed_checks} of {task.checks} checks failing</span>}
                    </a>
                  </li>
                );
              })}
            </Fragment>
          ))}
        </ul>
      </nav>
      {route.task !== null
        ? <TaskView key={route.task} token={token} project={project} route={route} onChanged={refresh} onUnauthorized={onUnauthorized} next={next} onNext={() => open(next)} />
        : (
          <section className="empty">
            <h2>{next ? "Ready when you are" : "Nothing waits for review"}</h2>
            <p>{next ? <>Press <kbd>n</kbd> or choose a task from the queue.</> : "New candidates appear in the queue when a producer submits them."}</p>
          </section>
        )}
    </main>
  );
}

const VIEW_KEY = "production-studio.queue";

function rememberedView(): QueueView {
  try { return parseView(localStorage.getItem(VIEW_KEY)); } catch { return DEFAULT_VIEW; }
}

function Choice<T extends string>({ label, value, options, onChoose }: { label: string; value: T; options: { value: T; label: string }[]; onChoose: (value: T) => void }) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChoose(event.target.value as T)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

/** An asset ID that wraps after its separators rather than inside a word. */
function breakable(asset: string): ReactNode {
  return asset.split(/(?<=[./_-])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);
}

/** `reviewer:https://id.example#alice` → `alice`; the full ID stays in the tooltip of history rows. */
export function shortActor(actor: string): string {
  const hash = actor.lastIndexOf("#");
  return hash >= 0 ? actor.slice(hash + 1) : actor;
}

/** The header's short label: `shortActor`, an opaque ID such as a UUID cut to its first 8 characters. */
export function actorLabel(actor: string): string {
  const short = shortActor(actor);
  return short.length > 12 ? `${short.slice(0, 8)}…` : short;
}

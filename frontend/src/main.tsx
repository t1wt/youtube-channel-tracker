import * as Dropdown from "@radix-ui/react-dropdown-menu";
import c from "./controls.module.css";
import { Feedback, Skeleton, useNotice } from "./Feedback";
import {
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
  lazy,
  Suspense,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Routes,
  Route,
  useLocation,
  useMatch,
  useNavigate,
} from "react-router-dom";
import {
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Menu,
  Settings,
  ArrowLeft,
  LayoutDashboard,
  Clapperboard,
  PanelsTopLeft,
  AudioLines,
  ChartNoAxesCombined,
  History,
  ListVideo,
  House,
  Columns2,
} from "lucide-react";
import "@fontsource-variable/inter";
import {
  api,
  cache,
  useData,
  type User,
  type Dashboard,
  type Channel,
} from "./api";
import { Channels, Content, Avatar, Lists } from "./pages";
import Artwork from "./Artwork";
import s from "./style.module.css";

import { HistoryPage, Metadata, VideoIdentity } from "./Details";
import Home, { Overview } from "./Home";
import { Profile, Account, preferences, SettingsPage } from "./Profile";
const Compare = lazy(() => import("./Compare"));
const Analytics = lazy(() => import("./Analytics"));

function Brand() {
  return (
    <div className={s.brand}>
      <span>
        <AudioLines size={22} strokeWidth={2.8} />
      </span>
      YouTube <b>Channel Tracker</b>
    </div>
  );
}
function Theme() {
  const [light, set] = useState(
    document.documentElement.dataset.theme === "light",
  );
  return (
    <button
      className={s.icon}
      aria-label={light ? "Тёмная тема" : "Светлая тема"}
      onClick={() => {
        const theme = light ? "dark" : "light";
        document.documentElement.dataset.theme = theme;
        localStorage.setItem("theme", theme);
        set(!light);
      }}
    >
      {light ? <Moon /> : <Sun />}
    </button>
  );
}
function Auth({ register }: { register: boolean }) {
  useEffect(() => {
    document.title =
      (register ? "Регистрация" : "Вход") + " — YouTube Channel Tracker";
  }, [register]);
  const [visible, set] = useState(false);
  const navigate = useNavigate();
  const login = useMutation({
    mutationFn: async (data: FormData) => {
      const credentials = Object.fromEntries(data);
      if (register) await api("/auth/register", "POST", credentials);
      return api<User>("/auth/login", "POST", credentials);
    },
    onSuccess: (user) => {
      cache.removeQueries({ queryKey: ["data"] });
      cache.setQueryData(["session"], user);
      navigate(preferences(user.id).landing, { replace: true });
    },
  });
  return (
    <div className={s.auth}>
      <div className={s.authLeft}>
        <header>
          <Brand />
          <Theme />
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate(new FormData(e.currentTarget));
          }}
        >
          <h1>{register ? "Регистрация" : "Вход"}</h1>
          <p>
            {register
              ? "Создайте аккаунт для отслеживания каналов"
              : "Войдите, чтобы следить за своими каналами"}
          </p>
          <label>
            Логин
            <input
              name="login"
              autoComplete="username"
              placeholder="Введите логин"
              minLength={3}
              maxLength={64}
              required
              pattern="[\p{L}\p{N}_.\-]{3,64}"
              title="От 3 символов. Буквы, цифры, точка, дефис или подчёркивание"
            />
          </label>
          <label>
            Пароль
            <div className={s.password}>
              <input
                name="password"
                autoComplete={register ? "new-password" : "current-password"}
                type={visible ? "text" : "password"}
                placeholder={register ? "Минимум 8 символов" : "Введите пароль"}
                minLength={8}
                maxLength={128}
                required
              />
              <button
                type="button"
                className={s.icon}
                aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
                onClick={() => set(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {login.error && <p role="alert">{login.error.message}</p>}
          <button className={s.primary} disabled={login.isPending}>
            {login.isPending
              ? "Подождите…"
              : register
                ? "Создать аккаунт"
                : "Войти"}
          </button>
          <footer>
            {register ? "Уже есть аккаунт?" : "Нет аккаунта?"}{" "}
            <Link to={register ? "/login" : "/register"}>
              {register ? "Войти" : "Зарегистрироваться"}
            </Link>
          </footer>
        </form>
      </div>
      <Artwork />
    </div>
  );
}
function ChannelMenu({
  current,
  channels,
}: {
  current: Channel;
  channels: Channel[];
}) {
  const section = useLocation().pathname.split("/")[3];
  const suffix = section ? "/" + section : "";
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        className={s.identity}
        title={current.title}
        aria-label={"Сменить канал · " + current.title}
      >
        <Avatar channel={current} />
        <span className={s.channelName}>
          {current.title} <ChevronDown />
        </span>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className={c.popup}
          sideOffset={4}
          collisionPadding={10}
          align="start"
        >
          {channels.map((channel) => (
            <Dropdown.Item asChild key={channel.id}>
              <Link
                className={c.option + " " + s.channelOption}
                to={"/channels/" + channel.id + suffix}
                title={channel.title}
              >
                <Avatar channel={channel} />
                <b>{channel.title}</b>
                {channel.id === current.id && <Check />}
              </Link>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

const titles: Record<string, string> = {
  "/": "Главная",
  "/channels": "Каналы",
  "/compare": "Сравнение",
  "/settings": "Настройки",
  "/analytics": "Аналитика",
  "/content": "Контент",
  "/history": "История изменений",
  "/metadata": "Метаданные",
};

function Workspace({ user }: { user: User }) {
  const lists = useRef(new Map<string, unknown>());
  const notify = useNotice();
  const [small, collapse] = useState(false);
  const [theme, changeTheme] = useState(
    document.documentElement.dataset.theme || "dark",
  );
  function setTheme(v: string) {
    document.documentElement.dataset.theme = v;
    changeTheme(v);
    try {
      localStorage.setItem("theme", v);
      if (pathname === "/settings") notify("Настройки сохранены");
    } catch {
      notify("Не удалось сохранить тему", true);
    }
  }
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    if (pathname !== "/channels" && !pathname.endsWith("/content"))
      window.scrollTo(0, 0);
    if (matchMedia("(max-width: 700px)").matches) collapse(false);
  }, [pathname]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && matchMedia("(max-width: 700px)").matches)
        collapse(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const navigate = useNavigate();
  const id = useMatch("/channels/:id/*")?.params.id;
  const { data, error } = useData<Dashboard>("/dashboard");
  const videoId = useMatch("/channels/:id/videos/:videoId/*")?.params.videoId;
  const channelPath = "/channels/" + id;
  const base = videoId ? channelPath + "/videos/" + videoId : channelPath;
  const current = data?.channels.find((c) => c.id === id);
  useEffect(() => {
    const section = id ? pathname.slice(base.length) : pathname;
    document.title =
      (titles[section] || "Обзор") +
      " — " +
      (current?.title || "YouTube Channel Tracker");
  }, [id, pathname, base, current?.title]);
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", "POST"),
    onSuccess: () => {
      cache.clear();
      cache.setQueryData(["session"], null);
      navigate("/login");
    },
  });
  return (
    <div className={s.shell} data-small={small}>
      <header>
        <button
          className={s.icon}
          title="Меню"
          aria-label="Меню"
          onClick={() => collapse(!small)}
        >
          <Menu />
        </button>
        <Link to="/">
          <Brand />
        </Link>
        <div className={s.spacer} />
        <button
          className={s.icon}
          title={theme === "light" ? "Тёмная тема" : "Светлая тема"}
          aria-label={theme === "light" ? "Тёмная тема" : "Светлая тема"}
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
        >
          {theme === "light" ? <Moon /> : <Sun />}
        </button>
        <Account user={user} logout={() => logout.mutate()} />
      </header>
      {small && (
        <button
          className={s.scrim}
          aria-label="Закрыть меню"
          onClick={() => collapse(false)}
        />
      )}
      <aside
        onClick={(e) => {
          if (
            (e.target as Element).closest("a") &&
            matchMedia("(max-width: 700px)").matches
          )
            collapse(false);
        }}
      >
        {id && (
          <Link
            to={videoId ? channelPath + "/content" : "/channels"}
            title={videoId ? "Контент" : "Все каналы"}
          >
            <ArrowLeft />
            <span>{videoId ? "Контент" : "Все каналы"}</span>
          </Link>
        )}
        {current ? (
          <>
            {videoId ? (
              <VideoIdentity id={videoId} />
            ) : (
              <>
                <ChannelMenu current={current} channels={data!.channels} />
                <NavLink end to={"/channels/" + id} title="Обзор">
                  <LayoutDashboard />
                  <span>Обзор</span>
                </NavLink>
                <NavLink to={"/channels/" + id + "/content"} title="Контент">
                  <Clapperboard />
                  <span>Контент</span>
                </NavLink>
              </>
            )}
            <NavLink to={base + "/analytics"} title="Аналитика">
              <ChartNoAxesCombined />
              <span>Аналитика</span>
            </NavLink>
            {videoId && (
              <NavLink to={base + "/metadata"} title="Метаданные">
                <ListVideo />
                <span>Метаданные</span>
              </NavLink>
            )}
            <NavLink to={base + "/history"} title="История изменений">
              <History />
              <span>История изменений</span>
            </NavLink>
          </>
        ) : (
          !id && (
            <>
              <NavLink end to="/" title="Главная">
                <House />
                <span>Главная</span>
              </NavLink>
              <NavLink to="/channels" title="Каналы">
                <PanelsTopLeft />
                <span>Каналы</span>
              </NavLink>
              <NavLink to="/compare" title="Сравнение">
                <Columns2 />
                <span>Сравнение</span>
              </NavLink>
            </>
          )
        )}
        {!id && (
          <NavLink to="/settings" title="Настройки" className={s.settingsLink}>
            <Settings />
            <span>Настройки</span>
          </NavLink>
        )}
        {data && current && (
          <div className={s.limit}>
            <span>Подробное отслеживание</span>
            <strong>
              {current.tracked_videos}
              {data.tracking_limit > 0 && " из " + data.tracking_limit}
            </strong>
            {data.tracking_limit > 0 && (
              <progress
                value={current.tracked_videos}
                max={data.tracking_limit}
              />
            )}
          </div>
        )}
      </aside>
      <main>
        {(error || logout.error) && (
          <p role="alert">{(error || logout.error)?.message}</p>
        )}
        {data ? (
          <Lists.Provider value={lists.current}>
            <Suspense fallback={<Skeleton />}>
              <Routes>
                <Route
                  path="/settings"
                  element={
                    <SettingsPage
                      user={user}
                      theme={theme}
                      setTheme={setTheme}
                    />
                  }
                />
                <Route path="/" element={<Home dashboard={data} />} />
                <Route
                  path="/compare"
                  element={<Compare channels={data.channels} />}
                />
                <Route
                  path="/channels"
                  element={<Channels channels={data.channels} />}
                />
                {current && (
                  <>
                    <Route
                      path={base + "/analytics"}
                      element={
                        <Analytics
                          key={base}
                          channel={current}
                          videoId={videoId}
                        />
                      }
                    />
                    <Route
                      path={base + "/history"}
                      element={
                        <HistoryPage
                          key={base}
                          channel={current}
                          videoId={videoId}
                        />
                      }
                    />
                    {videoId && (
                      <Route
                        path={base + "/metadata"}
                        element={
                          <Metadata key={base} channel={current} id={videoId} />
                        }
                      />
                    )}
                    <Route
                      path="/channels/:id"
                      element={<Overview key={id} channel={current} />}
                    />
                    <Route
                      path="/channels/:id/content"
                      element={<Content key={id} channel={current} />}
                    />
                  </>
                )}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Lists.Provider>
        ) : (
          !error && <Skeleton />
        )}
      </main>
    </div>
  );
}
function App() {
  const { data, error, isPending } = useQuery({
    queryKey: ["session"],
    queryFn: () => api<User | null>("/auth/me"),
  });
  const { pathname } = useLocation();
  if (isPending)
    return (
      <main>
        <Skeleton />
      </main>
    );
  if (error)
    return (
      <p role="alert">
        Сервер недоступен.{" "}
        <button onClick={() => location.reload()}>Повторить</button>
      </p>
    );
  if (data)
    return (
      <Feedback key={data.id}>
        <Profile user={data}>
          <Workspace user={data} />
        </Profile>
      </Feedback>
    );
  return <Auth key={pathname} register={pathname === "/register"} />;
}
document.documentElement.dataset.theme =
  localStorage.getItem("theme") || "dark";
window.history.scrollRestoration = "manual";
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);

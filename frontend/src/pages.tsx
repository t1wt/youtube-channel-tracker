import { Skeleton, useNotice } from "./Feedback";
import { Choice } from "./Controls";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  X,
  Search,
  ArrowDown,
  ArrowUp,
  MonitorPlay,
} from "lucide-react";
import {
  api,
  refresh,
  useData,
  date,
  number,
  type Channel,
  type Video,
} from "./api";
import s from "./style.module.css";

export function Avatar({ channel }: { channel: Channel }) {
  return channel.avatar_url ? (
    <img className={s.avatar} src={channel.avatar_url} alt="" />
  ) : (
    <span className={s.avatar}>{channel.title[0]}</span>
  );
}
function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className={s.search}>
      <Search />
      <input
        type="search"
        aria-label="Поиск"
        placeholder="Поиск"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className={s.row}>
        <h2>{title}</h2>
        <button className={s.icon} onClick={close} aria-label="Закрыть">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export const Lists = createContext<Map<string, unknown>>(new Map());
function useListState<T>(field: string, initial: T) {
  const lists = useContext(Lists);
  const key = useLocation().pathname + "#" + field;
  const [value, set] = useState<T>(() =>
    lists.has(key) ? (lists.get(key) as T) : initial,
  );
  useLayoutEffect(() => {
    lists.set(key, value);
  }, [lists, key, value]);
  return [value, set] as const;
}

function useListScroll(ready: boolean) {
  const lists = useContext(Lists);
  const key = useLocation().pathname + "#scroll";
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!ready) return;
    if (!restored.current) {
      restored.current = true;
      window.scrollTo(0, Number(lists.get(key) ?? 0));
    }
    const save = () => lists.set(key, window.scrollY);
    window.addEventListener("scroll", save);
    return () => window.removeEventListener("scroll", save);
  }, [lists, key, ready]);
}
function useSort(initial: string) {
  const [sort, set] = useListState("sort", initial);
  const [asc, direction] = useListState("asc", initial === "title");
  function heading(key: string, title: string) {
    return (
      <th
        aria-sort={sort === key ? (asc ? "ascending" : "descending") : "none"}
      >
        <button
          onClick={() => {
            direction(key === sort ? !asc : key === "title");
            set(key);
          }}
        >
          {title}
          {sort === key && (asc ? <ArrowUp /> : <ArrowDown />)}
        </button>
      </th>
    );
  }
  return { sort, asc, heading };
}
export function Channels({ channels }: { channels: Channel[] }) {
  const notify = useNotice();
  const [search, setSearch] = useListState("search", "");
  useListScroll(true);
  const [modal, setModal] = useState<Channel | "add" | null>(null);
  const { sort, asc, heading } = useSort("title");
  const edit = useMutation({
    mutationFn: (value: string) =>
      modal === "add"
        ? api("/channels", "POST", { channel: value })
        : api("/channels/" + (modal as Channel).id, "DELETE"),
    onSuccess: async () => {
      await refresh();
      setModal(null);
      notify(modal === "add" ? "Канал добавлен" : "Канал удалён");
    },
  });
  function open(value: typeof modal) {
    edit.reset();
    setModal(value);
  }
  const rows = channels
    .filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      const key = sort as keyof Channel;
      return (
        (asc ? 1 : -1) *
        (key === "title"
          ? a.title.localeCompare(b.title)
          : Number(a[key]) - Number(b[key]))
      );
    });
  return (
    <>
      <div className={s.row}>
        <h1>Каналы</h1>
        <button className={s.primary} onClick={() => open("add")}>
          <Plus />
          Добавить канал
        </button>
      </div>
      {channels.length ? (
        <>
          <div className={s.tools}>
            <SearchBox value={search} onChange={setSearch} />
          </div>
          <div className={s.table}>
            <table>
              <thead>
                <tr>
                  {heading("title", "Канал")}
                  {heading("subscribers", "Подписчики")}
                  {heading("views", "Просмотры")}
                  {heading("video_count", "Публикации")}
                  <th>Отслеживается</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link
                        className={s.item}
                        title={c.title}
                        to={"/channels/" + c.id}
                      >
                        <Avatar channel={c} />
                        {c.title}
                      </Link>
                    </td>
                    <td data-label="Подписчики">{number(c.subscribers)}</td>
                    <td data-label="Просмотры">{number(c.views)}</td>
                    <td data-label="Публикации">{number(c.video_count)}</td>
                    <td data-label="Отслеживается">{c.tracked_videos}</td>
                    <td>
                      <button
                        className={s.icon}
                        onClick={() => open(c)}
                        title="Удалить канал"
                        aria-label={"Удалить " + c.title}
                      >
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className={s.noResults}>
                <p>Каналы не найдены</p>
                <button onClick={() => setSearch("")}>Очистить поиск</button>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className={s.empty}>
          <MonitorPlay />
          <h2>Добавьте первый канал</h2>
          <p>Для начала нужен @псевдоним или ссылка на YouTube.</p>
        </div>
      )}
      {modal && (
        <Modal
          title={modal === "add" ? "Добавить канал" : "Удалить канал?"}
          close={() => open(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              edit.mutate(
                String(
                  new FormData(e.currentTarget).get("channel") || "",
                ).trim(),
              );
            }}
          >
            {modal === "add" ? (
              <label>
                Ссылка, @псевдоним или ID канала
                <input
                  autoFocus
                  name="channel"
                  placeholder="youtube.com/@channel"
                  required
                />
              </label>
            ) : (
              <p>
                Отслеживание канала «{modal.title}» и его публикаций
                прекратится.
              </p>
            )}
            {edit.error && <p role="alert">{edit.error.message}</p>}
            <button className={s.primary} disabled={edit.isPending}>
              {edit.isPending
                ? "Подождите…"
                : modal === "add"
                  ? "Добавить"
                  : "Удалить"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Thumbnail({
  video: v,
}: {
  video: Pick<
    Video,
    "id" | "channel_id" | "thumbnail_url" | "title" | "duration_seconds"
  >;
}) {
  const seconds = v.duration_seconds;
  const time = seconds
    ? new Date(seconds * 1000)
        .toISOString()
        .slice(seconds >= 3600 ? 11 : 14, 19)
    : "";
  return (
    <Link
      className={s.item}
      title={v.title}
      to={"/channels/" + v.channel_id + "/videos/" + v.id + "/analytics"}
    >
      <div className={s.thumb}>
        {v.thumbnail_url && <img src={v.thumbnail_url} alt="" />}
        {time && <small>{time}</small>}
      </div>
      <span>{v.title}</span>
    </Link>
  );
}
const kinds = { video: "Видео", short: "Shorts", live: "Трансляции" };
export function Content({ channel }: { channel: Channel }) {
  const [kind, select] = useListState("kind", "video");
  const notify = useNotice();
  const [search, setSearch] = useListState("search", "");
  const [filter, setFilter] = useListState("filter", "");
  const [page, setPage] = useListState("page", 0);
  const { sort, asc, heading } = useSort("published_at");
  const [adding, show] = useState(false);
  const params = new URLSearchParams({
    kind,
    search,
    sort,
    order: asc ? "asc" : "desc",
    offset: String(page * 20),
    limit: "21",
  });
  if (filter) params.set("tracked", filter);
  const { data, error, isPending } = useData<Video[]>(
    "/channels/" + channel.id + "/videos?" + params,
  );
  useListScroll(!isPending);
  const tabs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = tabs.current!;
    const tab = row.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!;
    const align = () => {
      row.style.setProperty("--left", tab.offsetLeft + "px");
      row.style.setProperty("--width", tab.offsetWidth + "px");
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(row);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [kind]);
  const toggle = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      await api(
        "/videos/" +
          encodeURIComponent(id) +
          "/tracking?channel_id=" +
          channel.id,
        enabled ? "PUT" : "DELETE",
      );
    },
    onError: (error) => {
      if (!adding) notify(error.message, true);
    },
    onSuccess: async (_, { enabled }) => {
      await refresh();
      show(false);
      notify(
        enabled
          ? "Подробное отслеживание включено"
          : "Подробное отслеживание выключено",
      );
    },
  });
  function add(value: string) {
    const id = value
      .trim()
      .match(
        /(?:^|youtu\.be\/|[?&]v=|\/(?:shorts|live)\/)([\w-]{11})(?:$|[?&#/])/,
      );
    if (!id) throw new Error("Проверьте ссылку или ID видео");
    return id[1];
  }
  const [invalid, warn] = useState("");
  return (
    <>
      <div className={s.row}>
        <h1>Контент на канале</h1>
        <button
          className={s.primary}
          onClick={() => {
            toggle.reset();
            warn("");
            show(true);
          }}
        >
          <Plus />
          Добавить видео
        </button>
      </div>
      <div ref={tabs} className={s.tabs}>
        {Object.entries(kinds).map(([key, title]) => (
          <button
            key={key}
            aria-pressed={kind === key}
            onClick={() => {
              select(key);
              setPage(0);
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <div className={s.tools}>
        <SearchBox
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(0);
          }}
        />
        <Choice
          label="Отслеживание"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setPage(0);
          }}
          options={{
            "": "Все публикации",
            true: "Подробное отслеживание",
            false: "Обычное отслеживание",
          }}
        />

        <span className={s.spacer} />
        <span>Отслеживается на канале: {channel.tracked_videos}</span>
      </div>

      <div className={s.table}>
        <table className={s.contentTable}>
          <thead onClick={() => setPage(0)}>
            <tr>
              {heading("title", "Публикация")}
              <th>Доступ</th>
              {heading("published_at", "Дата")}
              {heading("views", "Просмотры")}
              {heading("likes", "Лайки")}
              {heading("comments", "Комментарии")}
              <th>
                Подробное
                <br />
                отслеживание
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.slice(0, 20).map((v) => (
              <tr key={v.id}>
                <td>
                  <Thumbnail video={v} />
                </td>
                <td data-label="Доступ">
                  {!v.available
                    ? "Недоступно"
                    : v.privacy_status === "public"
                      ? "Открытый"
                      : v.privacy_status === "unlisted"
                        ? "По ссылке"
                        : "Закрытый"}
                </td>
                <td data-label="Дата">{date(v.published_at)}</td>
                <td data-label="Просмотры">{number(v.views)}</td>
                <td data-label="Лайки">{number(v.likes)}</td>
                <td data-label="Комментарии">{number(v.comments)}</td>
                <td data-label="Подробное отслеживание">
                  <input
                    aria-label={"Подробное отслеживание " + v.title}
                    type="checkbox"
                    role="switch"
                    checked={v.tracked}
                    disabled={toggle.isPending}
                    onChange={() =>
                      toggle.mutate({ id: v.id, enabled: !v.tracked })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data?.length &&
          (error ? (
            <p role="alert">{error.message}</p>
          ) : isPending ? (
            <Skeleton />
          ) : (
            <div className={s.noResults}>
              {search || filter ? (
                <>
                  <p>По этим условиям ничего не найдено</p>
                  <button
                    onClick={() => {
                      setSearch("");
                      setFilter("");
                      setPage(0);
                    }}
                  >
                    Сбросить фильтры
                  </button>
                </>
              ) : (
                <p>
                  {page
                    ? "На этой странице больше нет публикаций"
                    : "В этом разделе пока нет публикаций"}
                </p>
              )}
            </div>
          ))}
      </div>
      {(page > 0 || Number(data?.length) > 20) && (
        <div className={s.pager}>
          <button
            disabled={isPending || !page}
            onClick={() => {
              setPage(page - 1);
              window.scrollTo(0, 0);
            }}
          >
            Назад
          </button>
          {page + 1}
          <button
            disabled={!data || data.length <= 20}
            onClick={() => {
              setPage(page + 1);
              window.scrollTo(0, 0);
            }}
          >
            Далее
          </button>
        </div>
      )}
      {adding && (
        <Modal
          title="Добавить видео"
          close={() => {
            toggle.reset();
            show(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              warn("");
              try {
                toggle.mutate({
                  id: add(String(new FormData(e.currentTarget).get("video"))),
                  enabled: true,
                });
              } catch {
                warn("Проверьте ссылку или ID видео");
              }
            }}
          >
            <label>
              Ссылка или ID видео этого канала
              <input
                name="video"
                required
                placeholder="youtube.com/watch?v=…"
              />
            </label>
            <p>Видео займёт одно место в подробном отслеживании.</p>
            {(invalid || toggle.error) && (
              <p role="alert">{invalid || toggle.error?.message}</p>
            )}
            <button disabled={toggle.isPending} className={s.primary}>
              Добавить
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

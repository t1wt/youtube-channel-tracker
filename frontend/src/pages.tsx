import { useState, useRef, useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  X,
  Search,
  ArrowDown,
  ArrowUp,
  ArrowRight,
  MonitorPlay,
  ExternalLink,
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
function useSort(initial: string) {
  const [sort, set] = useState(initial);
  const [asc, direction] = useState(initial === "title");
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
  const [search, setSearch] = useState("");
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
                      <Link className={s.item} to={"/channels/" + c.id}>
                        <Avatar channel={c} />
                        {c.title}
                      </Link>
                    </td>
                    <td>{number(c.subscribers)}</td>
                    <td>{number(c.views)}</td>
                    <td>{number(c.video_count)}</td>
                    <td>{c.tracked_videos}</td>
                    <td>
                      <button
                        className={s.icon}
                        onClick={() => open(c)}
                        aria-label={"Удалить " + c.title}
                      >
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p>Каналы не найдены</p>}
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
function Thumbnail({ video: v }: { video: Video }) {
  const seconds = v.duration_seconds;
  const time = seconds
    ? new Date(seconds * 1000)
        .toISOString()
        .slice(seconds >= 3600 ? 11 : 14, 19)
    : "";
  return (
    <a
      className={s.item}
      href={"https://www.youtube.com/watch?v=" + v.id}
      target="_blank"
      rel="noreferrer"
    >
      <div className={s.thumb}>
        {v.thumbnail_url && <img src={v.thumbnail_url} alt="" />}
        {time && <small>{time}</small>}
      </div>
      <span>{v.title}</span>
    </a>
  );
}
export function Overview({ channel: c }: { channel: Channel }) {
  const { data, error } = useData<Video[]>(
    "/channels/" + c.id + "/videos?limit=5",
  );
  return (
    <>
      <div className={s.row}>
        <h1>Обзор канала</h1>
        <a
          className={s.external}
          href={"https://youtube.com/channel/" + c.id}
          target="_blank"
          rel="noreferrer"
        >
          На YouTube <ExternalLink />
        </a>
      </div>
      <div className={s.stats}>
        {[
          ["Подписчики", c.subscribers],
          ["Просмотры", c.views],
          ["Публикации", c.video_count],
        ].map(([label, n]) => (
          <div key={label}>
            {label}
            <strong>{number(n as number)}</strong>
          </div>
        ))}
      </div>
      <div className={s.row}>
        <h2>Последние публикации</h2>
        <Link className={s.external} to="content">
          Контент <ArrowRight />
        </Link>
      </div>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : data?.length === 0 ? (
        <p>Публикаций пока нет</p>
      ) : (
        data?.map((v) => (
          <div className={s.recent} key={v.id}>
            <Thumbnail video={v} />
            <span>{date(v.published_at)}</span>
            <span>{number(v.views)} просм.</span>
          </div>
        ))
      )}
    </>
  );
}
const kinds = { video: "Видео", short: "Shorts", live: "Трансляции" };
export function Content({
  channel,
  count,
}: {
  channel: Channel;
  count: number;
}) {
  const [kind, select] = useState("video");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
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
    onSuccess: async () => {
      await refresh();
      show(false);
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
      <div className={s.tabs}>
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
        <select
          aria-label="Отслеживание"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Все публикации</option>
          <option value="true">Подробное отслеживание</option>
          <option value="false">Обычное отслеживание</option>
        </select>
        <span className={s.spacer} />
        <span>{count} из 50</span>
      </div>
      {!adding && toggle.error && <p role="alert">{toggle.error.message}</p>}
      <div className={s.table}>
        <table>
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
                <td>
                  {!v.available
                    ? "Недоступно"
                    : v.privacy_status === "public"
                      ? "Открытый"
                      : v.privacy_status === "unlisted"
                        ? "По ссылке"
                        : "Закрытый"}
                </td>
                <td>{date(v.published_at)}</td>
                <td>{number(v.views)}</td>
                <td>{number(v.likes)}</td>
                <td>{number(v.comments)}</td>
                <td>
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
        {!data?.length && (
          <p>
            {error?.message ||
              (isPending
                ? "Загрузка…"
                : "Нет публикаций по выбранным условиям")}
          </p>
        )}
      </div>
      {(page > 0 || Number(data?.length) > 20) && (
        <div className={s.pager}>
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Назад
          </button>
          {page + 1}
          <button
            disabled={Number(data?.length) <= 20}
            onClick={() => setPage(page + 1)}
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

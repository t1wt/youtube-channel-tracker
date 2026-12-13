import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { type Channel, type Video, useData } from "./api";
import s from "./style.module.css";
import a from "./analytics.module.css";

const fields: Record<string, string> = {
  title: "Название",
  description: "Описание",
  thumbnail_url: "Превью",
  avatar_url: "Аватар",
  tags: "Теги",
  privacy_status: "Доступ",
  available: "Доступность",
  handle: "Псевдоним",
  country: "Страна",
  category_id: "ID категории",
  duration_seconds: "Длительность, с",
  kind: "Тип публикации",
  published_at: "Дата публикации",
};
const names: Record<string, string> = {
  public: "Открытый",
  unlisted: "По ссылке",
  private: "Закрытый",
  short: "Shorts",
  video: "Видео",
  live: "Трансляция",
};
function value(field: string, v: unknown) {
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? "Доступно" : "Недоступно";
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (field === "published_at")
    return new Date(String(v)).toLocaleString("ru-RU");
  if (["kind", "privacy_status"].includes(field))
    return names[String(v)] || String(v);
  if (
    ["thumbnail_url", "avatar_url"].includes(field) &&
    String(v).startsWith("https://")
  )
    return (
      <a href={String(v)} target="_blank" rel="noreferrer">
        {String(v)}
      </a>
    );
  return String(v);
}
export function VideoIdentity({ id }: { id: string }) {
  const { data: v } = useData<Video>("/videos/" + id);
  return (
    <div className={s.identity}>
      {v?.thumbnail_url && (
        <img className={a.preview} src={v.thumbnail_url} alt="" />
      )}
      <span className={a.title}>{v?.title}</span>
    </div>
  );
}
export function Metadata({ id, channel }: { id: string; channel: Channel }) {
  const { data: v, error } = useData<Video>("/videos/" + id);
  if (!v) return <p>{error?.message || "Загрузка…"}</p>;
  if (v.channel_id !== channel.id) return <p>Публикация не найдена</p>;
  return (
    <>
      <div className={s.row}>
        <h1>Метаданные</h1>
        <a
          className={s.external}
          href={"https://www.youtube.com/watch?v=" + v.id}
          target="_blank"
          rel="noreferrer"
        >
          На YouTube <ExternalLink />
        </a>
      </div>
      <section className={a.details}>
        <div>
          {v.thumbnail_url && (
            <a href={v.thumbnail_url} target="_blank" rel="noreferrer">
              <img src={v.thumbnail_url} alt="Превью" />
            </a>
          )}
          <p>Обновлено {new Date(v.updated_at).toLocaleString("ru-RU")}</p>
        </div>
        <dl>
          <dt>Канал</dt>
          <dd>{channel.title}</dd>
          <dt>ID видео</dt>
          <dd>{id}</dd>
          {Object.entries(fields)
            .filter(([k]) => k in v && k !== "thumbnail_url")
            .map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{value(key, v[key as keyof Video])}</dd>
              </div>
            ))}
        </dl>
      </section>
    </>
  );
}
export function boundary(day: string, next = false) {
  const d = new Date(day + "T00:00:00");
  if (next) d.setDate(d.getDate() + 1);
  return d.toISOString();
}
type EventRow = {
  id: number;
  entity_id: string;
  entity: string;
  video_title: string | null;
  changed_at: string;
  changes: Record<string, { old: unknown; new: unknown }>;
};
export function HistoryPage({
  channel,
  videoId,
}: {
  channel: Channel;
  videoId?: string;
}) {
  const [field, setField] = useState("");
  const [start, from] = useState("");
  const [end, to] = useState("");
  const [pages, setPages] = useState<number[]>([]);
  const params = new URLSearchParams({ limit: "21" });
  if (!videoId) params.set("include_videos", "true");
  if (field) params.set("field", field);
  if (start) params.set("start", boundary(start));
  if (end) params.set("end", boundary(end, true));
  if (pages.length) params.set("before", String(pages.at(-1)));
  const path = videoId ? "/videos/" + videoId : "/channels/" + channel.id;
  const { data, error } = useData<EventRow[]>(path + "/history?" + params);
  return (
    <>
      <h1>История изменений</h1>
      <div className={s.tools} onChange={() => setPages([])}>
        <select
          aria-label="Тип изменения"
          value={field}
          onChange={(e) => setField(e.target.value)}
        >
          <option value="">Все изменения</option>
          {Object.entries(fields)
            .filter(
              ([k]) =>
                !videoId || !["avatar_url", "handle", "country"].includes(k),
            )
            .map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
        </select>
        <label>
          С{" "}
          <input
            type="date"
            value={start}
            max={end || undefined}
            onChange={(e) => from(e.target.value)}
          />
        </label>
        <label>
          По{" "}
          <input
            type="date"
            value={end}
            min={start || undefined}
            onChange={(e) => to(e.target.value)}
          />
        </label>
        {(field || start || end) && (
          <button
            onClick={() => {
              from("");
              to("");
              setField("");
              setPages([]);
            }}
          >
            Сбросить
          </button>
        )}
      </div>
      {!data?.length && (
        <p className={a.blank}>
          {error?.message ||
            (!data
              ? "Загрузка…"
              : field || start || end
                ? "Нет изменений за выбранный период с этим фильтром"
                : "Изменений пока нет")}
        </p>
      )}
      {data?.slice(0, 20).map((row) => (
        <article className={a.event} key={row.id}>
          <div>
            <time>{new Date(row.changed_at).toLocaleString("ru-RU")}</time>
            {!videoId &&
              (row.video_title ? (
                <Link
                  to={
                    "/channels/" +
                    channel.id +
                    "/videos/" +
                    row.entity_id +
                    "/history"
                  }
                >
                  {row.video_title}
                </Link>
              ) : (
                channel.title
              ))}
          </div>
          <div>
            {Object.entries(row.changes)
              .filter(([key]) => !field || key === field)
              .map(([key, diff]) => (
                <section key={key}>
                  <strong>{fields[key] || key}</strong>
                  <div className={a.diff}>
                    <div>
                      <small>Было</small>
                      {value(key, diff.old)}
                    </div>
                    <div>
                      <small>Стало</small>
                      {value(key, diff.new)}
                    </div>
                  </div>
                </section>
              ))}
          </div>
        </article>
      ))}
      <div className={s.pager}>
        {pages.length > 0 && (
          <button onClick={() => setPages(pages.slice(0, -1))}>Новее</button>
        )}
        {data && data.length > 20 && (
          <button onClick={() => setPages([...pages, data[19].id])}>
            Старее
          </button>
        )}
      </div>
    </>
  );
}

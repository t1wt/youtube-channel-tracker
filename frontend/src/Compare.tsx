import { useState } from "react";
import { Link } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { ArrowDown, ArrowUp, ArrowRight, Plus, X, Check } from "lucide-react";
import { Choice, Dates, Presets, day } from "./Controls";
import { Skeleton } from "./Feedback";
import { number, useData, type Channel, type Video, date } from "./api";
import { Plot, type Series } from "./Plot";
import { boundary } from "./Details";
import { Avatar } from "./pages";
import { usePreferences } from "./Profile";
import s from "./style.module.css";
import a from "./analytics.module.css";
import c from "./controls.module.css";
import b from "./compare.module.css";

const colors = [
  "#19b2c4",
  "#f37a45",
  "#538fed",
  "#3bb07d",
  "#e65675",
  "#c29a31",
  "#50a5ef",
  "#a6af47",
  "#b37d6b",
  "#8397a7",
];
const modes = {
  daily: "Прирост по дням",
  gain: "Накопленный прирост",
  percent: "Рост в процентах",
  total: "Общее число",
};
const metrics: Record<string, string> = {
  views: "Просмотры",
  likes: "Лайки",
  comments: "Комментарии",
  subscribers: "Подписчики",
  video_count: "Публикации",
};
type Line = Series & { id: string; title: string };
type Entry = Pick<
  Video,
  "id" | "title" | "channel_id" | "thumbnail_url" | "published_at"
>;
const signed = (v: number | null) =>
  v == null ? "—" : (v > 0 ? "+" : "") + number(v);
const rate = (v: number | null) =>
  v == null
    ? "—"
    : v.toLocaleString("ru-RU", {
        signDisplay: "exceptZero",
        maximumFractionDigits: 3,
      }) + " %";
function SummaryChart({
  path,
  metric,
  items,
  relative,
  videos,
  setMetric,
}: {
  path: string;
  metric: string;
  items: Entry[];
  relative: boolean;
  videos: boolean;
  setMetric: (key: string) => void;
}) {
  const { data, error } = useData<Line[]>(path);
  const [mode, setMode] = useState("daily");
  const [order, setOrder] = useState({ key: "gain", desc: true });
  if (!data) return error ? <p role="alert">{error.message}</p> : <Skeleton />;
  const rows = data.map((line, i) => {
    const end = line.points.at(-1)?.values[metric] ?? null;
    const gain = line.totals[metric];
    const start = end != null && gain != null ? end - gain : null;
    const percent = start && gain != null ? (gain / start) * 100 : null;
    let peak: number | null = null,
      peakDay = "";
    for (const p of line.points) {
      const value = p.changes[metric];
      if (value != null && (peak == null || value > peak)) {
        peak = value;
        peakDay = relative
          ? "День " +
            (Math.round(
              (Date.parse(p.time) - Date.parse(line.start)) / 86400000,
            ) +
              1)
          : date(p.time);
      }
    }
    const item = items[i];
    const href =
      "/channels/" +
      item.channel_id +
      (videos ? "/videos/" + item.id : "") +
      "/analytics";
    const title =
      line.title.length > 36 ? line.title.slice(0, 33) + "…" : line.title;
    const name = videos ? i + 1 + ". " + title : title;
    const points = line.points.map((p) => {
      const v = p.values[metric];
      let delta = p.changes[metric];
      if (mode === "gain" || mode === "percent") {
        delta = v == null || start == null ? null : v - start;
        if (mode === "percent")
          delta = start && delta != null ? (100 * delta) / start : null;
      }
      return { ...p, changes: { [metric]: delta } };
    });
    return {
      line: { ...line, points, title: name, color: colors[i] },
      href,
      title: videos ? i + 1 + ". " + line.title : line.title,
      published: videos ? date(item.published_at) : null,
      peakDay,
      values: { start, end, gain, percent, peak } as Record<
        string,
        number | null
      >,
    };
  });
  const lines = rows.map((r) => r.line);
  const columns: Record<string, string> = {
    start: "В начале",
    end: "В конце",
    gain: "Прирост",
    percent: "Рост, %",
    peak: "Лучший день",
  };
  const sorted = [...rows].sort((a, b) => {
    const x = a.values[order.key],
      y = b.values[order.key];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return order.desc ? y - x : x - y;
  });
  const missing = lines.filter(
    (l) =>
      !l.points.some(
        (p) => (mode === "total" ? p.values : p.changes)[metric] != null,
      ),
  );
  const ready = missing.length < lines.length;
  return (
    <>
      <section className={a.panel}>
        <div className={b.head}>
          <div className={b.metrics}>
            {(videos
              ? ["views", "likes", "comments"]
              : ["views", "subscribers", "video_count"]
            ).map((k) => (
              <button
                key={k}
                aria-pressed={metric === k}
                onClick={() => setMetric(k)}
              >
                {metrics[k]}
              </button>
            ))}
          </div>
          <Choice
            label="Вид графика"
            value={mode}
            onChange={setMode}
            options={modes}
          />
        </div>
        {ready ? (
          <Plot
            series={lines[0]}
            comparison={lines}
            label={metrics[metric]}
            metric={metric}
            relative={relative}
            changes={mode !== "total"}
            percent={mode === "percent"}
          />
        ) : (
          <p className={a.blank}>
            {mode === "percent"
              ? "Для расчёта роста нужно ненулевое начальное значение"
              : relative
                ? "Нет статистики за первые дни после публикации"
                : "Недостаточно данных за выбранный период"}
          </p>
        )}
        {ready && missing.length > 0 && (
          <div className={b.missing}>
            {missing.map((line) => (
              <span key={line.id}>
                <i style={{ background: line.color }} />
                {line.title} ·{" "}
                {mode === "total"
                  ? "нет данных"
                  : mode === "percent"
                    ? "рост в процентах недоступен"
                    : "недостаточно данных для прироста"}
              </span>
            ))}
          </div>
        )}
      </section>
      <div className={b.summary}>
        <h2>Сводка за период</h2>
        <div className={s.table}>
          <table>
            <thead>
              <tr>
                <th>{videos ? "Видео" : "Канал"}</th>
                {Object.entries(columns).map(([k, t]) => (
                  <th
                    key={k}
                    aria-sort={
                      order.key === k
                        ? order.desc
                          ? "descending"
                          : "ascending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() =>
                        setOrder({
                          key: k,
                          desc: k !== order.key || !order.desc,
                        })
                      }
                    >
                      {t}
                      {order.key === k &&
                        (order.desc ? <ArrowDown /> : <ArrowUp />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(
                ({ line, values, href, title, peakDay, published }) => (
                  <tr key={line.id}>
                    <td>
                      <Link to={href} title={title}>
                        <i style={{ background: line.color }} />
                        <div>
                          <span>{title}</span>
                          {published && <small>{published}</small>}
                        </div>
                      </Link>
                    </td>
                    {Object.keys(columns).map((k) => (
                      <td key={k} data-label={columns[k]}>
                        {k === "percent"
                          ? rate(values[k])
                          : k === "gain" || k === "peak"
                            ? signed(values[k])
                            : number(values[k])}
                        {k === "peak" && peakDay && <small>{peakDay}</small>}
                      </td>
                    ))}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function VideoPicker({
  channels,
  items,
  toggle,
}: {
  channels: Channel[];
  items: Entry[];
  toggle: (v: Entry) => void;
}) {
  const [channel, select] = useState("");
  const [search, find] = useState("");
  const [page, go] = useState(0);
  const params = new URLSearchParams({
    search,
    offset: String(10 * page),
    limit: "11",
  });
  const { data, error } = useData<Video[]>(
    (channel ? "/channels/" + channel : "") + "/videos?" + params,
  );
  return (
    <>
      <input
        type="search"
        value={search}
        placeholder="Поиск по названию"
        aria-label="Поиск видео"
        onChange={(e) => {
          find(e.target.value);
          go(0);
        }}
      />
      <Choice
        label="Фильтр по каналу"
        value={channel}
        options={{
          "": "Все каналы",
          ...Object.fromEntries(channels.map((c) => [c.id, c.title])),
        }}
        onChange={(v) => {
          select(v);
          go(0);
        }}
      />
      <div className={b.list} key={String(params) + channel}>
        {data ? (
          data.slice(0, 10).map((v) => {
            const active = items.some((i) => i.id === v.id);
            return (
              <button
                key={v.id}
                aria-pressed={active}
                disabled={!active && items.length >= 10}
                onClick={() => toggle(v)}
              >
                {v.thumbnail_url && <img src={v.thumbnail_url} alt="" />}
                <span>
                  <b title={v.title}>{v.title}</b>
                  <small>
                    {channels.find((c) => c.id === v.channel_id)?.title} ·{" "}
                    {date(v.published_at)}
                    {!v.tracked && " · Без отслеживания"}
                  </small>
                </span>
                {active && <Check />}
              </button>
            );
          })
        ) : error ? (
          <p role="alert">{error.message}</p>
        ) : (
          <Skeleton />
        )}
        {data?.length === 0 && <p>Видео не найдены</p>}
      </div>
      <div className={b.pager}>
        <button disabled={!page} onClick={() => go(page - 1)}>
          Назад
        </button>
        <Popover.Close>Готово · {items.length} из 10</Popover.Close>
        <button
          disabled={!data || data.length < 11}
          onClick={() => go(page + 1)}
        >
          Далее
        </button>
      </div>
    </>
  );
}

export default function Compare({ channels }: { channels: Channel[] }) {
  const [videos, setVideos] = useState(false);
  const [ids, setIds] = useState(() => channels.slice(0, 2).map((c) => c.id));
  const [clips, setClips] = useState<Entry[]>([]);
  const [metric, setMetric] = useState("views");
  const [period, setPeriod] = useState(usePreferences().period);
  const [range, setRange] = useState([day(-27), day()]);
  const [byAge, setByAge] = useState(false);
  const relative = videos && byAge && period !== "custom";
  const [start, end] =
    period === "custom" ? range : [day(1 - Number(period)), day()];
  const items: Entry[] = videos
    ? clips.filter((v) => channels.some((c) => c.id === v.channel_id))
    : ids.flatMap((id) => {
        const channel = channels.find((c) => c.id === id);
        return channel
          ? [
              {
                id,
                title: channel.title,
                channel_id: id,
                thumbnail_url: channel.avatar_url,
                published_at: "",
              },
            ]
          : [];
      });
  const params = new URLSearchParams(
    relative
      ? { age_days: period }
      : { start: boundary(start), end: boundary(end, true), interval: "1d" },
  );
  for (const v of items)
    params.append(videos ? "video_ids" : "channel_ids", v.id);
  const path = "/analytics/compare" + (videos ? "/videos" : "") + "?" + params;
  function toggle(v: Entry) {
    setClips(
      items.some((i) => i.id === v.id)
        ? items.filter((i) => i.id !== v.id)
        : [...items, v],
    );
  }
  return (
    <>
      <div className={s.row}>
        <h1>Сравнение</h1>
        <div className={b.tabs}>
          {["Каналы", "Видео"].map((t, i) => (
            <button
              key={t}
              aria-pressed={videos === !!i}
              onClick={() => {
                if (!!i === videos) return;
                if (period === "custom") setByAge(false);
                setVideos(!!i);
                setMetric("views");
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className={a.period}>
        <Presets value={period} onChange={setPeriod} />
        <div className={b.date}>
          {videos && (
            <Choice
              label="Начало отсчёта"
              value={relative ? "age" : "calendar"}
              onChange={(v) => {
                setByAge(v === "age");
                if (period === "custom") setPeriod("28");
              }}
              options={{ calendar: "По датам", age: "С публикации" }}
            />
          )}
          {!relative && (
            <Dates
              start={start}
              end={end}
              active={period === "custom"}
              onChange={(from, to) => {
                setPeriod("custom");
                setRange([from, to]);
              }}
            />
          )}
        </div>
      </div>
      <div className={b.selection}>
        {videos ? (
          <>
            {items.map((v, i) => (
              <button
                key={v.id}
                className={b.chip}
                title={v.title}
                aria-label={"Убрать " + v.title}
                onClick={() => toggle(v)}
              >
                <i style={{ background: colors[i] }} />
                {v.thumbnail_url && <img src={v.thumbnail_url} alt="" />}
                <span>
                  {i + 1}. {v.title}
                </span>
                <X />
              </button>
            ))}
            <Popover.Root>
              <Popover.Trigger className={b.add}>
                <Plus />
                Выбрать видео
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="start"
                  sideOffset={8}
                  collisionPadding={10}
                  className={c.popup + " " + b.picker}
                  aria-label="Выбор видео"
                >
                  <VideoPicker
                    channels={channels}
                    items={items}
                    toggle={toggle}
                  />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </>
        ) : (
          channels.map((ch) => {
            const i = items.findIndex((v) => v.id === ch.id);
            return (
              <button
                key={ch.id}
                className={b.chip}
                aria-pressed={i >= 0}
                disabled={i < 0 && items.length >= 10}
                title={ch.title}
                onClick={() =>
                  setIds(
                    i < 0
                      ? [...items.map((v) => v.id), ch.id]
                      : items.filter((v) => v.id !== ch.id).map((v) => v.id),
                  )
                }
              >
                <Avatar channel={ch} />
                <span>{ch.title}</span>
                {i >= 0 && <i style={{ background: colors[i] }} />}
              </button>
            );
          })
        )}
      </div>
      {channels.length < (videos ? 1 : 2) ? (
        <div className={s.empty}>
          <h2>
            {videos
              ? "Добавьте канал с видео"
              : "Для сравнения нужно два канала"}
          </h2>
          <Link className={s.external} to="/channels">
            Добавить канал <ArrowRight />
          </Link>
        </div>
      ) : items.length < 2 ? (
        <div className={b.empty}>
          <h2>
            {videos
              ? "Выберите от 2 до 10 видео"
              : "Выберите от 2 до 10 каналов"}
          </h2>
          {videos && (
            <p>
              Можно сравнить ролики разных каналов по датам или по дням с
              момента выхода.
            </p>
          )}
        </div>
      ) : (
        <>
          <SummaryChart
            key={String(videos)}
            setMetric={setMetric}
            path={path}
            metric={metric}
            items={items}
            videos={videos}
            relative={relative}
          />
        </>
      )}
    </>
  );
}

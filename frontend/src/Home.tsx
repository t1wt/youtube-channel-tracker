import { Count, Skeleton, CopyId } from "./Feedback";
import { useState } from "react";
import { Choice } from "./Controls";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  TrendingUp,
  ExternalLink,
  Eye,
  ThumbsUp,
  MessageSquare,
  MonitorPlay,
  Clapperboard,
  Users,
  ChartNoAxesColumn,
} from "lucide-react";
import {
  useData,
  number,
  date,
  type Dashboard,
  type Channel,
  type Video,
  type Leader,
} from "./api";
import { Avatar, Thumbnail } from "./pages";
import { Plot, type Series, useLive } from "./Plot";
import s from "./style.module.css";
import d from "./dashboard.module.css";

type Activity = Series & { channels: Record<string, number> };
function ActivityChart({ path }: { path: string }) {
  const { data, error } = useData<Activity>(path);
  const live = useLive(data, error);
  return (
    <section className={d.graph} data-live={live}>
      <div className={s.row}>
        <h2>Просмотры за 48 часов</h2>
      </div>
      <strong>
        <Count value={data?.totals.views} />
      </strong>
      {data ? (
        <Plot
          series={data}
          metric="views"
          label="Просмотры"
          compact
          live={live}
          changes
        />
      ) : (
        <p>{error?.message || <Skeleton />}</p>
      )}
      <div className={d.axis}>
        <span>−48 ч</span>
        <span>−36 ч</span>
        <span>−24 ч</span>
        <span>−12 ч</span>
        <span>Сейчас</span>
      </div>
    </section>
  );
}
type Stats = {
  subscribers: number | null;
  initial_subscribers: number | null;
  views: number | null;
  previous: number | null;
  videos: number;
  shorts: number;
  streams: number;
};
const widgets = {
  activity: {
    title: "Активность каналов",
    icon: ChartNoAxesColumn,
    columns: ["Просмотры за 48 ч"],
  },
  subscribers: {
    title: "Рост подписчиков",
    icon: Users,
    columns: ["Прирост", "Рост, %"],
  },
  views: {
    title: "Динамика просмотров",
    icon: TrendingUp,
    columns: ["Просмотры", "Изменение, %"],
  },
  releases: {
    title: "Публикации",
    icon: Clapperboard,
    columns: ["Видео", "Shorts", "Стримы", "Всего"],
  },
};
type Kind = keyof typeof widgets;
const ranges = { "7d": "7 дней", "28d": "28 дней", "90d": "90 дней" };
const signed = (n: number | null) =>
  n != null && n > 0 ? "+" + number(n) : number(n);
function percent(change: number | null, base: number | null) {
  if (change == null || base == null || base <= 0) return null;
  return (
    ((100 * change) / base).toLocaleString("ru-RU", {
      signDisplay: "exceptZero",
      maximumFractionDigits: 2,
    }) + "%"
  );
}

function Ranking({ kind, channels }: { kind: Kind; channels: Channel[] }) {
  const [period, setPeriod] = useState(kind === "releases" ? "28d" : "7d");
  const [all, showAll] = useState(false);
  const { title, icon: Icon, columns } = widgets[kind];
  const live = kind === "activity";
  const { data, error } = useData<Activity | Record<string, Stats>>(
    live ? "/dashboard/activity" : "/dashboard/rankings?period=" + period,
  );
  const rows = channels
    .map((channel) => {
      const stats = live
        ? undefined
        : (data as Record<string, Stats> | undefined)?.[channel.id];
      let value: number | null = null;
      let ratio: string | null = null;
      if (live)
        value = (data as Activity | undefined)?.channels[channel.id] ?? null;
      else if (stats) {
        if (kind === "releases")
          value = stats.videos + stats.shorts + stats.streams;
        if (kind === "subscribers") {
          value = stats.subscribers;
          ratio = percent(value, stats.initial_subscribers);
        }
        if (kind === "views") {
          value = stats.views;
          ratio = percent(
            value != null && stats.previous != null
              ? value - stats.previous
              : null,
            stats.previous,
          );
        }
      }
      return { channel, stats, value, ratio };
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const peak = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <section className={d.widget} data-kind={kind}>
      <div className={d.head}>
        <h2>
          <Icon />
          {title}
        </h2>
        {!live && (
          <Choice
            label={"Период · " + title}
            value={period}
            options={ranges}
            onChange={setPeriod}
          />
        )}
      </div>
      <div className={d.columns}>
        <span>Канал</span>
        {columns.map((label) => (
          <span
            key={label}
            title={
              kind === "views" && label === columns[1]
                ? "По сравнению с предыдущим периодом той же длины"
                : undefined
            }
          >
            {label}
          </span>
        ))}
      </div>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <Skeleton lines={Math.min(5, channels.length)} />
      ) : (
        rows
          .slice(0, all ? undefined : 5)
          .map(({ channel, stats, value, ratio }) => (
            <Link
              key={channel.id}
              className={d.rank}
              to={
                "/channels/" +
                channel.id +
                (kind === "releases"
                  ? "/content"
                  : kind === "activity"
                    ? ""
                    : "/analytics")
              }
            >
              <span>
                <Avatar channel={channel} />
                <b title={channel.title}>{channel.title}</b>
              </span>
              {live ? (
                <i>
                  <b
                    style={{
                      width: Math.max(0, (100 * (value ?? 0)) / peak) + "%",
                    }}
                  />
                </i>
              ) : kind === "releases" ? (
                <>
                  <span>{number(stats?.videos)}</span>
                  <span>{number(stats?.shorts)}</span>
                  <span>{number(stats?.streams)}</span>
                </>
              ) : null}
              <strong>
                {kind === "subscribers" ? signed(value) : number(value)}
              </strong>
              {!live && kind !== "releases" && (
                <span
                  className={
                    ratio?.startsWith("+")
                      ? d.up
                      : ratio?.startsWith("-")
                        ? d.down
                        : undefined
                  }
                >
                  {ratio ?? "—"}
                </span>
              )}
            </Link>
          ))
      )}
      {rows.length > 5 && (
        <button className={d.more} onClick={() => showAll(!all)}>
          {all ? "Свернуть" : "Все каналы (" + rows.length + ")"}
        </button>
      )}
    </section>
  );
}

export default function Home({
  dashboard: { channels },
}: {
  dashboard: Dashboard;
}) {
  return (
    <>
      <div className={s.row}>
        <h1>Главная</h1>
        {channels.length > 1 && (
          <Link className={s.external} to="/compare">
            Сравнить каналы <ArrowRight />
          </Link>
        )}
      </div>
      {!channels.length ? (
        <div className={s.empty}>
          <MonitorPlay />
          <h2>Добавьте первый канал</h2>
          <Link className={s.external} to="/channels">
            Перейти к каналам <ArrowRight />
          </Link>
        </div>
      ) : (
        <div className={d.widgets}>
          {(Object.keys(widgets) as Kind[]).map((kind) => (
            <Ranking key={kind} kind={kind} channels={channels} />
          ))}
        </div>
      )}
    </>
  );
}

export function Overview({ channel }: { channel: Channel }) {
  const base = "/channels/" + channel.id;
  const latest = useData<Video[]>(base + "/videos?limit=1");
  const video = latest.data?.[0];
  const { data, error } = useData<Leader[]>(base + "/popular");
  return (
    <>
      <div className={s.row}>
        <h1>
          Обзор канала <CopyId id={channel.id} kind="канала" />
        </h1>
        <a
          className={s.external}
          target="_blank"
          rel="noreferrer"
          href={"https://youtube.com/channel/" + channel.id}
        >
          На YouTube <ExternalLink />
        </a>
      </div>
      <div className={d.overview}>
        <section className={d.latest}>
          <h2>Последняя публикация</h2>
          {video ? (
            <>
              <Thumbnail video={video} />
              <p>
                {date(video.published_at)} ·{" "}
                {video.kind === "short"
                  ? "Shorts"
                  : video.kind === "live"
                    ? "Трансляция"
                    : "Видео"}
              </p>
              <div className={d.figures}>
                <div>
                  <Eye />
                  Просмотры<strong>{number(video.views)}</strong>
                </div>
                <div>
                  <ThumbsUp />
                  Лайки<strong>{number(video.likes)}</strong>
                </div>
                <div>
                  <MessageSquare />
                  Комментарии<strong>{number(video.comments)}</strong>
                </div>
              </div>
              <Link
                className={s.external}
                to={base + "/videos/" + video.id + "/analytics"}
              >
                Аналитика публикации <ArrowRight />
              </Link>
            </>
          ) : (
            <p>
              {latest.error?.message ||
                (latest.data ? "Нет публикаций" : <Skeleton />)}
            </p>
          )}
        </section>
        <div className={d.right}>
          <ActivityChart path={base + "/tracked-views"} />
          <section className={d.top}>
            <div className={s.row}>
              <h2>Популярное за 48 часов</h2>
              <Link className={s.external} to={base + "/content"}>
                Контент <ArrowRight />
              </Link>
            </div>
            {data?.length ? (
              data.map((v, i) => (
                <div key={v.id} className={d.leader}>
                  <span>{i + 1}</span>
                  <Thumbnail video={v} />
                  <strong>+{number(v.gain)}</strong>
                </div>
              ))
            ) : (
              <p>
                {error?.message ||
                  (data ? (
                    "Пока нет публикаций с приростом просмотров"
                  ) : (
                    <Skeleton />
                  ))}
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

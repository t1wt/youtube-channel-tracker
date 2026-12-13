import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import {
  api,
  refresh,
  number,
  date,
  useData,
  type Channel,
  type Video,
} from "./api";
import { Thumbnail } from "./pages";
import { Plot, type Series } from "./Plot";
import { boundary } from "./Details";
import a from "./analytics.module.css";
import s from "./style.module.css";

const metrics: Record<string, string> = {
  views: "Просмотры",
  subscribers: "Подписчики",
  likes: "Лайки",
  comments: "Комментарии",
};
const periods: Record<string, string> = {
  "7": "7 дней",
  "28": "28 дней",
  "90": "3 месяца",
  "365": "Год",
  custom: "Свой период",
};
function day(offset = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
function Live({
  path,
  period,
  metric,
}: {
  path: string;
  period: "48h" | "60m";
  metric: string;
}) {
  const { data, error } = useData<Series>(
    path + "/statistics?period=" + period,
  );
  const values =
    data?.points
      .map((p) => p.changes[metric])
      .filter((n): n is number => n != null) || [];
  const hours = period === "48h";
  const total = data?.totals[metric] ?? null;
  return (
    <section className={a.live}>
      <p>За {hours ? "48 часов" : "60 минут"}</p>
      <strong>{number(total)}</strong>
      {data ? (
        <Plot
          compact
          series={data}
          metric={metric}
          label={metrics[metric]}
          changes
        />
      ) : (
        <p>{error?.message || "Загрузка…"}</p>
      )}
      <div>
        <span>{hours ? "−48 ч" : "−60 мин"}</span>
        <span>Сейчас</span>
      </div>
      {data && (
        <small>
          {hours
            ? data.points.some((p) => p.partial)
              ? "Включён неполный час"
              : "По часам"
            : "Замеров: " +
              data.points.length +
              " из 60 · с изменениями: " +
              values.filter((n) => n !== 0).length}
        </small>
      )}
    </section>
  );
}
function Summary({ channel }: { channel: Channel }) {
  const { data, error } = useData<Video[]>(
    "/channels/" + channel.id + "/videos?limit=5&sort=views",
  );
  return (
    <section className={a.summary}>
      <div className={s.row}>
        <h2>Публикации по просмотрам</h2>
        <Link to={"/channels/" + channel.id + "/content"}>Весь контент →</Link>
      </div>
      {data?.length ? (
        <div className={s.table}>
          <table>
            <thead>
              <tr>
                <th>Публикация</th>
                <th>Дата</th>
                <th>Просмотры</th>
                <th>Лайки</th>
                <th>Комментарии</th>
              </tr>
            </thead>
            <tbody>
              {data.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Thumbnail video={v} />
                  </td>
                  <td>{date(v.published_at)}</td>
                  <td>{number(v.views)}</td>
                  <td>{number(v.likes)}</td>
                  <td>{number(v.comments)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{error?.message || (data ? "Нет публикаций" : "Загрузка…")}</p>
      )}
    </section>
  );
}
function Tracking({ video }: { video: Video }) {
  const change = useMutation({
    mutationFn: () =>
      api(
        "/videos/" + video.id + "/tracking",
        video.tracked ? "DELETE" : "PUT",
      ),
    onSuccess: refresh,
  });
  return (
    <div className={a.track}>
      <label>
        Подробное отслеживание{" "}
        <input
          aria-label="Подробное отслеживание"
          role="switch"
          type="checkbox"
          checked={video.tracked}
          disabled={change.isPending}
          onChange={() => change.mutate()}
        />
      </label>
      <a
        className={s.external}
        href={"https://youtube.com/watch?v=" + video.id}
        target="_blank"
        rel="noreferrer"
      >
        На YouTube <ExternalLink />
      </a>
      {change.error && <p role="alert">{change.error.message}</p>}
    </div>
  );
}
function Panel({ channel, video }: { channel: Channel; video?: Video }) {
  const path = video ? "/videos/" + video.id : "/channels/" + channel.id;
  const [period, setPeriod] = useState("28");
  const [from, setFrom] = useState(day(-27));
  const [to, setTo] = useState(day());
  const [metric, setMetric] = useState("views");
  const [changes, setChanges] = useState(false);
  const [step, setStep] = useState("1d");
  const start = period === "custom" ? from : day(1 - Number(period));
  const end = period === "custom" ? to : day();
  const minutes =
    (Date.parse(boundary(end, true)) - Date.parse(boundary(start))) / 60000;
  const canShowMinutes = minutes <= 10000;
  const canShowHours = minutes <= 10000 * 60;
  const interval =
    (step === "1m" && !canShowMinutes) || (step === "1h" && !canShowHours)
      ? "1d"
      : step;
  const params = new URLSearchParams({
    start: boundary(start),
    end: boundary(end, true),
    interval,
  });
  const { data, error } = useData<Series>(path + "/statistics?" + params);
  const keys = video
    ? ["views", "likes", "comments"]
    : ["views", "subscribers"];
  const liveMetric = metric === "subscribers" ? "views" : metric;
  const last = data?.points.at(-1);
  return (
    <>
      <div className={s.row}>
        <h1>{video ? "Аналитика видео" : "Аналитика канала"}</h1>
        <div className={a.period}>
          <span>
            {date(start + "T00:00:00")} — {date(end + "T00:00:00")}
          </span>
          <select
            aria-label="Период"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              setStep("1d");
            }}
          >
            {Object.entries(periods).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>
      {period === "custom" && (
        <div className={s.tools}>
          <label>
            С{" "}
            <input
              type="date"
              max={to}
              value={from}
              onChange={(e) => {
                if (e.target.value) setFrom(e.target.value);
              }}
            />
          </label>
          <label>
            По{" "}
            <input
              type="date"
              min={from}
              max={day()}
              value={to}
              onChange={(e) => {
                if (e.target.value) setTo(e.target.value);
              }}
            />
          </label>
        </div>
      )}
      {video && <Tracking video={video} />}
      <div className={a.grid}>
        <section className={a.panel}>
          <div className={a.metrics}>
            {keys.map((k) => (
              <button
                key={k}
                aria-pressed={metric === k}
                onClick={() => setMetric(k)}
              >
                {metrics[k]}
                <strong>{number(last?.values[k])}</strong>
              </button>
            ))}
          </div>
          <div className={a.controls}>
            <div>
              <button aria-pressed={!changes} onClick={() => setChanges(false)}>
                Всего
              </button>
              <button aria-pressed={changes} onClick={() => setChanges(true)}>
                Прирост
              </button>
            </div>
            <select
              aria-label="Детализация"
              value={interval}
              onChange={(e) => setStep(e.target.value)}
            >
              <option value="1d">По дням</option>
              {canShowHours && <option value="1h">По часам</option>}
              {canShowMinutes && <option value="1m">По минутам</option>}
            </select>
          </div>
          {data ? (
            <Plot
              series={data}
              metric={metric}
              label={metrics[metric]}
              changes={changes}
            />
          ) : (
            <p className={a.blank}>{error?.message || "Загрузка…"}</p>
          )}
          {data?.points.length === 1 && interval === "1d" && (
            <button
              className={a.zoom}
              onClick={() => {
                const dayOfSample = new Date(data.points[0].recorded_at);
                const selected = dayOfSample.toLocaleDateString("sv-SE");
                setFrom(selected);
                setTo(selected);
                setPeriod("custom");
                setStep("1m");
              }}
            >
              Посмотреть этот день по минутам →
            </button>
          )}
          <p className={a.caption}>
            {last
              ? "Последний замер за период · " +
                new Date(last.recorded_at).toLocaleString("ru-RU")
              : ""}
          </p>
        </section>
        <section className={a.side}>
          <h2>{metrics[liveMetric]}</h2>
          <Live path={path} metric={liveMetric} period="48h" />
          <Live path={path} metric={liveMetric} period="60m" />
        </section>
      </div>
      {!video && <Summary channel={channel} />}
    </>
  );
}
function VideoPanel({ id, channel }: { id: string; channel: Channel }) {
  const { data, error } = useData<Video>("/videos/" + id);
  if (!data) return <p>{error?.message || "Загрузка…"}</p>;
  return data.channel_id === channel.id ? (
    <Panel channel={channel} video={data} />
  ) : (
    <p>Публикация не найдена</p>
  );
}
export default function Analytics({
  channel,
  videoId,
}: {
  channel: Channel;
  videoId?: string;
}) {
  return videoId ? (
    <VideoPanel channel={channel} id={videoId} />
  ) : (
    <Panel channel={channel} />
  );
}

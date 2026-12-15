import { Count, Skeleton, useNotice } from "./Feedback";
import { Choice, Dates, Presets } from "./Controls";
import { usePreferences } from "./Profile";
import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, ArrowRight, Maximize2, X } from "lucide-react";
import {
  api,
  refresh,
  number,
  date,
  useData,
  type Channel,
  type Video,
  type Leader,
} from "./api";
import { Thumbnail } from "./pages";
import { Plot, type Series, useLive } from "./Plot";
import { boundary } from "./Details";
import a from "./analytics.module.css";
import s from "./style.module.css";

const metrics: Record<string, string> = {
  views: "Просмотры",
  subscribers: "Подписчики",
  likes: "Лайки",
  comments: "Комментарии",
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
  metric,
  channelId,
}: {
  path: string;
  metric: string;
  channelId: string;
}) {
  const { data, error } = useData<Series>(path);
  const live = useLive(data, error);
  const popular = useData<Leader[]>("/channels/" + channelId + "/popular");
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const available = data?.points.some((p) => p.changes[metric] != null);
  const leaders = (
    <div className={a.leaders}>
      <h3>Топ-3 по просмотрам за 48 часов</h3>
      {popular.data?.length ? (
        popular.data.slice(0, 3).map((v) => (
          <div key={v.id} className={a.leader}>
            <Thumbnail video={v} />
            <b>+{number(v.gain)}</b>
          </div>
        ))
      ) : (
        <p>
          {popular.error?.message ||
            (popular.data ? "Пока нет прироста просмотров" : <Skeleton />)}
        </p>
      )}
    </div>
  );
  const heading = (
    <>
      <h2>{metrics[metric]} за 48 часов</h2>
      <strong>
        <Count key={metric} value={data?.totals[metric]} />
      </strong>
    </>
  );
  return (
    <section className={a.live} data-live={live}>
      {heading}
      {data ? (
        <Plot
          compact
          live={live}
          series={data}
          metric={metric}
          label={metrics[metric]}
          changes
        />
      ) : (
        <p className={a.mini}>{error?.message || <Skeleton />}</p>
      )}
      <div className={a.axis}>
        <span>−48 ч</span>
        <span>−24 ч</span>
        <span>Сейчас</span>
      </div>
      {leaders}
      <button
        className={a.expand}
        disabled={!available}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        Подробнее <Maximize2 />
      </button>
      <dialog
        ref={dialog}
        className={a.expanded}
        aria-label={metrics[metric] + " за 48 часов"}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div>
          <div className={s.row}>
            <div>{heading}</div>
            <button
              className={s.icon}
              aria-label="Закрыть"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          {open && data && (
            <Plot
              series={data}
              metric={metric}
              label={metrics[metric]}
              changes
            />
          )}
          {leaders}
        </div>
      </dialog>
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
        <Link
          className={s.external}
          to={"/channels/" + channel.id + "/content"}
        >
          Весь контент <ArrowRight />
        </Link>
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
                  <td data-label="Дата">{date(v.published_at)}</td>
                  <td data-label="Просмотры">{number(v.views)}</td>
                  <td data-label="Лайки">{number(v.likes)}</td>
                  <td data-label="Комментарии">{number(v.comments)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{error?.message || (data ? "Нет публикаций" : <Skeleton />)}</p>
      )}
    </section>
  );
}
function Tracking({ video }: { video: Video }) {
  const notify = useNotice();
  const change = useMutation({
    mutationFn: () =>
      api(
        "/videos/" + video.id + "/tracking",
        video.tracked ? "DELETE" : "PUT",
      ),
    onSuccess: async () => {
      await refresh();
      notify(
        video.tracked
          ? "Подробное отслеживание выключено"
          : "Подробное отслеживание включено",
      );
    },
    onError: (error) => notify(error.message, true),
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
    </div>
  );
}
function Panel({ channel, video }: { channel: Channel; video?: Video }) {
  const path = video ? "/videos/" + video.id : "/channels/" + channel.id;
  const [period, setPeriod] = useState(usePreferences().period);
  const [from, setFrom] = useState(day(-27));
  const [to, setTo] = useState(day());
  const [metric, setMetric] = useState("views");
  const [changes, setChanges] = useState(false);
  const [step, setStep] = useState("1d");
  const start = period === "custom" ? from : day(1 - Number(period));
  const end = period === "custom" ? to : day();
  const hours =
    (Date.parse(boundary(end, true)) - Date.parse(boundary(start))) / 3600000;
  const canShowHours = hours <= 10000;
  const interval = step === "1h" && !canShowHours ? "1d" : step;
  const params = new URLSearchParams({
    start: boundary(start),
    end: boundary(end, true),
    interval,
  });
  const { data, error, isPlaceholderData } = useData<Series>(
    path + "/statistics?" + params,
    true,
  );
  const keys = video
    ? ["views", "likes", "comments"]
    : ["views", "subscribers"];
  const liveMetric = metric === "subscribers" ? "views" : metric;
  const last = data?.points.at(-1);
  return (
    <>
      <div className={s.row}>
        <h1>{video ? "Аналитика видео" : "Аналитика канала"}</h1>
      </div>
      <div className={a.period}>
        <Presets
          value={period}
          onChange={(v) => {
            setPeriod(v);
            setStep("1d");
          }}
        />
        <Dates
          start={start}
          end={end}
          active={period === "custom"}
          onChange={(a, b) => {
            setFrom(a);
            setTo(b);
            setPeriod("custom");
            setStep(a === b ? "1h" : "1d");
          }}
        />
      </div>
      {video && <Tracking video={video} />}
      <div className={a.grid}>
        <section className={a.panel} aria-busy={isPlaceholderData}>
          <div className={a.metrics}>
            {keys.map((k) => (
              <button
                key={k}
                aria-pressed={metric === k}
                onClick={() => setMetric(k)}
              >
                {metrics[k]}
                <strong>
                  <Count
                    key={String(params) + changes + isPlaceholderData}
                    value={changes ? data?.totals[k] : last?.values[k]}
                  />
                </strong>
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
            <Choice
              label="Детализация"
              value={interval}
              onChange={setStep}
              options={
                canShowHours
                  ? { "1d": "По дням", "1h": "По часам" }
                  : { "1d": "По дням" }
              }
            />
          </div>
          {data ? (
            <Plot
              series={data}
              metric={metric}
              label={metrics[metric]}
              changes={changes}
            />
          ) : (
            <p className={a.blank}>{error?.message || <Skeleton />}</p>
          )}
        </section>
        <section className={a.side}>
          <Live
            path={path + (video ? "/statistics?period=48h" : "/tracked-views")}
            channelId={channel.id}
            metric={liveMetric}
          />
        </section>
      </div>
      {!video && <Summary channel={channel} />}
    </>
  );
}
function VideoPanel({ id, channel }: { id: string; channel: Channel }) {
  const { data, error } = useData<Video>("/videos/" + id);
  if (!data) return <p>{error?.message || <Skeleton />}</p>;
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

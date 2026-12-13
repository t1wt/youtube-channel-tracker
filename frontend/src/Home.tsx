import { Link } from "react-router-dom";
import { ArrowRight, MonitorPlay } from "lucide-react";
import { useData, number, date, type Dashboard, type Video } from "./api";
import { Avatar, Thumbnail } from "./pages";
import s from "./style.module.css";

export default function Home({ dashboard }: { dashboard: Dashboard }) {
  const { channels, tracked_videos } = dashboard;
  const { data, error } = useData<Video[]>("/videos?limit=8");
  const names = new Map(channels.map((c) => [c.id, c.title]));
  const latest = channels
    .flatMap((c) => (c.recorded_at ? [c.recorded_at] : []))
    .sort()
    .at(-1);
  return (
    <>
      <div className={s.row}>
        <h1>Главная</h1>
        <Link className={s.primary} to="/channels">
          Мои каналы <ArrowRight />
        </Link>
      </div>
      {!channels.length ? (
        <div className={s.empty}>
          <MonitorPlay />
          <h2>Начните с первого канала</h2>
          <p>
            Добавьте канал, чтобы видеть его показатели и свежие публикации.
          </p>
          <Link className={s.external} to="/channels">
            Перейти к каналам <ArrowRight />
          </Link>
        </div>
      ) : (
        <>
          <div className={s.stats}>
            <div>
              Каналы<strong>{channels.length}</strong>
            </div>
            <div>
              Подробное отслеживание<strong>{tracked_videos} из 50</strong>
            </div>
            <div>
              Последний замер
              <strong>
                {latest
                  ? new Date(latest).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—"}
              </strong>
              {latest && date(latest)}
            </div>
          </div>
          <div className={s.row}>
            <h2>Показатели каналов</h2>
            <Link className={s.external} to="/compare">
              Сравнить <ArrowRight />
            </Link>
          </div>
          <div className={s.table}>
            <table>
              <thead>
                <tr>
                  <th>Канал</th>
                  <th>Подписчики</th>
                  <th>Просмотры</th>
                  <th>Публикации</th>
                  <th>Последний замер</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link
                        className={s.item}
                        to={"/channels/" + c.id + "/analytics"}
                      >
                        <Avatar channel={c} />
                        {c.title}
                      </Link>
                    </td>
                    <td>{number(c.subscribers)}</td>
                    <td>{number(c.views)}</td>
                    <td>{number(c.video_count)}</td>
                    <td>
                      {c.recorded_at
                        ? new Date(c.recorded_at).toLocaleString("ru-RU")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className={s.sectionTitle}>Последние публикации</h2>
          {data?.length ? (
            data.map((v) => (
              <div key={v.id} className={s.recent}>
                <Thumbnail video={v} />
                <Link to={"/channels/" + v.channel_id}>
                  {names.get(v.channel_id)}
                </Link>
                <span>{date(v.published_at)}</span>
                <span>{number(v.views)} просм.</span>
              </div>
            ))
          ) : (
            <p>
              {error?.message ?? (data ? "Пока нет публикаций" : "Загрузка…")}
            </p>
          )}
        </>
      )}
    </>
  );
}

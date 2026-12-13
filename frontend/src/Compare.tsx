import { useState } from "react";
import { Link } from "react-router-dom";
import { number, useData, type Channel } from "./api";
import { Plot, type Series } from "./Plot";
import { Avatar } from "./pages";
import s from "./style.module.css";
import a from "./analytics.module.css";

const colors = [
  "#16a6b8",
  "#ef7343",
  "#5290ec",
  "#40ad73",
  "#d65380",
  "#ba932d",
  "#7782cb",
  "#999b37",
  "#ab7458",
  "#8498a9",
];
const metrics: Record<string, string> = {
  views: "Просмотры",
  subscribers: "Подписчики",
  video_count: "Публикации",
};
const periods: Record<string, string> = {
  "60m": "60 минут",
  "48h": "48 часов",
  "7d": "7 дней",
  "28d": "28 дней",
  "90d": "3 месяца",
  "365d": "Год",
};
type Line = Series & { id: string; title: string };
function Results({ ids, period }: { ids: string[]; period: string }) {
  const [metric, setMetric] = useState("views");
  const [changes, setChanges] = useState(false);
  const params = new URLSearchParams({ period });
  ids.forEach((id) => params.append("channel_ids", id));
  const { data, error } = useData<Line[]>("/analytics/compare?" + params);
  if (!data) return <p>{error?.message || "Загрузка…"}</p>;
  const lines = data.map((line, i) => ({ ...line, color: colors[i] }));
  return (
    <>
      <section className={a.panel}>
        <div className={a.controls}>
          <select
            aria-label="Показатель"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
          >
            {Object.entries(metrics).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <div>
            <button aria-pressed={!changes} onClick={() => setChanges(false)}>
              Всего
            </button>
            <button aria-pressed={changes} onClick={() => setChanges(true)}>
              Прирост
            </button>
          </div>
        </div>
        <Plot
          comparison={lines}
          series={lines[0]}
          label={metrics[metric]}
          metric={metric}
          changes={changes}
        />
        <div className={a.legend}>
          {lines.map((line) => (
            <span key={line.id}>
              <i style={{ background: line.color }} />
              {line.title}
            </span>
          ))}
        </div>
      </section>
      <h2 className={s.sectionTitle}>Сводка за период</h2>
      <div className={s.table}>
        <table>
          <thead>
            <tr>
              <th>Канал</th>
              {Object.values(metrics).map((m) => (
                <th key={m}>{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <td>
                  <Link to={"/channels/" + line.id + "/analytics"}>
                    {line.title}
                  </Link>
                </td>
                {Object.keys(metrics).map((k) => {
                  const delta = line.totals[k];
                  return (
                    <td key={k}>
                      {number(line.points.at(-1)?.values[k])}
                      <p>
                        {delta != null && delta > 0 ? "+" : ""}
                        {number(delta)}
                      </p>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Под каждым показателем — изменение за время наблюдения в выбранном
        периоде.
      </p>
    </>
  );
}
export default function Compare({ channels }: { channels: Channel[] }) {
  const [selection, setSelection] = useState(() =>
    channels.slice(0, 2).map((c) => c.id),
  );
  const ids = selection.filter((id) => channels.some((c) => c.id === id));
  const [period, setPeriod] = useState("48h");
  return (
    <>
      <div className={s.row}>
        <h1>Сравнение каналов</h1>
        <select
          aria-label="Период"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {Object.entries(periods).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className={a.picker}>
        {channels.map((c) => (
          <button
            key={c.id}
            aria-pressed={ids.includes(c.id)}
            disabled={ids.length >= 10 && !ids.includes(c.id)}
            onClick={() =>
              setSelection(
                ids.includes(c.id)
                  ? ids.filter((id) => id !== c.id)
                  : [...ids, c.id],
              )
            }
          >
            <Avatar channel={c} />
            {c.title}
          </button>
        ))}
      </div>
      {channels.length < 2 ? (
        <div className={s.empty}>
          <h2>Для сравнения нужно два канала</h2>
          <Link className={s.external} to="/channels">
            Добавить канал →
          </Link>
        </div>
      ) : ids.length < 2 ? (
        <p>Выберите от 2 до 10 каналов</p>
      ) : (
        <Results ids={ids} period={period} />
      )}
    </>
  );
}

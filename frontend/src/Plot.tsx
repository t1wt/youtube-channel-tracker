import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { TooltipComponent, GridComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import Publications, { type Publication } from "./Publications";
import a from "./analytics.module.css";
echarts.use([
  BarChart,
  LineChart,
  TooltipComponent,
  GridComponent,
  CanvasRenderer,
]);

type Values = Record<string, number | null>;
export type Series = {
  publications?: Publication[];
  totals: Values;
  start: string;
  end: string;
  interval: "1h" | "1d";
  points: {
    time: string;
    recorded_at: string;
    values: Values;
    changes: Values;
  }[];
};
export function useLive(series: Series | undefined, error: Error | null) {
  const last = series?.points.at(-1);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return !!last && !error && now - Date.parse(last.recorded_at) < 11 * 60000;
}

export function Plot({
  series,
  metric,
  label,
  changes,
  compact = false,
  live = false,
  bars = compact,
  percent = false,
  relative = false,
  comparison,
}: {
  series: Series;
  metric: string;
  label: string;
  changes: boolean;
  compact?: boolean;
  live?: boolean;
  bars?: boolean;
  percent?: boolean;
  relative?: boolean;
  comparison?: (Series & { id: string; title: string; color: string })[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mode = changes ? "changes" : "values";
  const publications = metric === "views" ? series.publications : undefined;

  const [edges, setEdges] = useState<number[]>([]);
  const start = Date.parse(series.start);
  const step = { "1h": 3600000, "1d": 86400000 }[series.interval];
  const length = Math.ceil((Date.parse(series.end) - start) / step);
  let first = length,
    lastIndex = -1;
  for (const line of comparison ?? [series]) {
    for (const point of line.points) {
      if (point[mode][metric] == null) continue;
      const i = Math.round(
        (Date.parse(point.time) - Date.parse(line.start)) / step,
      );
      first = Math.min(first, i);
      lastIndex = Math.max(lastIndex, i);
    }
  }
  const available = lastIndex >= 0;
  const offset = !bars && available ? first : 0;
  const count = !bars && available ? lastIndex - offset + 1 : length;
  const visibleStart = start + offset * step;
  const hasMarkers = publications?.some(({ published_at }) => {
    const time = Date.parse(published_at);
    return time >= visibleStart && time < visibleStart + count * step;
  });
  const instance = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!ref.current || !available) return;
    const node = ref.current;
    const chart = echarts.init(node);
    instance.current = chart;
    const resize = new ResizeObserver(() => {
      if (
        chart.getWidth() !== node.clientWidth ||
        chart.getHeight() !== node.clientHeight
      )
        chart.resize();
    });
    resize.observe(node);
    return () => {
      resize.disconnect();
      chart.dispose();
      instance.current = null;
    };
  }, [available]);
  useEffect(() => {
    const node = ref.current;
    const chart = instance.current;
    if (!node || !chart) return;
    function samples(line: Series) {
      const values = Array<number | null>(count).fill(null);
      for (const point of line.points) {
        const index =
          Math.round((Date.parse(point.time) - Date.parse(line.start)) / step) -
          offset;
        if (index >= 0 && index < count) values[index] = point[mode][metric];
      }
      return values;
    }
    const dates = Array.from(
      { length: count },
      (_, i) => new Date(start + (i + offset) * step),
    );
    const format = (v: number) =>
      v.toLocaleString("ru-RU", { maximumFractionDigits: percent ? 3 : 0 }) +
      (percent ? " %" : "");
    const data = samples(series);
    const symbolSize =
      (data: (number | null)[]) => (_: unknown, p: { dataIndex: number }) => {
        const i = p.dataIndex;
        if (data[i - 1] == null && data[i + 1] == null) return 7;
        return count > 40 ? 2 : count > 14 ? 4 : 6;
      };
    const shortDate = new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short",
      ...(series.interval === "1h"
        ? { hour: "2-digit", minute: "2-digit" }
        : {}),
    });
    const compactNumber = new Intl.NumberFormat("ru-RU", {
      notation: "compact",
      maximumFractionDigits: 2,
    });
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const draw = () => {
      const css = getComputedStyle(node);
      const color = (name: string) => css.getPropertyValue("--" + name).trim();
      const accent = css.getPropertyValue("--chart").trim();
      const clock = new Intl.DateTimeFormat("ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const labels = dates.map((d, i) => {
        if (relative) return "День " + (i + offset + 1);
        const label = shortDate.format(d);
        if (series.interval !== "1h") return label;
        const end = d.getTime() + step;
        const now = Date.now();
        const until = now >= d.getTime() && now < end ? now : end - 1;
        return label + "–" + clock.format(until);
      });
      chart.setOption(
        {
          animation: !motion.matches,
          animationDuration: 480,
          animationDurationUpdate: 350,
          animationEasing: "cubicOut",
          animationEasingUpdate: "cubicOut",
          textStyle: { fontFamily: "Inter Variable, sans-serif" },
          grid: compact
            ? { top: 6, left: 0, right: 0, bottom: 3 }
            : { top: 20, left: 16, right: 32, bottom: 12, containLabel: true },
          tooltip: {
            trigger: "axis",
            transitionDuration: motion.matches ? 0 : 0.12,
            axisPointer: {
              type: "line",
              lineStyle: { color: color("muted"), type: "dashed" },
            },
            confine: true,
            backgroundColor: color("panel"),
            borderColor: color("line"),
            textStyle: { color: color("fg") },
            extraCssText: "max-width: min(92vw, 100%); font-size: 12px;",
            valueFormatter: (v: number | null) =>
              v == null ? "Нет данных" : format(v),
          },
          xAxis: {
            type: "category",
            data: labels,
            show: !compact,
            boundaryGap: bars,
            axisTick: { show: false },
            axisLine: { onZero: false, lineStyle: { color: color("line") } },
            axisLabel: {
              color: color("muted"),
              hideOverlap: true,
              margin: hasMarkers ? 52 : 14,
              showMinLabel: true,
              showMaxLabel: true,
              formatter: (label: string) => label.split("–")[0],
            },
          },
          yAxis: {
            type: "value",
            show: !compact,
            scale: !changes,
            minInterval: percent ? 0 : 1,
            splitNumber: 4,
            axisLabel: {
              color: color("muted"),
              formatter: (v: number) =>
                percent
                  ? format(v)
                  : !changes && Math.abs(v) >= 1000000
                    ? format(v)
                    : compactNumber.format(v),
            },
            splitLine: { lineStyle: { color: color("line") } },
          },
          series: comparison
            ? comparison.map((line) => {
                const data = samples(line);
                return {
                  id: line.id,
                  name:
                    node.clientWidth < 520 && line.title.length > 16
                      ? line.title.slice(0, 14) + "…"
                      : line.title,
                  type: "line",
                  data,
                  color: line.color,
                  symbol: "circle",
                  symbolSize: symbolSize(data),
                  emphasis: { focus: "series", scale: 1.55 },
                  showAllSymbol: true,
                  lineStyle: { width: 2.5 },
                };
              })
            : [
                {
                  id: bars ? "bars" : "line",
                  name: label,
                  emphasis: bars
                    ? {
                        focus: "self",
                        itemStyle: { color: color("highlight") },
                      }
                    : { scale: 1.6 },
                  blur: { itemStyle: { opacity: 0.5 } },
                  type: bars ? "bar" : "line",
                  data,
                  color: accent,
                  barMaxWidth: 36,
                  barCategoryGap: compact ? "22%" : "30%",
                  barMinHeight: compact ? 2 : 0,
                  showAllSymbol: true,
                  symbol: "circle",
                  symbolSize: bars ? 0 : symbolSize(data),
                  clip: true,
                  lineStyle: { width: 2.5 },
                  areaStyle: bars ? undefined : { opacity: 0.065 },
                  itemStyle: { borderRadius: bars ? 2 : 0 },
                },
              ],
        },
        { replaceMerge: ["series"] },
      );
    };
    const align = () => {
      if (!hasMarkers) return;
      const first = chart.convertToPixel({ xAxisIndex: 0 }, 0);
      const last = chart.convertToPixel({ xAxisIndex: 0 }, count - 1);
      if (Number.isFinite(first) && Number.isFinite(last))
        setEdges((old) =>
          old[0] === first && old[1] === last ? old : [first, last],
        );
    };
    if (hasMarkers) chart.on("rendered", align);
    draw();
    motion.addEventListener("change", draw);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      if (hasMarkers && !chart.isDisposed()) chart.off("rendered", align);
      theme.disconnect();
      motion.removeEventListener("change", draw);
    };
  }, [
    series,
    metric,
    label,
    mode,
    compact,
    changes,
    available,
    comparison,
    start,
    step,
    count,
    offset,
    percent,
    relative,
    bars,
    hasMarkers,
  ]);
  const last = series.points.at(-1);
  const pulse =
    compact &&
    live &&
    last &&
    last.changes[metric] != null &&
    Date.now() - Date.parse(last.time) < 3600000;
  return (
    <div
      data-chart=""
      data-pulse={!!pulse}
      className={compact ? a.mini : a.plot}
      data-comparison={!!comparison}
    >
      {available && (
        <div
          ref={ref}
          role="img"
          aria-label={label}
          style={{ width: "100%", height: "100%" }}
        />
      )}
      {available && hasMarkers && publications && edges.length > 0 && (
        <Publications
          videos={publications}
          first={edges[0]}
          last={edges[1]}
          length={count}
          step={step}
          start={visibleStart}
        />
      )}
      {!available && <p>Нет данных за этот период</p>}
    </div>
  );
}

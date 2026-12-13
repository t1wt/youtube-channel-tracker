import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { TooltipComponent, GridComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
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
  start: string;
  end: string;
  interval: "1m" | "1h" | "1d";
  points: {
    time: string;
    recorded_at: string;
    values: Values;
    changes: Values;
  }[];
};
export function Plot({
  series,
  metric,
  label,
  changes,
  compact = false,
}: {
  series: Series;
  metric: string;
  label: string;
  changes: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mode = changes ? "changes" : "values";
  const available = series.points.some((p) => p[mode][metric] != null);
  useEffect(() => {
    if (!ref.current || !available) return;
    const node = ref.current;
    const chart = echarts.init(node);
    const start = Date.parse(series.start);
    const step = { "1m": 60000, "1h": 3600000, "1d": 86400000 }[
      series.interval
    ];
    const length = Math.ceil((Date.parse(series.end) - start) / step);
    const values = Array<number | null>(length).fill(null);
    for (const point of series.points) {
      const index = Math.round((Date.parse(point.time) - start) / step);
      values[index] = point[mode][metric];
    }
    const dates = values.map((_, i) => new Date(start + i * step));
    const shortDate = new Intl.DateTimeFormat(
      "ru-RU",
      series.interval === "1m"
        ? { hour: "2-digit", minute: "2-digit" }
        : {
            day: "numeric",
            month: "short",
            ...(series.interval === "1h"
              ? { hour: "2-digit", minute: "2-digit" }
              : {}),
          },
    );
    const compactNumber = new Intl.NumberFormat("ru-RU", {
      notation: "compact",
      maximumFractionDigits: 2,
    });
    function draw() {
      const css = getComputedStyle(node);
      const color = (name: string) => css.getPropertyValue("--" + name).trim();
      const accent = css.getPropertyValue("--chart").trim();
      const labels = dates.map((d) => shortDate.format(d));
      chart.setOption(
        {
          animation: false,
          textStyle: { fontFamily: "Inter Variable, sans-serif" },
          grid: compact
            ? { top: 6, left: 0, right: 0, bottom: 3 }
            : { top: 20, left: 12, right: 20, bottom: 12, containLabel: true },
          tooltip: {
            trigger: "axis",
            confine: true,
            backgroundColor: color("panel"),
            borderColor: color("line"),
            textStyle: { color: color("fg") },
            valueFormatter: (v: number | null) =>
              v == null ? "Нет данных" : v.toLocaleString("ru-RU"),
          },
          xAxis: {
            type: "category",
            data: labels,
            show: !compact,
            boundaryGap: changes,
            axisTick: { show: false },
            axisLine: { lineStyle: { color: color("line") } },
            axisLabel: { color: color("muted"), hideOverlap: true, margin: 15 },
          },
          yAxis: {
            type: "value",
            show: !compact,
            scale: !changes,
            minInterval: 1,
            splitNumber: 4,
            axisLabel: {
              color: color("muted"),
              formatter: (v: number) => compactNumber.format(v),
            },
            splitLine: { lineStyle: { color: color("line") } },
          },
          series: [
            {
              name: label,
              type: changes ? "bar" : "line",
              data: values,
              color: accent,
              barMaxWidth: 36,
              showAllSymbol: true,
              symbol: "circle",
              symbolSize: series.points.length > 50 ? 2 : 6,
              lineStyle: { width: 2.5 },
              areaStyle: changes ? undefined : { opacity: 0.09 },
              itemStyle: { borderRadius: changes ? 2 : 0 },
            },
          ],
        },
        true,
      );
    }
    draw();
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(node);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      theme.disconnect();
      resize.disconnect();
      chart.dispose();
    };
  }, [series, metric, label, mode, compact, changes, available]);
  return (
    <div
      className={compact ? a.mini : a.plot}
      role="img"
      aria-label={label}
      ref={ref}
    >
      {!available && (
        <p>
          {changes ? "Пока нет соседних замеров" : "Нет данных за этот период"}
        </p>
      )}
    </div>
  );
}

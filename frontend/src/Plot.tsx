import { useEffect, useRef, useState } from "react";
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
  comparison,
}: {
  series: Series;
  metric: string;
  label: string;
  changes: boolean;
  compact?: boolean;
  live?: boolean;
  comparison?: (Series & { title: string; color: string })[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mode = changes ? "changes" : "values";
  const available = (comparison ?? [series]).some((line) =>
    line.points.some((p) => p[mode][metric] != null),
  );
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
    const start = Date.parse(series.start);
    const step = { "1h": 3600000, "1d": 86400000 }[series.interval];
    const length = Math.ceil((Date.parse(series.end) - start) / step);
    function samples(line: Series) {
      const values = Array<number | null>(length).fill(null);
      for (const point of line.points) {
        const index = Math.round((Date.parse(point.time) - start) / step);
        values[index] = point[mode][metric];
      }
      return values;
    }
    const dates = Array.from({ length }, (_, i) => new Date(start + i * step));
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
      const labels = dates.map((d) => {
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
            : { top: 20, left: 12, right: 20, bottom: 12, containLabel: true },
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
            valueFormatter: (v: number | null) =>
              v == null ? "Нет данных" : v.toLocaleString("ru-RU"),
          },
          xAxis: {
            type: "category",
            data: labels,
            show: !compact,
            boundaryGap: changes && !comparison,
            axisTick: { show: false },
            axisLine: { lineStyle: { color: color("line") } },
            axisLabel: {
              color: color("muted"),
              hideOverlap: true,
              margin: 15,
              formatter: (label: string) => label.split("–")[0],
            },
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
          series: comparison
            ? comparison.map((line) => ({
                name: line.title,
                type: "line",
                data: samples(line),
                color: line.color,
                symbol: "circle",
                symbolSize: line.points.length > 50 ? 2 : 6,
                lineStyle: { width: 2.5 },
              }))
            : [
                {
                  id: changes ? "bars" : "line",
                  name: label,
                  emphasis: changes
                    ? {
                        focus: "self",
                        itemStyle: { color: color("highlight") },
                      }
                    : { scale: 1.6 },
                  blur: { itemStyle: { opacity: 0.5 } },
                  type: changes ? "bar" : "line",
                  data: samples(series),
                  color: accent,
                  barMaxWidth: 36,
                  barCategoryGap: compact ? "22%" : "30%",
                  barMinHeight: compact ? 2 : 0,
                  showAllSymbol: true,
                  symbol: "circle",
                  symbolSize: series.points.length > 50 ? 2 : 6,
                  clip: true,
                  lineStyle: { width: 2.5 },
                  areaStyle: changes ? undefined : { opacity: 0.09 },
                  itemStyle: { borderRadius: changes ? 2 : 0 },
                },
              ],
        },
        { replaceMerge: ["series"] },
      );
    };
    draw();
    motion.addEventListener("change", draw);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      theme.disconnect();
      motion.removeEventListener("change", draw);
    };
  }, [series, metric, label, mode, compact, changes, available, comparison]);
  const last = series.points.at(-1);
  const pulse =
    compact &&
    live &&
    last &&
    last.changes[metric] != null &&
    Date.now() - Date.parse(last.time) < 3600000;
  return (
    <div
      data-pulse={!!pulse}
      className={compact ? a.mini : a.plot}
      role="img"
      aria-label={label}
    >
      {available && <div ref={ref} style={{ width: "100%", height: "100%" }} />}
      {!available && <p>Нет данных за этот период</p>}
    </div>
  );
}

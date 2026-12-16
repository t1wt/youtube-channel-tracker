import * as Popover from "@radix-ui/react-popover";
import { ListVideo } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Thumbnail } from "./pages";
import type { Video } from "./api";
import a from "./analytics.module.css";
import c from "./controls.module.css";

export type Publication = Pick<
  Video,
  | "id"
  | "channel_id"
  | "title"
  | "thumbnail_url"
  | "duration_seconds"
  | "published_at"
  | "kind"
>;
type Group = { x: number; videos: Publication[] };
const kinds: Record<string, string> = {
  video: "Видео",
  short: "Shorts",
  live: "Трансляция",
};
const time = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function Marker({ group }: { group: Group }) {
  const [open, setOpen] = useState(false);
  const hovered = useRef(false);
  const timer = useRef<number>(undefined);
  const keep = () => clearTimeout(timer.current);
  const leave = () => {
    keep();
    timer.current = window.setTimeout(() => setOpen(false), 180);
  };
  useEffect(() => keep, []);
  const label = "Публикации · " + group.videos.length;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        hovered.current = false;
        setOpen(value);
      }}
    >
      <Popover.Trigger
        style={{ left: group.x }}
        className={a.marker}
        aria-label={
          label + ", " + time.format(new Date(group.videos[0].published_at))
        }
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") {
            hovered.current = true;
            keep();
            setOpen(true);
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") leave();
        }}
      >
        <ListVideo />
        {group.videos.length}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={c.popup + " " + a.releases}
          side="top"
          sideOffset={6}
          collisionPadding={10}
          aria-label={label}
          onOpenAutoFocus={(e) => {
            if (hovered.current) e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            if (hovered.current) e.preventDefault();
          }}
          onPointerEnter={keep}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") leave();
          }}
          onFocus={keep}
          onClick={() => setOpen(false)}
        >
          <h3>{label}</h3>
          {group.videos.map((v) => (
            <div key={v.id}>
              <small>
                {time.format(new Date(v.published_at))} · {kinds[v.kind]}
              </small>
              <Thumbnail video={v} />
            </div>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export default function Publications({
  videos,
  start,
  step,
  first,
  last,
  length,
}: {
  videos: Publication[];
  start: number;
  step: number;
  first: number;
  last: number;
  length: number;
}) {
  const groups: Group[] = [];
  const compact = length > 1 && (last - first) / (length - 1) < 44;
  for (const video of videos) {
    const index = Math.floor((Date.parse(video.published_at) - start) / step);
    if (index < 0 || index >= length) continue;
    const x =
      length === 1 ? first : first + (index * (last - first)) / (length - 1);
    const previous = groups.at(-1);
    if (previous && x - previous.x < (compact ? 17 : 44))
      previous.videos.push(video);
    else groups.push({ x, videos: [video] });
  }
  return (
    <div className={a.markers} data-compact={compact}>
      {groups.map((group) => (
        <Marker key={group.videos[0].id} group={group} />
      ))}
    </div>
  );
}

import { QueryClient, useQuery, keepPreviousData } from "@tanstack/react-query";
export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15000, refetchInterval: 60000 },
    mutations: { retry: false },
  },
});
export type User = { login: string; id: number };
export type Channel = {
  id: string;
  title: string;
  avatar_url: string | null;
  views: number | null;
  subscribers: number | null;
  video_count: number | null;
  tracked_videos: number;
  recorded_at: string | null;
};
export type Dashboard = {
  channels: Channel[];
  tracked_videos: number;
  tracking_limit: number;
};
export type Video = {
  channel_id: string;
  tags: string[] | null;
  category_id: string | null;
  description: string;
  updated_at: string;
  id: string;
  title: string;
  thumbnail_url: string | null;
  published_at: string;
  privacy_status: string | null;
  available: boolean;
  duration_seconds: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  tracked: boolean;
  kind: string;
};

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.status === 401 && path === "/auth/me") return null as T;
  if (response.status === 401 && !path.startsWith("/auth/"))
    cache.setQueryData(["session"], null);
  if (!response.ok)
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Не удалось выполнить запрос. Проверьте данные и повторите попытку.",
    );
  return data;
}
export function useData<T>(path: string, retain = false) {
  return useQuery({
    queryKey: ["data", path],
    queryFn: () => api<T>(path),
    placeholderData: retain ? keepPreviousData : undefined,
  });
}
export function refresh() {
  return cache.invalidateQueries({ queryKey: ["data"] });
}
export const number = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("ru-RU");
export const date = (s: string) =>
  new Date(s).toLocaleDateString("ru-RU", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

export type Leader = Pick<
  Video,
  "id" | "channel_id" | "thumbnail_url" | "title" | "duration_seconds"
> & { gain: number };

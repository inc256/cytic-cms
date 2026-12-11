import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { PageHeader, Panel } from "@/components/cms/primitives";
import { Button } from "@/components/ui/button";
import { canAccessPath } from "@/lib/cms-access";
import {
  getNotifications,
  markNotificationsRead,
  type SiteNotification,
} from "@/lib/notifications";
import { meta } from "@/lib/seo";

const PAGE_SIZE = 50;

export const Route = createFileRoute("/notifications")({
  head: () => meta("Notifications", "Site-wide notifications and updates."),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { state } = useAuth();
  const navigate = useNavigate();
  const userId = state.status === "signed-in" ? state.user.id : null;
  const role = state.status === "signed-in" ? state.role : null;
  const [notifications, setNotifications] = useState<SiteNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (offset: number, replace: boolean) => {
      if (!userId) return;
      if (replace) setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        const page = await getNotifications(userId, offset, PAGE_SIZE);
        setNotifications((current) =>
          replace ? page.notifications : [...current, ...page.notifications],
        );
        setReadIds((current) =>
          replace ? new Set(page.readIds) : new Set([...current, ...page.readIds]),
        );
        setHasMore(page.notifications.length === PAGE_SIZE);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    setNotifications([]);
    setReadIds(new Set());
    setHasMore(false);
    void loadPage(0, true);
  }, [loadPage]);

  const visibleNotifications = useMemo(
    () =>
      unreadOnly
        ? notifications.filter((notification) => !readIds.has(notification.id))
        : notifications,
    [notifications, readIds, unreadOnly],
  );
  const unreadCount = notifications.filter((notification) => !readIds.has(notification.id)).length;

  const markRead = async (ids: string[]) => {
    const unread = ids.filter((id) => !readIds.has(id));
    if (!userId || !unread.length) return;
    try {
      await markNotificationsRead(userId, unread);
      setReadIds((current) => new Set([...current, ...unread]));
    } catch (cause) {
      toast.error(
        `Could not update notifications: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Updates"
        title="Notifications"
        description="A single feed for notices, timetable activities, goals, and other site updates."
      />
      <Panel
        title="All notifications"
        description={`${unreadCount} unread in the notifications currently loaded.`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={unreadOnly ? "outline" : "default"}
              onClick={() => setUnreadOnly(false)}
              aria-pressed={!unreadOnly}
            >
              All
            </Button>
            <Button
              size="sm"
              variant={unreadOnly ? "default" : "outline"}
              onClick={() => setUnreadOnly(true)}
              aria-pressed={unreadOnly}
            >
              Unread
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={!unreadCount}
            onClick={() => void markRead(notifications.map((notification) => notification.id))}
          >
            <CheckCheck />
            Mark visible as read
          </Button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 p-3 text-sm text-destructive"
          >
            <p>Could not load notifications: {error}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadPage(notifications.length, notifications.length === 0)}
            >
              Retry
            </Button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Loading notifications…
          </div>
        ) : error && notifications.length === 0 ? null : visibleNotifications.length ? (
          <ul className="divide-y">
            {visibleNotifications.map((notification) => {
              const isRead = readIds.has(notification.id);
              const canOpen = notification.href !== null && canAccessPath(role, notification.href);
              return (
                <li
                  key={notification.id}
                  className={`flex flex-wrap items-start gap-3 py-4 first:pt-0 ${
                    isRead ? "" : "bg-primary-subtle/30"
                  }`}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary">
                    <Bell className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold">{notification.title}</h2>
                      {!isRead && (
                        <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                          New
                        </span>
                      )}
                    </div>
                    {notification.message && (
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                        {notification.message}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {notification.source_table.replaceAll("_", " ")} ·{" "}
                      {new Date(notification.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {canOpen && notification.href && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void markRead([notification.id]);
                          void navigate({ to: notification.href! });
                        }}
                      >
                        Open
                      </Button>
                    )}
                    {!isRead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void markRead([notification.id])}
                      >
                        Mark read
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-lg border border-dashed py-12 text-center">
            <Bell className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">No notifications to show.</p>
            <p className="mt-1 text-sm text-muted-foreground">New site updates will appear here.</p>
          </div>
        )}

        {hasMore && !unreadOnly && (
          <div className="mt-4 flex justify-center">
            <Button
              variant="outline"
              disabled={loadingMore}
              onClick={() => void loadPage(notifications.length, false)}
            >
              {loadingMore && <LoaderCircle className="animate-spin" />}
              Load more
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
}

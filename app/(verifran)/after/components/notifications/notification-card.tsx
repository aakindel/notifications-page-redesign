import { Bell } from "lucide-react";
import { cn } from "@/utils";
import { notificationButtonBase } from "./notification-button";
import { type Notification } from "./notifications-data";

/* The date heading sits above its card, with the card header's padding and
   type. */
const DateHeading = ({ children }: { children: string }) => {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
      <div className="min-w-0 flex-1">
        <div
          role="heading"
          aria-level={2}
          className="tracking-heading text-card-foreground text-base leading-snug font-semibold"
        >
          {children}
        </div>
      </div>
    </div>
  );
};

const NotificationIcon = ({ unread }: { unread: boolean }) => {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
        unread
          ? "bg-secondary text-brand-green"
          : "bg-muted text-muted-foreground"
      )}
    >
      <Bell className="size-3.5" aria-hidden="true" />
    </span>
  );
};

const NotificationText = ({
  notification: { title, description, unread },
}: {
  notification: Notification;
}) => {
  return (
    <div className="min-w-0 flex-1">
      <p
        className={cn(
          "text-foreground text-sm",
          unread ? "font-semibold" : "font-medium"
        )}
      >
        {title}
      </p>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {description}
      </p>
    </div>
  );
};

/* Ghost Open button: the reference Co-owner pill's light green background
   replaces the underline. */
const OpenButton = ({
  notification: { id },
  onOpen,
}: {
  notification: Notification;
  onOpen: (id: string) => void;
}) => {
  return (
    <div className="flex shrink-0 flex-col items-end gap-1 self-center">
      <a
        href="#"
        data-slot="button"
        className={cn(
          notificationButtonBase,
          "text-brand-green h-8 rounded-full border-transparent px-3 hover:bg-[rgb(from_var(--brand-green)_r_g_b/0.1)]"
        )}
        onClick={() => onOpen(id)}
      >
        Open
      </a>
    </div>
  );
};

export const NotificationCard = ({
  notification,
  onOpen,
}: {
  notification: Notification;
  onOpen: (id: string) => void;
}) => {
  return (
    <section className="flex flex-col">
      <DateHeading>{notification.day}</DateHeading>
      <div
        data-slot="card"
        data-unread={notification.unread}
        className="rounded-card border-border/70 bg-card text-card-foreground shadow-card data-[unread=true]:bg-brand-green/4 flex min-w-0 flex-col border"
      >
        <div data-slot="card-content" className="p-5 sm:p-6">
          <ul className="divide-border-subtle divide-y [&>li:first-child]:pt-0 [&>li:last-child]:pb-0">
            <li className="flex items-start gap-3 py-3">
              <NotificationIcon unread={notification.unread} />
              <NotificationText notification={notification} />
              <OpenButton notification={notification} onOpen={onOpen} />
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
};

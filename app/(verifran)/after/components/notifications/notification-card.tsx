import { Bell } from "lucide-react";
import { cn } from "@/utils";
import { ConditionalRender } from "@/components/conditional-render";
import { notificationButtonBase } from "./notification-button";
import { type Notification } from "./notifications-data";

/* The date heading sits above its card, with the card header's padding and
   type. ml-px matches the card's 1px border, so the date lines up with the
   bell. At 350px and narrower the bell moves below the text, so the heading
   keeps its spacing there. */
const DateHeading = ({ children }: { children: string }) => {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
      <div className="min-w-0 flex-1 min-[351px]:ml-px">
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
        "order-2 flex size-7 shrink-0 items-center justify-center rounded-full min-[351px]:order-0 min-[351px]:mt-0.5",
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
    <div className="order-1 min-w-0 basis-full min-[351px]:order-0 min-[351px]:flex-1 min-[351px]:basis-auto">
      <p
        className={cn(
          "text-foreground mb-1 text-sm min-[351px]:mb-0",
          unread ? "font-semibold" : "font-medium"
        )}
      >
        {/* Bold text and the tint show unread visually; this says it to
            screen readers. */}
        <ConditionalRender condition={unread}>
          <span className="sr-only">Unread: </span>
        </ConditionalRender>
        {title}
      </p>
      {/* The unread tint lowers the muted text's contrast below 4.5:1, so
          unread descriptions go darker. */}
      <p
        className={cn(
          "text-xs leading-relaxed",
          unread ? "text-foreground/65" : "text-muted-foreground"
        )}
      >
        {description}
      </p>
    </div>
  );
};

/* Ghost Open button: the reference Co-owner pill's light green background
   replaces the underline. It marks the notification read rather than going
   anywhere, so it's a button, named after its notification. */
const OpenButton = ({
  notification: { id, title },
  onOpen,
}: {
  notification: Notification;
  onOpen: (id: string) => void;
}) => {
  return (
    <div className="order-3 flex shrink-0 flex-col items-end gap-1 min-[351px]:order-0 min-[351px]:self-center">
      <button
        type="button"
        data-slot="button"
        data-open-id={id}
        aria-label={`Open ${title}`}
        className={cn(
          notificationButtonBase,
          "text-brand-green h-8 rounded-full border-transparent px-3 hover:bg-[rgb(from_var(--brand-green)_r_g_b/0.1)]"
        )}
        onClick={() => onOpen(id)}
      >
        Open
      </button>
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
            {/* At 350px and narrower the text takes the full width and the
                bell and Open wrap to a row beneath it, the bell at the start
                and Open at the end. */}
            <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 min-[351px]:flex-nowrap min-[351px]:items-start min-[351px]:justify-start">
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

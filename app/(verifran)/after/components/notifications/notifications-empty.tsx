import { Megaphone } from "lucide-react";

/* Shown in the Unread filter once everything is read. */
export const NotificationsEmpty = () => {
  return (
    <div
      data-slot="empty"
      className="rounded-card border-border p-card flex min-w-0 flex-1 flex-col items-center justify-center gap-4 border border-dashed text-center sm:p-6"
    >
      <div
        data-slot="empty-header"
        className="flex max-w-prose flex-col items-center gap-1.5 text-center"
      >
        <div
          data-slot="empty-media"
          data-variant="icon"
          className="size-control-lg rounded-control bg-tone-slate-soft text-tone-slate mb-1 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0"
        >
          <Megaphone
            className="size-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </div>
        <div
          data-slot="empty-title"
          role="heading"
          aria-level={3}
          className="text-h4 text-foreground"
        >
          Nothing unread
        </div>
        <div
          data-slot="empty-description"
          className="text-body-sm text-muted-foreground"
        >
          You are caught up. Read notifications stay here, so nothing you have
          already seen is lost.
        </div>
      </div>
    </div>
  );
};

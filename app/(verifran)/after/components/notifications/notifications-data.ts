export type Notification = {
  id: string;
  day: string;
  date: string;
  title: string;
  description: string;
  unread: boolean;
};

export type NotificationFilter = "all" | "unread";

export const notifications: Notification[] = [
  {
    id: "sam",
    day: "September 6",
    date: "Sep 6",
    title: "Sam Vishal scored 91 against your DNA",
    description:
      "Fully verified, $778K liquid capital confirmed, actively looking in Ontario.",
    unread: true,
  },
  {
    id: "dan",
    day: "September 5",
    date: "Sep 5",
    title: "Dan Collins asked to be introduced",
    description: "He has been in your pipeline since August.",
    unread: true,
  },
  {
    id: "grace",
    day: "September 3",
    date: "Sep 3",
    title: "Grace Kimani reached Verified",
    description: "Bank-confirmed capital of $325K.",
    unread: false,
  },
];

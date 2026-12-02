import React from "react";
import {
  Bell,
  Dna,
  Inbox,
  Kanban,
  LayoutDashboard,
  Link2,
  Mail,
  MailQuestionMark,
  PlugZap,
  ScanLine,
  Send,
  Store,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";

// Freeze the reference geometry; the installed Lucide version moved its badge.
const ReferenceContactRound = ({
  size,
  strokeWidth,
}: {
  size: number;
  strokeWidth: number;
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 2v2" />
      <path d="M17.915 22a6 6 0 0 0-12 0" />
      <path d="M8 2v2" />
      <circle cx="12" cy="12" r="4" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
    </svg>
  );
};

export type NavLink = {
  label: string;
  description: string;
  icon: React.ComponentType<{ size: number; strokeWidth: number }>;
};

export type NavGroup = {
  title: string;
  hasQrAction?: boolean;
  links: NavLink[];
};

// The link whose page is showing.
export const ACTIVE_LINK_LABEL = "Notifications";

export const navigation: NavGroup[] = [
  {
    title: "Workspace",
    links: [
      {
        label: "Overview",
        icon: LayoutDashboard,
        description:
          "Your starting page. What needs your attention and how your brand is doing.",
      },
      {
        label: "Franchise DNA",
        icon: Dna,
        description:
          "A short conversation that teaches Verifran about your brand, so we can match you with the right people. You do it once.",
      },
      {
        label: "Team",
        icon: UsersRound,
        description: "Invite colleagues to work in this account with you.",
      },
      {
        label: "Notifications",
        icon: Bell,
        description:
          "Everything Verifran has told you, kept in one place so you can look back.",
      },
      {
        label: "Current franchisees",
        icon: ReferenceContactRound,
        description: "People who already run one of your locations.",
      },
      {
        label: "Integrations",
        icon: PlugZap,
        description:
          "Connect your own CRM, then send a franchisee's details to it when you choose.",
      },
    ],
  },
  {
    title: "Pipeline",
    links: [
      {
        label: "Discover",
        icon: Users,
        description:
          "Search people looking to buy a franchise and see how well each one fits your brand.",
      },
      {
        label: "Scan a franchisee",
        icon: ScanLine,
        description:
          "Scan a franchisee's QR code to open the information in your plan.",
      },
      {
        label: "My Franchisees",
        icon: UserCheck,
        description:
          "The people you have unlocked, invited, or been sent by brokers.",
      },
      {
        label: "Flagged for you",
        icon: Inbox,
        description: "Franchisees a teammate asked you to look at.",
      },
      {
        label: "Enquiries",
        icon: MailQuestionMark,
        description:
          "People who asked to hear from you without taking the full assessment. They have no score.",
      },
      {
        label: "Introductions",
        icon: Send,
        description: "People brokers have sent to your brand.",
      },
      {
        label: "Email",
        icon: Mail,
        description: "Send an email to your own franchisees, as your brand.",
      },
      {
        label: "Pipeline",
        icon: Kanban,
        description:
          "Follow each person from first contact to signing, stage by stage.",
      },
    ],
  },
  {
    title: "Presence",
    hasQrAction: true,
    links: [
      {
        label: "Link & widget",
        icon: Link2,
        description:
          "A link to share and a button for your website, so interested people can start with you.",
      },
      {
        label: "Brand profile",
        icon: Store,
        description: "The public page about your brand that candidates see.",
      },
    ],
  },
];

// G-ventZ social media accounts, shown in the home page footer.
// Placeholders until the handles are registered: fill in `href` (full https URL) and the icon
// becomes a link. An empty `href` renders a dimmed "coming soon" icon, never a dead link.

export type SocialNetwork = "instagram" | "x" | "tiktok" | "linkedin" | "youtube" | "facebook";

export type Social = { network: SocialNetwork; label: string; href: string };

// Instagram and LinkedIn are Hivaprod's accounts, which G-ventZ is published under (owner's
// request, 2026-12-17). The query string Instagram's QR share adds is dropped: the bare profile
// URL is the stable one.
export const SOCIALS: Social[] = [
  { network: "instagram", label: "Instagram", href: "https://www.instagram.com/hivaprodtechnologies" },
  { network: "x", label: "X (Twitter)", href: "" },
  { network: "tiktok", label: "TikTok", href: "" },
  { network: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/hivaprod/" },
  { network: "youtube", label: "YouTube", href: "" },
  { network: "facebook", label: "Facebook", href: "" },
];

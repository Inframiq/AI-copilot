import { SITE_ROOT } from "@/components/marketing/fonts";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className={SITE_ROOT}>{children}</div>;
}

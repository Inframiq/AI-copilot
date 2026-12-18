import type { Metadata } from "next";
import { LandingNav } from "@/components/marketing/LandingNav";
import { Hero } from "@/components/marketing/Hero";
import { Problem } from "@/components/marketing/Problem";
import { ReviewSteps } from "@/components/marketing/ReviewSteps";
import { AtsScore } from "@/components/marketing/AtsScore";
import { Capabilities } from "@/components/marketing/Capabilities";
import { Trust } from "@/components/marketing/Trust";
import { FinalCta } from "@/components/marketing/FinalCta";
import { FromTheBlog } from "@/components/marketing/FromTheBlog";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { MotionPrefs } from "@/components/marketing/MotionPrefs";
import { MobileCta } from "@/components/marketing/MobileCta";

import { COMPANY } from "@/lib/company";
import { PRICING, money } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "AI Resume Builder - Tailor Your Resume to Any Job Description",
  description:
    "Tailor your resume to any job description. KripaX shows where you match, rewords your real experience in the job's language for you to review, and prepares interview questions from the job and your resume. Free to start.",
  alternates: { canonical: "/" },
};

// The name Google prints above the address in its results. It reads this from
// a site's home page alone; without it a subdomain is shown under the parent
// domain's name, "inframiq.com". The address is the last resort it may use.
const WEBSITE = {
  "@type": "WebSite",
  name: "KripaX",
  alternateName: ["KripaX AI Resume Builder", "kripax.inframiq.com"],
  url: "https://kripax.inframiq.com/",
  // Ties the product to its owner, whose own site lists it in return.
  publisher: { "@type": "Organization", name: COMPANY.shortName, legalName: COMPANY.legalName, url: COMPANY.website },
};

// SoftwareApplication structured data — lets Google show a rich result
// (rating/price snippet) for this page instead of a bare blue link.
const APP = {
  "@type": "SoftwareApplication",
  name: "KripaX",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "AI resume builder that tailors your resume to a job description, scores how well it matches the job's keywords, and generates targeted interview prep questions.",
  offers: [
    { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
    // The shown price; GST and the processing fee are added at checkout.
    {
      "@type": "Offer", name: "Premium", price: money(PRICING.inr.base), priceCurrency: "INR",
      priceSpecification: {
        "@type": "PriceSpecification", price: money(PRICING.inr.base), priceCurrency: "INR", valueAddedTaxIncluded: false,
      },
    },
    { "@type": "Offer", name: "Premium", price: money(PRICING.usd.base), priceCurrency: "USD" },
  ],
  url: "https://kripax.inframiq.com",
};

const JSON_LD = { "@context": "https://schema.org", "@graph": [WEBSITE, APP] };

// The search-facing wording lives in the metadata above and the JSON-LD; the
// page itself speaks to the person reading it.
export default function LandingPage() {
  return (
    // overflow-x-clip, not hidden: a hidden overflow would make this the
    // scroll container and break the sticky nav.
    <div data-smooth-scroll className="relative flex min-h-screen flex-col overflow-x-clip">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger -- static, hardcoded JSON-LD, not user input
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />
      <LandingNav />
      <MotionPrefs>
        <main className="flex-1">
          <Hero />
          <Problem />
          <ReviewSteps />
          <AtsScore />
          <Capabilities />
          <Trust />
          <FromTheBlog />
          <FinalCta />
        </main>
      </MotionPrefs>
      <LandingFooter />
      <MobileCta />
    </div>
  );
}

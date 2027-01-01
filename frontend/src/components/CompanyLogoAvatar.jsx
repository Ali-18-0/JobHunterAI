import React, { useEffect, useMemo, useState } from "react";

const COMPANY_PALETTES = [
  "bg-indigo-50 text-indigo-700 border-indigo-200",
  "bg-sky-50 text-sky-700 border-sky-200",
  "bg-emerald-50 text-emerald-700 border-emerald-200",
  "bg-violet-50 text-violet-700 border-violet-200",
  "bg-rose-50 text-rose-700 border-rose-200",
  "bg-amber-50 text-amber-800 border-amber-200",
  "bg-teal-50 text-teal-700 border-teal-200",
];

const AGGREGATOR_DOMAINS = new Set([
  "linkedin.com",
  "indeed.com",
  "glassdoor.com",
  "glassdoor.co.uk",
  "rozee.pk",
  "mustakbil.com",
  "remotive.com",
  "arbeitnow.com",
  "greenhouse.io",
  "boards.greenhouse.io",
  "lever.co",
  "jobs.lever.co",
  "workable.com",
  "apply.workable.com",
  "ashbyhq.com",
  "smartrecruiters.com",
  "myworkdayjobs.com",
  "bamboohr.com",
  "ziprecruiter.com",
  "monster.com",
  "simplyhired.com",
  "jooble.org",
  "bayt.com",
  "gulftalent.com",
  "naukri.com",
  "indeed.pk",
  "google.com",
  "bit.ly",
  "t.co",
  "tinyurl.com",
]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "aol.com",
]);

const COMPANY_NOISE_WORDS = new Set([
  "pvt",
  "ltd",
  "limited",
  "inc",
  "llc",
  "corp",
  "corporation",
  "co",
  "company",
  "private",
  "the",
  "of",
  "and",
  "&",
]);

export function getCompanyInitials(company) {
  const raw = String(company || "").trim();
  if (!raw) return "CO";

  const words = raw
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "CO";

  const meaningful = words.filter((w) => !COMPANY_NOISE_WORDS.has(w.toLowerCase()));
  const useWords = meaningful.length >= 2 ? meaningful : words;
  if (useWords.length >= 2) {
    return (useWords[0][0] + useWords[1][0]).toUpperCase();
  }

  const single = useWords[0];
  const camelParts = single.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(" ").filter(Boolean);
  if (camelParts.length >= 2) {
    return (camelParts[0][0] + camelParts[1][0]).toUpperCase();
  }

  const suffixMatch = single.match(
    /^([A-Za-z]{2,}?)(fly|labs?|tech|soft|ware|hub|box|dev|app|bit|sys|net|pay|cloud|sync|works|mind|byte|code|data|flow|link|wave|grid|nest|craft|forge|core|base|ify)$/i
  );
  if (suffixMatch && suffixMatch[1] && suffixMatch[2]) {
    return (suffixMatch[1][0] + suffixMatch[2][0]).toUpperCase();
  }

  return single.slice(0, 2).toUpperCase() || "CO";
}

function getCompanyTone(company) {
  const str = String(company || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % COMPANY_PALETTES.length;
  }
  return COMPANY_PALETTES[Math.abs(hash) % COMPANY_PALETTES.length];
}

function extractRootDomain(urlStr) {
  const raw = String(urlStr || "").trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return "";
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || !host.includes(".")) return "";
    const parts = host.split(".");
    const baseDomain = parts.length >= 2 ? parts.slice(-2).join(".") : host;
    if (AGGREGATOR_DOMAINS.has(host) || AGGREGATOR_DOMAINS.has(baseDomain)) {
      return "";
    }
    const cleanHost = host.replace(/^(careers|jobs|apply|hiring|talent|work|join)\./, "");
    return cleanHost || baseDomain;
  } catch {
    return "";
  }
}

function extractEmailDomain(job) {
  const url = String(job?.apply_url || "").trim();
  const desc = String(job?.description || "");
  const mMailto = url.match(/^mailto:[^@\s]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
  const mDesc = desc.match(/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
  const dom = (mMailto?.[1] || mDesc?.[1] || "").toLowerCase().replace(/^www\./, "");
  if (!dom || FREE_EMAIL_DOMAINS.has(dom) || AGGREGATOR_DOMAINS.has(dom)) return "";
  return dom;
}

function inferCompanyDomains(company) {
  const clean = String(company || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  if (!clean) return [];
  const words = clean.split(/\s+/).filter((w) => w && !COMPANY_NOISE_WORDS.has(w));
  if (!words.length) return [];
  const slug = words.join("");
  const domains = [];
  if (slug.length >= 3 && slug.length <= 28) domains.push(`${slug}.com`);
  if (words.length >= 2 && words[0].length >= 4) {
    const firstOnly = `${words[0]}.com`;
    if (!domains.includes(firstOnly)) domains.push(firstOnly);
  }
  return domains;
}

function getCompanyLogoCandidates(job) {
  const urls = [];
  const addUnique = (u) => {
    const clean = String(u || "").trim();
    if (clean && /^https?:\/\//i.test(clean) && !urls.includes(clean)) {
      urls.push(clean);
    }
  };

  addUnique(job?.company_logo);
  addUnique(job?.logo_url);
  addUnique(job?.employer_logo);

  const domains = [];
  const addDom = (d) => {
    if (d && !domains.includes(d)) domains.push(d);
  };
  addDom(extractRootDomain(job?.company_website));
  addDom(extractRootDomain(job?.employer_website));
  addDom(extractRootDomain(job?.company_url));
  addDom(extractRootDomain(job?.apply_url || job?.url));
  addDom(extractEmailDomain(job));

  if (domains.length === 0) {
    inferCompanyDomains(job?.company).forEach(addDom);
  }

  for (const dom of domains.slice(0, 2)) {
    addUnique(`https://logo.clearbit.com/${dom}`);
    addUnique(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`);
  }
  return urls;
}

export default function CompanyLogoAvatar({ job, size = "md" }) {
  const candidates = useMemo(() => getCompanyLogoCandidates(job), [job]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [job?.id, job?.company, job?.company_logo, job?.logo_url, job?.employer_logo]);

  const sizeClasses =
    size === "sm"
      ? "w-10 h-10 rounded-xl text-xs"
      : size === "lg"
      ? "w-12 h-12 sm:w-14 sm:h-14 rounded-2xl text-base"
      : "w-11 h-11 rounded-xl text-sm";

  const currentUrl = candidates[idx];
  const initials = getCompanyInitials(job?.company);
  const tone = getCompanyTone(job?.company);

  if (currentUrl) {
    const isGoogleFavicon = currentUrl.includes("google.com/s2/favicons");
    return (
      <div
        className={`jh-logo-surface ${sizeClasses} border border-slate-200/90 bg-white flex items-center justify-center shrink-0 overflow-hidden p-1.5 shadow-2xs`}
      >
        <img
          src={currentUrl}
          alt={`${job?.company || "Company"} logo`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
          onError={() => setIdx((prev) => prev + 1)}
          onLoad={(e) => {
            const w = e.currentTarget.naturalWidth || 0;
            const h = e.currentTarget.naturalHeight || 0;
            if (w === 0 || h === 0 || (isGoogleFavicon && w <= 16 && h <= 16)) {
              setIdx((prev) => prev + 1);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} border font-black flex items-center justify-center shrink-0 select-none ${tone}`}
      aria-label={`${job?.company || "Company"} initials`}
    >
      {initials}
    </div>
  );
}

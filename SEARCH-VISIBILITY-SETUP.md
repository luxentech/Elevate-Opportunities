# Search Visibility Setup Guide — وصلة | Wasla (`https://waslaa.vercel.app`)

> **Important:** No Google Search Console or Bing Webmaster accounts were created and no external credentials were touched. This guide provides ready-to-paste verification instructions and files whenever Yasen is ready to verify ownership.

---

## 1. Google Search Console (GSC) Verification & Indexing

### Option A — HTML Meta Tag (Fastest, Slot Already Prepared)
1. Open [Google Search Console](https://search.google.com/search-console/welcome) with the official Wasla Google account (`official.waslaa@gmail.com`).
2. Choose **URL prefix** -> enter `https://waslaa.vercel.app/`.
3. Select **HTML tag** verification and copy the `content="..."` token.
4. In [`index.html`](index.html), uncomment line 20 and paste your token:
   ```html
   <meta name="google-site-verification" content="YOUR_GOOGLE_VERIFICATION_TOKEN" />
   ```
5. Commit/push as `Yasen-A7med`, redeploy to Vercel, and click **Verify** in GSC.

### Option B — HTML File Upload
1. Download the `google<token>.html` file from GSC.
2. Place it directly in the repo root (`C:\Users\ya377\.gemini\antigravity\scratch\Elevate-Opportunities\google<token>.html`), deploy, and verify `https://waslaa.vercel.app/google<token>.html` returns `200 OK`.

### Post-Verification Steps in GSC
1. **Submit Sitemap:** Go to **Sitemaps** -> enter `sitemap.xml` (full URL: `https://waslaa.vercel.app/sitemap.xml`) -> Submit.
2. **Inspect & Request Indexing:** Use **URL Inspection** on:
   - `https://waslaa.vercel.app/`
   - `https://waslaa.vercel.app/about`
   - `https://waslaa.vercel.app/?category=scholarships`
   - `https://waslaa.vercel.app/?category=jobs`
   - `https://waslaa.vercel.app/?category=competitions`
3. **Validate Structured Data:** Run [Google Rich Results Test](https://search.google.com/test/rich-results?url=https://waslaa.vercel.app/) to confirm `EducationalOrganization`, `WebSite`, `ItemList`, and `FAQPage` schemas parse with 0 errors.

---

## 2. Bing Webmaster Tools & IndexNow Setup

### Option A — Instant Import from Google Search Console (Recommended)
1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters) -> **Import from Google Search Console** (zero extra files needed once GSC is verified).

### Option B — `BingSiteAuth.xml` File or Meta Tag
1. Copy [`BingSiteAuth.xml.template`](BingSiteAuth.xml.template) to `BingSiteAuth.xml`, replace `YOUR_BING_VERIFICATION_CODE_HERE` with Bing's 32-character hex token, and deploy so `https://waslaa.vercel.app/BingSiteAuth.xml` returns `200 OK`.
2. **OR** uncomment `<meta name="msvalidate.01" content="YOUR_BING_VERIFICATION_TOKEN" />` in [`index.html`](index.html).
3. Submit `https://waslaa.vercel.app/sitemap.xml` inside Bing Webmaster Tools.

---

## 3. GEO & Regional Authority Checklist (Post-Lockdown Launch)
1. **Unlock & Seed Real Opportunities:** As soon as opportunities are added and the 3-day lockdown opens (`Sat 12 Dec 2026 23:49:57 Cairo`), request re-indexing in GSC so Googlebot & AI bots index real listings instead of the maintenance screen.
2. **Verify AI Crawler Access:** Confirm `https://waslaa.vercel.app/llms.txt`, `https://waslaa.vercel.app/llms-full.txt`, and `https://waslaa.vercel.app/robots.txt` return `200 OK`.
3. **High-Signal Local Backlinks (Egypt & MENA):**
   - Link `https://waslaa.vercel.app/` from Yasen's personal Linktree, GitHub profile (`Yasen-A7med`), LinkedIn, Facebook Creator Page (`Yashoo`), and partner profiles (e.g., Eventology).
   - Submit to startup/student directories and university career communities once live opportunities are populated.

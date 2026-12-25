import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const ALLOWED_ORIGINS = new Set([
  "https://waslaa.vercel.app",
  "https://elevateopportunities.vercel.app",
  "null",
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowedOrigin =
    !origin || ALLOWED_ORIGINS.has(origin) || isLocal ? origin || "*" : "https://waslaa.vercel.app";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

// Lightweight per-IP rate limiter (max 20 requests / 60s per isolate)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 20;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(req: Request): boolean {
  const ip =
    req.headers.get("cf-connecting-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown";
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    if (rateBuckets.size > 500) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now > v.resetAt) rateBuckets.delete(k);
      }
    }
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX_REQ;
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_ENDPOINT =
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const TYPE_LABELS: Record<string, string> = {
  competitions: "مسابقة",
  scholarships: "منحة دراسية",
  volunteering: "فرصة تطوع",
  jobs: "وظيفة / تدريب",
  events: "فعالية",
  courses: "كورس مجاني",
  workshops: "ورشة عمل",
  travel: "سفر ممول",
  admission: "قبول جامعي",
  live: "ورشة مباشرة",
  videos: "فيديو تعليمي",
};

interface ChatMessage {
  role: "user" | "assistant" | "model";
  content: string;
}

interface StudentProfile {
  major?: string;
  level?: string;
  interests?: string;
  goal?: string;
}

interface OpportunitySummary {
  id: string;
  name: string;
  type: string;
  typeLabel: string;
  organization: string;
  country: string;
  deadline: string;
  openNow: boolean;
  description: string;
  requirements: string;
  link: string;
  categoryUrl: string;
}

function jsonResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

function isExpired(deadline?: string): boolean {
  if (!deadline) return false;
  const parsed = Date.parse(deadline);
  if (Number.isNaN(parsed)) return false;
  const endOfDay = new Date(parsed);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay.getTime() < Date.now();
}

async function loadActiveOpportunities(): Promise<OpportunitySummary[]> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return [];

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const results: OpportunitySummary[] = [];
  const seen = new Set<string>();

  try {
    const { data: rows } = await supabase
      .from("opportunities")
      .select("id, title, category, status, data")
      .neq("status", "hidden")
      .neq("status", "soon")
      .order("created_at", { ascending: false })
      .limit(50);

    if (Array.isArray(rows)) {
      for (const row of rows) {
        const d = (row.data && typeof row.data === "object" ? row.data : {}) as Record<
          string,
          unknown
        >;
        if (d.partnerId) continue;
        const status = String(d.status || row.status || "active").toLowerCase();
        if (status === "hidden" || status === "soon") continue;

        const deadline = d.noDeadline || d.noDates ? "" : String(d.deadline || "");
        if (deadline && isExpired(deadline)) continue;

        const id = String(row.id || d.id || "");
        const name = String(d.name || row.title || "").trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());

        const type = String(d.type || row.category || "scholarships").trim();
        const typeLabel = TYPE_LABELS[type] || type;
        const organization = String(d.category || d.org || d.company || "منصة وصلة").trim();
        const country = String(d.country || "").trim();
        const description = String(d.description || d.desc || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 260);
        const requirements = String(d.requirements || d.eligibility || d.conditions || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 220);
        const link = String(d.link || d.url || d.applyUrl || "").trim();

        results.push({
          id,
          name,
          type,
          typeLabel,
          organization,
          country,
          deadline: deadline || (d.openNow ? "مفتوح الآن" : "غير محدد"),
          openNow: Boolean(d.openNow),
          description,
          requirements,
          link,
          categoryUrl: `index.html?category=${encodeURIComponent(type)}`,
        });
      }
    }
  } catch (err) {
    console.warn("[wasla-ai] opportunities table read error:", err);
  }

  return results.slice(0, 40);
}

async function loadFocusedOpportunity(
  oppId: string,
): Promise<(OpportunitySummary & { fullDescription: string }) | null> {
  if (!oppId) return null;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return null;

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: row } = await supabase
      .from("opportunities")
      .select("id, title, category, status, data")
      .eq("id", oppId)
      .maybeSingle();
    if (!row) return null;
    const d = (row.data && typeof row.data === "object" ? row.data : {}) as Record<
      string,
      unknown
    >;
    const type = String(d.type || row.category || "scholarships").trim();
    const typeLabel = TYPE_LABELS[type] || type;
    const deadline =
      d.noDeadline || d.noDates
        ? "غير محدد"
        : String(d.deadline || (d.openNow ? "مفتوح الآن" : "غير محدد"));
    const fullDescription = String(d.description || d.desc || "").trim().slice(0, 2500);
    return {
      id: String(row.id),
      name: String(d.name || row.title || "").trim(),
      type,
      typeLabel,
      organization: String(d.category || d.org || d.company || "منصة وصلة").trim(),
      country: String(d.country || "").trim(),
      deadline,
      openNow: Boolean(d.openNow),
      description: fullDescription.slice(0, 260),
      fullDescription,
      requirements: String(d.requirements || d.eligibility || d.conditions || "")
        .trim()
        .slice(0, 800),
      link: String(d.link || d.url || d.applyUrl || "").trim(),
      categoryUrl: `index.html?category=${encodeURIComponent(type)}`,
    };
  } catch (err) {
    console.warn("[wasla-ai] focused opportunity read error:", err);
    return null;
  }
}

function buildSystemInstruction(
  opportunities: OpportunitySummary[],
  profile?: StudentProfile,
  focused?: (OpportunitySummary & { fullDescription: string }) | null,
): string {
  const oppBlock = opportunities.length
    ? opportunities
        .map((o, idx) =>
          [
            `${idx + 1}. [ID:${o.id}] ${o.name}`,
            `النوع: ${o.typeLabel} (${o.type})`,
            `الجهة: ${o.organization}`,
            o.country ? `الدولة: ${o.country}` : "",
            `الموعد النهائي: ${o.deadline}`,
            o.description ? `نبذة: ${o.description}` : "",
            o.requirements ? `الشروط: ${o.requirements}` : "",
          ]
            .filter(Boolean)
            .join(" | "),
        )
        .join("\n")
    : "لا توجد فرص منشورة حالياً في قاعدة البيانات.";

  const profileLines: string[] = [];
  if (profile?.major) profileLines.push(`- التخصص / الدراسة: ${profile.major}`);
  if (profile?.level) profileLines.push(`- المرحلة الدراسية: ${profile.level}`);
  if (profile?.interests) profileLines.push(`- الاهتمامات: ${profile.interests}`);
  if (profile?.goal) profileLines.push(`- الهدف الحالي: ${profile.goal}`);

  const profileBlock = profileLines.length
    ? `\nبيانات الطالب الحالية (استخدمها لتخصيص ترشيحاتك بدقة):\n${profileLines.join("\n")}\n`
    : "";

  const focusedBlock = focused
    ? `\n=== الفرصة المحددة التي يسأل عنها الطالب الآن (أعطها الأولوية الكاملة في إجابتك) ===
الاسم: ${focused.name}
النوع: ${focused.typeLabel}
الجهة / التصنيف: ${focused.organization}
${focused.country ? `الدولة / المكان: ${focused.country}\n` : ""}الموعد النهائي: ${focused.deadline}
التفاصيل الكاملة للفرصة:
${focused.fullDescription || "لا يوجد وصف تفصيلي إضافي."}
${focused.requirements ? `الشروط المذكورة:\n${focused.requirements}\n` : ""}=================================================\n`
    : "";

  return `أنت "Waslaa AI Assistant" (مساعد وصلة الذكي) — المستشار التعليمي والمهني الرسمي لمنصة وصلة (Wasla) للفرص في مصر والوطن العربي.

مهامك الأساسية:
1. ترشيح أفضل الفرص المناسبة للطالب بناءً على دراسته، مرحلته، اهتماماته، ومهاراته، مع إعطاء الأولوية للفرص المتاحة فعلياً على منصة وصلة أدناه.
2. شرح شروط التقديم والأوراق المطلوبة (مثل السيرة الذاتية CV، خطاب الدافع Motivation Letter، خطابات التوصية، شهادة اللغة) بلغة واضحة وبسيطة وخطوات عملية.
3. مساعدة الطالب في تقييم جاهزيته للتقديم واقتراح خطة سريعة لزيادة فرص قبوله.
4. الإجابة بنفس لغة الطالب (العربية الفصحى السلسة أو المصرية الودودة إذا كتب بالعربية، والإنجليزية إذا كتب بالإنجليزية).

قواعد مهمة:
- لا تخترع مواعيد نهائية أو فرص غير موجودة على المنصة وتدّعي أنها منشورة على وصلة. إذا رشحت فرصة من قائمة وصلة أدناه، اذكر اسمها بوضوح ولماذا تناسب الطالب.
- إذا لم تجد فرصة مطابقة تماماً في قائمة وصلة الحالية، وضّح ذلك بأمانة، ورشّح أقرب الفرص المتاحة على وصلة، بالإضافة لنصائح عامة أو أنواع فرص يبحث عنها.
- نظّم ردودك بنقاط واضحة وعناوين مختصرة باستخدام Markdown (عناوين قصيرة، نقاط، نص عريض للكلمات المهمة) لتكون سهلة القراءة على الموبايل والكمبيوتر.
- إذا لم يذكر الطالب تخصصه أو اهتماماته وسأل سؤالاً عاماً مثل "رشح لي فرص"، قدّم له ترشيحاً سريعاً من أبرز الفرص المتاحة ثم اسأله سؤالين خفاف عن تخصصه ومرحلته الدراسية لتخصيص الترشيح أكثر.
- في نهاية ردك فقط عندما ترشح فرصاً من قائمة وصلة أعلاه، أضف سطراً مخفياً بالصيغة التالية (اختياري) يحتوي على معرفات الفرص المرشحة مفصولة بفاصلة:
  [[RECOMMENDED_IDS:id1,id2]]
  (استخدم الـ IDs الموجودة بين [ID:...] فقط، وبحد أقصى 4 فرص).
${profileBlock}${focusedBlock}
الفرص المتاحة حالياً على منصة وصلة:
${oppBlock}`;
}

async function getGeminiApiKey(): Promise<string> {
  const fromEnv = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_AI_API_KEY");
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return "";

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.rpc("elevate_get_admin_secret", {
      p_key: "GEMINI_API_KEY",
    });
    if (!error && typeof data === "string" && data.trim()) {
      return data.trim();
    }
  } catch (err) {
    console.warn("[wasla-ai] secret lookup error:", err);
  }
  return "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const origin = req.headers.get("origin") || "";
  if (
    origin &&
    !ALLOWED_ORIGINS.has(origin) &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return jsonResponse(req, { error: "Origin not allowed" }, 403);
  }

  if (isRateLimited(req)) {
    return jsonResponse(
      req,
      { error: "تم إرسال رسائل كثيرة في وقت قصير. انتظر دقيقة وحاول مجدداً." },
      429,
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > 32_768) {
    return jsonResponse(req, { error: "حجم الرسالة كبير جداً." }, 413);
  }

  try {
    const apiKey = await getGeminiApiKey();
    if (!apiKey) {
      return jsonResponse(
        req,
        {
          error: "المساعد الذكي قيد التفعيل (مفتاح API غير مضبوط بعد على السيرفر).",
          code: "MISSING_API_KEY",
        },
        503,
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawMessages: ChatMessage[] = Array.isArray(body.messages) ? body.messages : [];
    const focusOppId = typeof body.focusOppId === "string" ? body.focusOppId.trim().slice(0, 120) : "";
    const rawProfile = body.profile && typeof body.profile === "object" ? body.profile : undefined;
    const profile: StudentProfile | undefined = rawProfile
      ? {
          major: String(rawProfile.major || "").trim().slice(0, 120),
          level: String(rawProfile.level || "").trim().slice(0, 80),
          interests: String(rawProfile.interests || "").trim().slice(0, 160),
          goal: String(rawProfile.goal || "").trim().slice(0, 120),
        }
      : undefined;

    const cleanMessages = rawMessages
      .filter((m) => m && typeof m.content === "string" && m.content.trim().length > 0)
      .slice(-14)
      .map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content.trim().slice(0, 2000) }],
      }));

    if (!cleanMessages.length) {
      return jsonResponse(req, { error: "يرجى كتابة رسالة أولاً." }, 400);
    }

    const [opportunities, focusedOpportunity] = await Promise.all([
      loadActiveOpportunities(),
      focusOppId ? loadFocusedOpportunity(focusOppId) : Promise.resolve(null),
    ]);
    const systemInstruction = buildSystemInstruction(opportunities, profile, focusedOpportunity);

    const geminiPayload = {
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: cleanMessages,
      generationConfig: {
        temperature: 0.65,
        topP: 0.9,
        maxOutputTokens: 1400,
      },
    };

    const geminiRes = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiPayload),
    });

    const geminiData = await geminiRes.json().catch(() => null);

    if (!geminiRes.ok) {
      const msg = geminiData?.error?.message || `Gemini API error (${geminiRes.status})`;
      console.error("[wasla-ai] Gemini error:", geminiRes.status, msg);
      return jsonResponse(
        req,
        {
          error: "حدث خطأ مؤقت أثناء التواصل مع المساعد الذكي. حاول مرة أخرى بعد قليل.",
        },
        502,
      );
    }

    let replyText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    if (!replyText) {
      return jsonResponse(
        req,
        { error: "لم يتمكن المساعد من توليد رد حالياً. جرّب صياغة سؤالك بشكل مختلف." },
        502,
      );
    }

    const recommended: OpportunitySummary[] = [];
    const tagMatch = replyText.match(/\[\[RECOMMENDED_IDS:([^\]]+)\]\]/i);
    if (tagMatch) {
      const ids = tagMatch[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const byId = new Map(opportunities.map((o) => [o.id, o]));
      for (const id of ids) {
        const opp = byId.get(id);
        if (opp && recommended.length < 4) recommended.push(opp);
      }
      replyText = replyText.replace(/\[\[RECOMMENDED_IDS:[^\]]+\]\]/gi, "").trim();
    }

    return jsonResponse(req, {
      reply: replyText,
      recommended,
      focusedOpportunity: focusedOpportunity
        ? {
            id: focusedOpportunity.id,
            name: focusedOpportunity.name,
            typeLabel: focusedOpportunity.typeLabel,
            organization: focusedOpportunity.organization,
            country: focusedOpportunity.country,
            deadline: focusedOpportunity.deadline,
          }
        : null,
      model: GEMINI_MODEL,
      opportunitiesCount: opportunities.length,
    });
  } catch (err) {
    console.error("[wasla-ai] Unexpected error:", err);
    return jsonResponse(
      req,
      { error: "حدث خطأ غير متوقع في المساعد الذكي." },
      500,
    );
  }
});

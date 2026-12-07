// بناء الموقع: يدمج ملفات المحتوى مع القالب وينتج dist/ الجاهز للنشر.
// ينتج صفحتين مستقلتين: العربية في / والإنجليزية في /en/.
// بلا أي اعتماديات — يكفي Node.
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, rmSync } from "node:fs";

const at = p => new URL(p, import.meta.url);
const ORIGIN = "https://yazanmelhem.com";

const read = (p, what, fallback) => {
  if (fallback !== undefined && !existsSync(at(p))) return fallback;
  try {
    return JSON.parse(readFileSync(at(p), "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") throw new Error(`ملف ${what} غير موجود: ${p} — تأكد أنه موجود في مجلد content/.`);
    throw new Error(`خطأ في قراءة ${p} (${what}): ${err.message}\nغالبًا فاصلة أو قوس ناقص. تراجَع عن آخر تعديل في GitHub.`);
  }
};

const site     = read("./content/site.json",     "نصوص الصفحة");
const videos   = read("./content/videos.json",   "الأعمال المرئية");
const writing  = read("./content/writing.json",  "المواد المكتوبة");
const archive  = read("./content/archive.json",  "الأرشيف");
const services = read("./content/services.json", "الخدمات", []);
const others   = read("./content/others.json",   "أعمال لجهات أخرى", []);
const field    = read("./content/field.json",    "صور من الميدان", []);

// تهريب الحروف الخاصة حتى لا يكسر عنوانٌ فيه < أو & بنية الصفحة
const e = s => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// معرّف يوتيوب من رابط كامل أو من المعرّف وحده
const ytid = raw => {
  raw = String(raw || "").trim();
  const m = raw.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : raw;
};

// معرّف ملف Google Drive إن كان الرابط منه
const driveId = raw => {
  const m = String(raw || "").match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : "";
};

// مسار الصورة كما تكتبه لوحة التحرير، مهما كان شكله
const img = v => {
  const raw = String(v ?? "").trim();
  if (!raw) return "";
  if (/^https?:\/\//.test(raw) || raw.startsWith("/")) return raw;
  return "/" + raw.replace(/^\.?\//, "");
};

// صور المواقع الأخرى تُطلب بلا مُحيل: حبر يحجب صور JPG حين يأتي الطلب من موقع آخر
const rp = u => /^https?:\/\//.test(u) ? ' referrerpolicy="no-referrer"' : "";

const PLAY = '<span class="play" aria-hidden="true"></span>';

if (!existsSync(at("./src/template.html"))) throw new Error("القالب src/template.html غير موجود.");
const template = readFileSync(at("./src/template.html"), "utf8");
const faces = existsSync(at("./public/fonts/faces.css")) ? readFileSync(at("./public/fonts/faces.css"), "utf8") : "";

const GOOGLE_FONTS = {
  "Noto Kufi Arabic": "Noto+Kufi+Arabic:wght@400;600;700",
  "Cairo":            "Cairo:wght@400;600;700",
  "Tajawal":          "Tajawal:wght@400;500;700",
};

function render(lang) {
  const ar = lang === "ar";
  // نص بلغة الصفحة فقط
  const bi = (a, b) => e(ar ? a : (b || a));

  // ───────── غلاف فيلم قابل للتشغيل ─────────
  const cover = (v, big, opts = {}) => {
    const playLabel = opts.isTeaser
      ? bi("تشغيل إعلان الفيلم: " + v.ar, "Play trailer: " + (v.en || v.ar))
      : bi("تشغيل: " + v.ar, "Play: " + (v.en || v.ar));
    const label = `<span class="sr">${playLabel}</span>`;
    const badge = opts.badge ? `<span class="vbadge">${e(opts.badge)}</span>` : "";
    const dur = v.d ? `<span class="dur">${e(v.d)}</span>` : "";
    const did = driveId(v.id || v.url);
    if (did) {
      const c = img(v.cover);
      const pic = `<img src="${e(c || `https://drive.google.com/thumbnail?id=${did}&sz=w1600`)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`;
      return `<button class="cover${c ? "" : " drive-slate"}" type="button" data-src="https://drive.google.com/file/d/${e(did)}/preview" data-title="${bi(v.ar, v.en)}">${pic}${badge}${PLAY}${dur}${label}</button>`;
    }
    const id = ytid(v.id || v.url);
    const c = img(v.cover);
    const pic = c
      ? `<img src="${e(c)}" alt=""${rp(c)} loading="lazy" decoding="async">`
      : `<img src="https://i.ytimg.com/vi/${e(id)}/${big ? "maxresdefault" : "hqdefault"}.jpg" alt="" loading="lazy" decoding="async"${big ? ` onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${e(id)}/hqdefault.jpg'"` : ""}>`;
    return `<button class="cover" type="button" data-id="${e(id)}" data-title="${bi(v.ar, v.en)}">${pic}${badge}${PLAY}${dur}${label}</button>`;
  };

  const meta = v => `${bi(v.kAr, v.kEn)} · ${bi("حبر", "7iber")}${v.y ? ` · ${e(v.y)}` : ""}`;

  // ───────── الأفلام: الأول بارز، ثم شبكة ─────────
  const [first, ...rest] = videos;
  const FEATURED = first ? `
<div class="feat">
  ${cover(first, true)}
  <div class="feat-text">
    <p class="kind">${meta(first)}</p>
    <h4>${bi(first.ar, first.en)}</h4>
    ${first.noteAr ? `<p class="note">${bi(first.noteAr, first.noteEn)}</p>` : ""}
  </div>
</div>` : "";

  const SHOWN = 6;
  const FILMS = rest.map((v, i) => `
<article class="film${i >= SHOWN ? " extra" : ""}">
  ${cover(v)}
  <h4>${bi(v.ar, v.en)}</h4>
  <p class="meta">${meta(v)}</p>
</article>`).join("");

  const FILMS_MORE = rest.length > SHOWN
    ? `<div class="more"><button type="button" class="btn ghost" id="filmsmore">${bi(`كل الأعمال المرئية (${videos.length})`, `All video work (${videos.length})`)}</button></div>` : "";

  // ───────── الصحافة المكتوبة ─────────
  const WRITING = writing.map(w => {
    const t = img(w.image);
    return `
<a class="witem" href="${e(w.u)}" target="_blank" rel="noopener">
  ${t ? `<img src="${e(t)}" alt=""${rp(t)} loading="lazy" decoding="async">` : `<span class="ph"></span>`}
  <span class="wtext">
    <span class="wtitle">${bi(w.ar, w.en)}</span>
    <span class="wsrc"><b>${bi(w.srcAr || "حبر", w.srcEn || "7iber")}</b> · ${bi(w.kAr, w.kEn)}${w.y ? `<span class="wy-inline"> · ${e(w.y)}</span>` : ""}</span>
  </span>
  <span class="wy">${e(w.y)} <span aria-hidden="true">↗</span></span>
</a>`;
  }).join("");

  // ───────── بودكاست وتلفزيون ─────────
  const OTHERS = others.map(o => `
<article class="ocard">
  <p class="out">${bi(o.outAr, o.outEn)} · ${e(o.y)}</p>
  <h4>${bi(o.ar, o.en)}</h4>
  <p>${bi(o.bodyAr, o.bodyEn)}</p>
  ${String(o.u || "").trim() ? `<a href="${e(o.u)}" target="_blank" rel="noopener">${bi(o.linkAr || "رابط", o.linkEn || "Link")} <span aria-hidden="true">↗</span></a>` : ""}
</article>`).join("");

  // ───────── الأرشيف: بحث وتصفية وعرض مبدئي مختصر ─────────
  const ARCH_SHOWN = 10;
  const isVidUrl = u => /\/video\/|youtube\.com|youtu\.be|vimeo\.com/i.test(String(u || ""));
  const total = archive.reduce((a, g) => a + g.items.length, 0);
  const ARCH_FILTERS = `<button type="button" data-g="all" aria-pressed="true">${bi("الكل", "All")} <i>${total}</i></button>` +
    archive.map((g, gi) => `<button type="button" data-g="${gi}" aria-pressed="false">${bi(g.ar, g.en)} <i>${g.items.length}</i></button>`).join("");
  const sortedArch = archive.flatMap((g, gi) => g.items.map(i => ({ ...i, gi })))
    .sort((a, b) => (b.y || 0) - (a.y || 0));
  const ARCH_ITEMS = sortedArch.map((i, idx) => {
    const kind = isVidUrl(i.u) ? bi("فيديو", "Video") : bi("مقال", "Article");
    const cls = idx >= ARCH_SHOWN ? ` class="aextra"` : "";
    return `<a href="${e(i.u)}" target="_blank" rel="noopener"${cls} data-g="${i.gi}" data-q="${e((i.ar + " " + i.en + " " + kind).toLowerCase())}"><span class="y">${e(i.y)}</span><span class="atitle">${bi(i.ar, i.en)}</span><span class="akind">${kind}</span></a>`;
  }).join("");
  const ARCH_MORE = sortedArch.length > ARCH_SHOWN
    ? `<div class="more archmore" id="archmorewrap"><button type="button" class="btn ghost" id="archmore">${bi(`عرض كامل الأرشيف (${total})`, `Show full archive (${total})`)}</button></div>` : "";

  // ───────── الخدمات (داخل النبذة) ─────────
  const SERVICES = services.map(s => `
<article class="svc">
  <h4>${bi(s.ar, s.en)}</h4>
  <p>${bi(s.bodyAr, s.bodyEn)}</p>
  ${(s.credits || []).map(c => `<p class="proof">${bi(c.ar, c.en)}</p>`).join("")}
</article>`).join("");

  // ───────── من الميدان ─────────
  const FIELD = field.filter(f => img(f.image)).map(f => `
<figure><img src="${e(img(f.image))}" alt="${bi(f.ar, f.en)}"${rp(img(f.image))} loading="lazy" decoding="async"><figcaption>${bi(f.ar, f.en)}</figcaption></figure>`).join("");
  const FIELD_SECTION = FIELD ? `
<section id="field" class="field"><div class="wrap">
  <h2>${bi("من الميدان", "From the field")}</h2>
  <div class="strip">${FIELD}</div>
</div></section>` : "";

  // ───────── جهات عمل معها ─────────
  const cAr = site.clientsAr || [], cEn = site.clientsEn || [];
  const CLIENTS = cAr.length ? `<p class="clients"><span>${bi("عمل مع", "Has worked with")}</span> ${cAr.map((c, i) => bi(c, cEn[i])).join(bi("، ", ", "))}</p>` : "";

  // ───────── مشروع قيد الإنتاج (يظهر فقط حين يُملأ عنوانه) ─────────
  const pr = site.project || {};
  let PROJECT = "";
  if (String(pr.titleAr || "").trim()) {
    const tr = String(pr.trailer || "").trim();
    const pimg = img(pr.image);
    const extLink = tr
      ? `<p class="pext"><a href="${e(tr)}" target="_blank" rel="noopener">${bi("فتح إعلان الفيلم في نافذة مستقلة", "Open the trailer in a new tab")} <span aria-hidden="true">↗</span></a></p>`
      : "";
    const media = tr
      ? `<div class="pmedia">${cover({ id: tr, ar: pr.titleAr, en: pr.titleEn, cover: pr.image }, true, { isTeaser: true, badge: ar ? "إعلان الفيلم" : "Trailer" })}${extLink}</div>`
      : pimg ? `<div class="pmedia"><div class="cover"><img src="${e(pimg)}" alt=""${rp(pimg)} loading="lazy" decoding="async"></div></div>` : "";
    const mailSubj = encodeURIComponent(ar ? `ملف مشروع فيلم: ${pr.titleAr}` : `Project dossier inquiry: ${pr.titleEn || pr.titleAr}`);
    const dossier = (pr.dossier && site.email)
      ? `<p class="pdossier"><a href="mailto:${e(site.email)}?subject=${e(mailSubj)}">${bi("لطلب ملف المشروع أو التعاون الإنتاجي ←", "Request project dossier or co-production info →")}</a></p>`
      : "";
    PROJECT = `
<section id="project" class="project sand"><div class="wrap">
  <p class="eyebrow">${bi("قيد الإنتاج", "In production")}${pr.statusAr ? ` · ${bi(pr.statusAr, pr.statusEn)}` : ""}</p>
  <div class="feat${media ? "" : " solo"}">
    ${media}
    <div class="feat-text">
      <h2>${bi(pr.titleAr, pr.titleEn)}</h2>
      ${pr.creditsAr ? `<p class="pcred">${bi(pr.creditsAr, pr.creditsEn)}</p>` : ""}
      <p class="note">${bi(pr.textAr, pr.textEn)}</p>
      ${pr.grantAr ? `<p class="pgrant">${bi(pr.grantAr, pr.grantEn)}</p>` : ""}
      ${dossier}
    </div>
  </div>
</div></section>`;
  }

  // ───────── روابط التواصل الإضافية والسيرة الذاتية ─────────
  const LINKS = [
    ["linkedin", "LinkedIn", "LinkedIn"],
    ["whatsapp", "واتساب", "WhatsApp"],
  ].filter(([k]) => String(site[k] || "").trim()).map(([k, a, b]) => {
    let u = String(site[k]).trim();
    if (k === "whatsapp" && !/^https?:/.test(u)) u = "https://wa.me/" + u.replace(/\D/g, "");
    return `<a href="${e(u)}" target="_blank" rel="noopener">${bi(a, b)} <span aria-hidden="true">↗</span></a>`;
  }).join("");

  const cvEnRaw = String(site.cvUrlEn || "").trim();
  const cvHref = ar ? site.cvUrl : (cvEnRaw || site.cvUrl);
  const cvLabel = ar ? "السيرة الذاتية (PDF)" : (cvEnRaw ? "CV (PDF)" : "CV (PDF · Arabic)");
  const CV_LINK = String(cvHref || "").trim()
    ? `<a href="${e(cvHref)}" target="_blank" rel="noopener">${e(cvLabel)} <span aria-hidden="true">↗</span></a>` : "";

  // ───────── الخط ─────────
  const fontName = (site.design || {}).font || "IBM Plex Sans Arabic";
  const selfHosted = fontName === "IBM Plex Sans Arabic" && faces;
  const sub = ar ? "arabic" : "latin";
  const FONT_HEAD = selfHosted
    ? `<link rel="preload" href="/fonts/plex-${sub}-700.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="/fonts/plex-${sub}-400.woff2" as="font" type="font/woff2" crossorigin>\n<style>${faces}</style>`
    : `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=${GOOGLE_FONTS[fontName] || GOOGLE_FONTS.Cairo}&display=swap" rel="stylesheet">`;

  const hero = img(site.heroImage);
  const portrait = img(site.portrait);
  const name = ar ? site.nameAr : site.nameEn;
  const role = ar ? site.roleAr : site.roleEn;
  const country = ar ? "الأردن" : "Jordan";
  const pageTitle = `${name} | ${role} — ${country}`;
  const url = ORIGIN + (ar ? "/" : "/en/");

  // بيانات منظمة: تعرّف محركات البحث بصاحب الموقع وتخصصاته
  const person = {
    "@context": "https://schema.org", "@type": "Person",
    name, alternateName: ar ? site.nameEn : site.nameAr,
    jobTitle: role,
    description: ar ? site.descAr : (site.descEn || site.descAr),
    url,
    ...(portrait ? { image: portrait.startsWith("/") ? ORIGIN + portrait : portrait } : {}),
    address: { "@type": "PostalAddress", addressLocality: ar ? "عمّان" : "Amman", addressCountry: "JO" },
    knowsLanguage: ["ar", "en"],
    knowsAbout: ar
      ? ["الأفلام الوثائقية", "فيديوهات الشرح", "الصحافة البحثية", "السياسات العامة", "البحث والكتابة للبودكاست والتلفزيون"]
      : ["Documentary film", "Explainer videos", "Research journalism", "Public policy", "Research and writing for podcasts and television"],
    sameAs: [site.authorUrl, site.linkedin].filter(x => String(x || "").trim()),
  };

  const slots = {
    LANG: lang, DIR: ar ? "rtl" : "ltr",
    TITLE: e(pageTitle),
    DESC: bi(site.descAr, site.descEn),
    URL: url, OG_LOCALE: ar ? "ar_JO" : "en_US", OG_LOCALE_ALT: ar ? "en_US" : "ar_JO",
    ALT_URL: ar ? "/en/" : "/", ALT_LANG: ar ? "en" : "ar",
    LANG_LABEL: ar ? "EN" : "ع", LANG_ARIA: ar ? "English version" : "النسخة العربية",
    HOME: ar ? "/" : "/en/",
    JSONLD: JSON.stringify(person).replace(/</g, "\\u003c"),
    NAME: e(name),
    ROLE: bi(site.roleAr, site.roleEn), ROLE2: bi(site.role2Ar, site.role2En),
    HERO_BUTTONS: site.heroButtons
      ? `<a class="btn primary" href="#works">${bi("الأعمال المختارة", "Selected work")}</a><a class="btn" href="#about">${bi("مجالات العمل والتعاون", "Services & collaboration")}</a>` : "",
    LEDE: String(site.ledeAr || "").trim() ? `<p class="lede">${bi(site.ledeAr, site.ledeEn)}</p>` : "",
    BIO: bi(site.bioAr, site.bioEn),
    CTA: bi(site.ctaAr || "تواصل", site.ctaEn || "Contact"),
    CONTACT: site.contactAr ? `<p class="cintro">${bi(site.contactAr, site.contactEn)}</p>` : "",
    VNOTE: bi(site.videoNoteAr, site.videoNoteEn),
    HERO_PRELOAD: hero ? `<link rel="preload" as="image" href="${e(hero)}" fetchpriority="high">` : "",
    HERO_IMG: hero ? `<img src="${e(hero)}" alt="" fetchpriority="high" decoding="async">` : "",
    HERO_CLASS: hero ? "" : " noimg",
    HERO_CAPTION: site.heroCaptionAr ? `<p class="cap">${bi(site.heroCaptionAr, site.heroCaptionEn)}</p>` : "",
    PORTRAIT: portrait ? `<img class="portrait" src="${e(portrait)}" alt="${e(name)}" loading="lazy" decoding="async">` : "",
    EMAIL: e(site.email), AUTHOR_URL: e(site.authorUrl), CV_LINK, YEAR: e(site.year),
    OG_IMAGE: e(site.ogImage || "/media/og.jpg"),
    FONT_HEAD,
    FONT_FAMILY: `"${fontName}",-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif`,
    CLIENTS, SERVICES, PROJECT, FEATURED, FILMS, FILMS_MORE, WRITING, OTHERS, FIELD_SECTION, LINKS,
    ARCH_FILTERS, ARCH_ITEMS, ARCH_MORE,
    N_FILMS: videos.length, N_WRITING: writing.length, N_OTHERS: others.length, N_ARCH: total,
  };

  // النصوص الثابتة في القالب مكتوبة باللغتين؛ نُبقي لغة الصفحة فقط
  let html = template.replace(/<span class="(ar|en)">([\s\S]*?)<\/span>/g, (m, l, t) => l === lang ? t : "");
  html = html.replace(/\{\{([A-Z_0-9]+)\}\}/g, (m, k) => {
    if (!(k in slots)) throw new Error(`خانة غير معرّفة في القالب: ${m}`);
    return slots[k];
  });
  return html;
}

const out = at("./dist/");
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("./en/", out), { recursive: true });
writeFileSync(new URL("./index.html", out), render("ar"));
writeFileSync(new URL("./en/index.html", out), render("en"));

// كل ما في public/ يُنسخ كما هو: الصور والخطوط وrobots وsitemap وترويسات الخادم
if (existsSync(at("./public/"))) cpSync(at("./public/"), out, { recursive: true });

console.log(`✓ dist/ (ar + en) — ${services.length} خدمات، ${videos.length} فيديو، ${writing.length} مادة مكتوبة، ${others.length} أعمال أخرى، ${field.length} صور`);

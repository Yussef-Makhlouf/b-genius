const { ageOf, label, formatDateTime } = require('./requests');

const NAVY = '#226fb4';
const ORANGE = '#f79002';
const INK = '#071428';
const TEXT = '#3b4a5e';
const PAGE = '#eef4fb';
const PHONE = '+965 94144615';
const FONT = "'Changa','Segoe UI',Tahoma,Arial,sans-serif";

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const phoneLink = `<a href="tel:+96594144615" dir="ltr" style="color:${NAVY};font-weight:600;text-decoration:none;white-space:nowrap;">${PHONE}</a>`;

function layout({ lang, title, preheader, body }) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Changa:wght@400;600&display=swap');
@media (max-width:620px){.pad{padding-left:24px!important;padding-right:24px!important}.h1{font-size:23px!important}}
</style>
</head>
<body style="margin:0;padding:0;background:${PAGE};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;">
<tr><td align="center" bgcolor="${NAVY}" style="background:${NAVY};padding:36px 24px;">
<img src="cid:bgenius-logo" width="190" alt="BGenius Center" style="display:block;width:190px;height:auto;border:0;color:#ffffff;font:600 24px ${FONT};">
</td></tr>
${body}
<tr><td align="center" bgcolor="${INK}" style="background:${INK};padding:24px;font:400 13px/1.8 ${FONT};color:#b9cbe0;" dir="ltr">
<a href="https://bgenius-centerkw.com" style="color:#ffffff;text-decoration:none;">bgenius-centerkw.com</a>
&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://wa.me/96594144615" style="color:#ffffff;text-decoration:none;">WhatsApp</a>
&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://www.instagram.com/bgenius.center/" style="color:#ffffff;text-decoration:none;">Instagram</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function button(href, text) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${ORANGE}" style="border-radius:12px;background:${ORANGE};"><a href="${esc(href)}" style="display:inline-block;padding:13px 28px;font:600 16px ${FONT};color:${INK};text-decoration:none;">${esc(text)}</a></td></tr></table>`;
}

const customerCopy = {
  en: {
    subject: 'We have received your request | BGenius Center',
    title: 'Thank you for choosing BGenius Center',
    paragraphs: [
      'Your registration request has been successfully received. Our team will contact you shortly to provide further details and guide you through the next steps.',
      `Should you have any questions in the meantime, please feel free to contact us at ${phoneLink}.`,
      'We look forward to welcoming you and your child to the BGenius family!',
    ],
    sign: 'BGenius Center Team',
  },
  ar: {
    subject: 'تم استلام طلبكم | BGenius Center',
    title: 'شكراً لاختياركم BGenius Center!',
    paragraphs: [
      'تم استلام طلب التسجيل الخاص بكم بنجاح، وسيتواصل معكم فريقنا في أقرب وقت لتزويدكم بالتفاصيل واستكمال إجراءات التسجيل.',
      `لأي استفسار، يسعدنا تواصلكم معنا على الرقم:<br>${phoneLink}`,
      'نتطلع إلى استقبالكم واستقبال طفلكم ضمن عائلة BGenius، لنبدأ معاً رحلة مليئة بالتعلم والاكتشاف والتميز!',
    ],
    sign: 'فريق BGenius Center',
  },
};

const stripTags = (html) => html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '');

// Both languages go out; the one the visitor used on the site comes first.
function customerEmail(request) {
  const order = request.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  const section = (lang, first) => {
    const c = customerCopy[lang];
    const align = lang === 'ar' ? 'right' : 'left';
    return `<tr><td class="pad" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" lang="${lang}" align="${align}" style="padding:36px 44px;text-align:${align};${first ? '' : `border-top:1px solid #d9e5f1;`}">
<h1 class="h1" style="margin:0 0 18px;font:600 ${first ? 27 : 21}px/1.4 ${FONT};color:${NAVY};">${c.title}</h1>
${c.paragraphs.map((p) => `<p style="margin:0 0 16px;font:400 16px/1.85 ${FONT};color:${TEXT};">${p}</p>`).join('\n')}
<p style="margin:22px 0 0;font:600 16px/1.6 ${FONT};color:${INK};">${c.sign}</p>
</td></tr>`;
  };
  const main = customerCopy[order[0]];
  return {
    subject: main.subject,
    html: layout({ lang: order[0], title: main.subject, preheader: main.paragraphs[0], body: section(order[0], true) + section(order[1], false) }),
    text: order.map((lang) => [customerCopy[lang].title, ...customerCopy[lang].paragraphs.map(stripTags), customerCopy[lang].sign].join('\n\n')).join('\n\n----------\n\n'),
  };
}

function adminEmail(request, dashboardUrl) {
  const age = ageOf(request.dob);
  const rows = [
    ['الاسم', request.fullname],
    ['الهاتف', request.contact_no, true],
    ['البريد الإلكتروني', request.email, true],
    ['الجنس', label('gender', request.gender, 'ar')],
    ['تاريخ الميلاد', `${request.dob}${age === null ? '' : ` (${age} سنة)`}`],
    ['الجنسية', request.nationality],
    ['مهتم بـ', request.interests.map((i) => label('interest', i, 'ar')).join('، ')],
    ['الرسالة', request.message || '—'],
    ['وقت الاستلام', formatDateTime(request.createdAt), true],
  ];
  const cell = `padding:12px 0;border-bottom:1px solid #e3ecf5;font:400 15px/1.7 ${FONT};vertical-align:top;text-align:right;`;
  const body = `<tr><td class="pad" dir="rtl" align="right" style="padding:36px 44px;text-align:right;">
<h1 class="h1" style="margin:0 0 6px;font:600 25px/1.4 ${FONT};color:${NAVY};">طلب تسجيل جديد</h1>
<p style="margin:0 0 20px;font:400 15px/1.7 ${FONT};color:${TEXT};">وصل من نموذج التسجيل في الموقع. الرد على هذا الإيميل يصل للعميل مباشرة.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
${rows.map(([k, v, ltr]) => `<tr><td width="130" style="${cell}color:#66788d;">${k}</td><td style="${cell}color:${INK};white-space:pre-line;word-break:break-word;">${ltr ? `<span dir="ltr">${esc(v)}</span>` : esc(v)}</td></tr>`).join('\n')}
</table>
${button(dashboardUrl, 'فتح الطلب في لوحة التحكم')}
</td></tr>`;
  const subject = `طلب تسجيل جديد: ${request.fullname}`;
  return {
    subject,
    html: layout({ lang: 'ar', title: subject, preheader: `${request.fullname} · ${request.contact_no}`, body }),
    text: `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${dashboardUrl}`,
  };
}

function resetEmail(user, link) {
  const subject = 'إعادة تعيين كلمة السر | BGenius Center';
  const body = `<tr><td class="pad" dir="rtl" align="right" style="padding:36px 44px;text-align:right;">
<h1 class="h1" style="margin:0 0 16px;font:600 25px/1.4 ${FONT};color:${NAVY};">إعادة تعيين كلمة السر</h1>
<p style="margin:0 0 24px;font:400 16px/1.85 ${FONT};color:${TEXT};">مرحباً ${esc(user.name)}، وصلنا طلب لتغيير كلمة السر الخاصة بحسابك في لوحة التحكم. الرابط صالح لمدة ساعة ويُستخدم مرة واحدة.</p>
${button(link, 'اختيار كلمة سر جديدة')}
<p style="margin:24px 0 0;font:400 14px/1.8 ${FONT};color:#66788d;">إذا لم تطلب ذلك، تجاهل هذه الرسالة ولن يتغير شيء.</p>
</td></tr>`;
  return {
    subject,
    html: layout({ lang: 'ar', title: subject, preheader: 'الرابط صالح لمدة ساعة', body }),
    text: `مرحباً ${user.name}،\n\nلاختيار كلمة سر جديدة افتح الرابط التالي خلال ساعة:\n${link}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.`,
  };
}

module.exports = { customerEmail, adminEmail, resetEmail };

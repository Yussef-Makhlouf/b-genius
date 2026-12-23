// Shared by the dashboard, the emails and the exports.
module.exports = {
  status: {
    new: { ar: 'جديد', en: 'New' },
    contacted: { ar: 'تم التواصل', en: 'Contacted' },
    enrolled: { ar: 'مسجّل', en: 'Enrolled' },
    closed: { ar: 'مغلق', en: 'Closed' },
  },
  gender: {
    male: { ar: 'ذكر', en: 'Male' },
    female: { ar: 'أنثى', en: 'Female' },
  },
  // Keys are the checkbox values in index.html.
  interest: {
    monthly: { ar: 'باقة شهرية', en: 'Monthly package' },
    summer: { ar: 'مخيم صيفي', en: 'Summer camp' },
    workshops: { ar: 'ورش عمل', en: 'Workshops' },
    'Individual development sessions': { ar: 'جلسات تطوير فردية', en: 'Individual development sessions' },
    'Language and communication skills programs': { ar: 'برامج مهارات اللغة والتواصل', en: 'Language and communication skills programs' },
  },
};

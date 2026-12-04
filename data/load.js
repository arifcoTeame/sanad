// قاعدة المعرفة كاملة: المدونتان (kb.json) والنصوص النظامية (regulations.json) ودليل الخدمات SBS (sbs.json وقواعده sbs_rules.json)
// require ثابت المسار حتى يضم Vercel الملفين إلى دوال الخادم
module.exports = () => ({ ...require("./kb.json"), regulations: require("./regulations.json"), sbs: require("./sbs.json"), sbs_rules: require("./sbs_rules.json") });

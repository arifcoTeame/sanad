// قاعدة المعرفة كاملة: المدونتان (kb.json) والنصوص النظامية (regulations.json)
// require ثابت المسار حتى يضم Vercel الملفين إلى دوال الخادم
module.exports = () => ({ ...require("./kb.json"), regulations: require("./regulations.json") });

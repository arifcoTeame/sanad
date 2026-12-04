const h = require("../server/handler");
module.exports = (req, res) => h.readFile(req, res);

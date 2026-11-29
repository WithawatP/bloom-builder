// Vercel function entry (vercel.json rewrites every path here). The app itself is compiled by
// `nest build` into dist/; see src/serverless.ts.
module.exports = require('../dist/serverless.js').handler;

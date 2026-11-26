/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS helper for the read-only audit scripts (run with tsx). */
// The source reading the audit scripts share with the data update.
const values = require("../lib/sync/values.ts");
const { createSourceCall, sourceConfig } = require("../lib/sync/source-client.ts");
const { fetchSourceData, mapLimit } = require("../lib/sync/source-fetch.ts");
const { scoreParts } = require("../lib/sync/map-source.ts");

const createSourceClient = async () => createSourceCall(sourceConfig(process.env));

module.exports = { ...values, createSourceClient, fetchSourceData, mapLimit, scoreParts };

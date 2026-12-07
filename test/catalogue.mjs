// The catalogue as the code reads it, for tests: put together from catalogue/config/ (the source since switch-over,
// 7 Dec 2026) by js/countryconfig.js. A fresh copy on every call, so a test may change it.
import { readFileSync } from "node:fs";
import { catalogueSync } from "../js/countryconfig.js";

const root = new URL("..", import.meta.url);
export const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
export const readCatalogue = () => catalogueSync(readJson).catalogue;
export const readConfigFiles = () => catalogueSync(readJson).files;

#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "data", "config.json");
const OUT_PATH = path.join(ROOT, "sitemap.xml");
const BASE_URL = "https://rraattrruuee.github.io/questionnaire-fr-niveau-2-de";

function escXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const today = new Date().toISOString().slice(0, 10);

const urls = [
  { loc: BASE_URL + "/", lastmod: today, changefreq: "weekly", priority: "1.0" },
  { loc: BASE_URL + "/flashcards.html", lastmod: today, changefreq: "monthly", priority: "0.8" },
  { loc: BASE_URL + "/paragraphe-argumente.html", lastmod: today, changefreq: "monthly", priority: "0.8" },
  { loc: BASE_URL + "/quizmaster.html", lastmod: today, changefreq: "monthly", priority: "0.8" },
  { loc: BASE_URL + "/multiplayer/", lastmod: today, changefreq: "monthly", priority: "0.8" }
];

(config.quizzes || []).forEach((q) => {
  if (!q.id) return;
  urls.push({
    loc: BASE_URL + "/quiz.html?id=" + encodeURIComponent(q.id),
    lastmod: /^\d{4}-\d{2}-\d{2}$/.test(q.added || "") ? q.added : today,
    changefreq: "monthly",
    priority: "0.9"
  });
});

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map(
    (u) =>
      `  <url>\n` +
      `    <loc>${escXml(u.loc)}</loc>\n` +
      `    <lastmod>${escXml(u.lastmod)}</lastmod>\n` +
      `    <changefreq>${u.changefreq}</changefreq>\n` +
      `    <priority>${u.priority}</priority>\n` +
      `  </url>`
  ),
  "</urlset>",
  ""
].join("\n");

fs.writeFileSync(OUT_PATH, xml, "utf8");
console.log(`✅ sitemap.xml généré (${urls.length} URLs).`);

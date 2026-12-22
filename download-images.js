import "dotenv/config";
import fs from "fs";
import path from "path";

const apiKey = process.env.PIXABAY_API_KEY;

if (!apiKey) {
  console.error("Add PIXABAY_API_KEY to your .env file first");
  process.exit(1);
}

const outDir = path.resolve("..", "freshleaf-client", "public", "products");
fs.mkdirSync(outDir, { recursive: true });

const items = [
  ["fresh-tomato", "fresh tomatoes"],
  ["potato", "potatoes"],
  ["red-onion", "red onions"],
  ["green-chilli", "green chili peppers"],
  ["fresh-spinach", "fresh spinach leaves"],
  ["cauliflower", "cauliflower"],
  ["banana", "bananas"],
  ["red-apple", "red apples"],
  ["mango", "ripe mango"],
  ["orange", "oranges fruit"],
  ["papaya", "papaya fruit"],
  ["guava", "guava fruit"],
  ["broiler-chicken", "raw chicken meat"],
  ["beef", "raw beef meat"],
  ["rohu-fish", "fresh whole fish"],
  ["hilsa-fish", "silver fish fresh"],
  ["prawn", "fresh prawns shrimp"],
  ["mutton", "raw lamb meat"],
  ["fresh-milk", "glass bottle of milk"],
  ["farm-eggs", "brown eggs"],
  ["sweet-yogurt", "yogurt bowl"],
  ["salted-butter", "butter block"],
  ["cheese-slices", "sliced cheese"],
  ["pure-ghee", "ghee jar"],
  ["miniket-rice", "white rice grains"],
  ["soybean-oil", "cooking oil bottle"],
  ["masur-dal", "red lentils"],
  ["atta-flour", "wheat flour"],
  ["sugar", "white sugar"],
  ["iodized-salt", "table salt"],
  ["potato-chips", "potato chips"],
  ["cream-biscuits", "cream sandwich biscuits"],
  ["orange-juice", "orange juice glass"],
  ["premium-tea", "black tea cup"],
  ["instant-noodles", "instant noodles"],
  ["cola-drink", "cola bottle"],
  ["sliced-bread", "sliced bread loaf"],
  ["butter-cookies", "butter cookies"],
  ["croissant", "croissant"],
  ["cake-rusk", "rusk toast biscuits"],
  ["soft-bun", "bread buns"],
  ["dishwash-liquid", "dish soap bottle"],
  ["detergent-powder", "laundry detergent powder"],
  ["tissue-rolls", "toilet paper rolls"],
  ["garbage-bags", "trash bags"],
  ["hand-wash", "liquid hand soap"],
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const used = new Set();
const missing = [];
let saved = 0;

for (const [slug, query] of items) {
  const file = path.join(outDir, `${slug}.jpg`);
  if (fs.existsSync(file) && !process.argv.includes("--force")) {
    console.log(`skip ${slug} (already exists)`);
    continue;
  }
  try {
    const params = new URLSearchParams({
      key: apiKey,
      q: query,
      image_type: "photo",
      orientation: "horizontal",
      safesearch: "true",
      min_width: "600",
      per_page: "12",
    });
    const response = await fetch(
      `https://pixabay.com/api/?${params.toString()}`,
    );
    if (!response.ok) throw new Error(`Pixabay answered ${response.status}`);
    const data = await response.json();
    const photo = (data.hits || []).find((item) => !used.has(item.id));
    if (!photo) throw new Error("no photo found");
    used.add(photo.id);
    const image = await fetch(photo.webformatURL);
    if (!image.ok) throw new Error(`download failed ${image.status}`);
    fs.writeFileSync(file, Buffer.from(await image.arrayBuffer()));
    saved++;
    console.log(`saved ${slug}  <-  ${photo.pageURL}`);
  } catch (error) {
    missing.push(slug);
    console.log(`FAILED ${slug}: ${error.message}`);
  }
  await pause(700);
}

console.log(`Done. Saved ${saved}, failed ${missing.length}`);
if (missing.length) console.log("Add these by hand:", missing.join(", "));

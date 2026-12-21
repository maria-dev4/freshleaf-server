import "dotenv/config";
import mongoose from "mongoose";
import Product from "./models/Product.js";

const images = {
  Vegetables: "/products/vegetables.jpg",
  "Fresh Fruits": "/products/fruits.jpg",
  "Meat & Fish": "/products/meat-fish.jpg",
  "Dairy & Eggs": "/products/dairy-eggs.jpg",
  "Rice & Essentials": "/products/rice-essentials.jpg",
  "Snacks & Beverages": "/products/snacks-beverages.jpg",
  Bakery: "/products/bakery.jpg",
  "Household Essentials": "/products/household.jpg",
};

await mongoose.connect(process.env.MONGODB_URI);

let total = 0;
for (const [category, image] of Object.entries(images)) {
  const result = await Product.updateMany(
    { category, image: /loremflickr/ },
    { $set: { image } },
  );
  total += result.modifiedCount;
}

console.log(`Updated ${total} products`);
await mongoose.disconnect();

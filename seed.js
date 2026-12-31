import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import User from "./models/User.js";
import Store from "./models/Store.js";
import Product from "./models/Product.js";

const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const managerPassword = process.env.SEED_MANAGER_PASSWORD;

if (!adminEmail || !adminPassword || !managerPassword) {
  console.error(
    "Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD and SEED_MANAGER_PASSWORD in .env",
  );
  process.exit(1);
}

const managers = [
  {
    name: "Rafiq Hossain",
    email: "greenvalley@freshleaf.dev",
    store: "Green Valley Mart",
  },
  {
    name: "Nasrin Akter",
    email: "pantrypoint@freshleaf.dev",
    store: "Pantry Point",
  },
  {
    name: "Kamal Uddin",
    email: "dairyfresh@freshleaf.dev",
    store: "Dairy and Meat Fresh",
  },
];

const storeByCategory = {
  Vegetables: 0,
  "Fresh Fruits": 0,
  Bakery: 0,
  "Rice & Essentials": 1,
  "Snacks & Beverages": 1,
  "Household Essentials": 1,
  "Meat & Fish": 2,
  "Dairy & Eggs": 2,
};

const categoryImages = {
  Vegetables: "/products/vegetables.jpg",
  "Fresh Fruits": "/products/fruits.jpg",
  "Meat & Fish": "/products/meat-fish.jpg",
  "Dairy & Eggs": "/products/dairy-eggs.jpg",
  "Rice & Essentials": "/products/rice-essentials.jpg",
  "Snacks & Beverages": "/products/snacks-beverages.jpg",
  Bakery: "/products/bakery.jpg",
  "Household Essentials": "/products/household.jpg",
};

const items = [
  ["Fresh Tomato", "Vegetables", "1 kg", 80, 65, 60, "tomato"],
  ["Potato", "Vegetables", "1 kg", 45, 0, 120, "potato"],
  ["Red Onion", "Vegetables", "1 kg", 70, 60, 90, "onion"],
  ["Green Chilli", "Vegetables", "250 g", 40, 0, 45, "chili"],
  ["Fresh Spinach", "Vegetables", "1 bunch", 30, 0, 8, "spinach"],
  ["Cauliflower", "Vegetables", "1 pc", 60, 50, 35, "cauliflower"],
  ["Banana", "Fresh Fruits", "1 dozen", 90, 80, 70, "banana"],
  ["Red Apple", "Fresh Fruits", "1 kg", 280, 250, 40, "apple"],
  ["Mango", "Fresh Fruits", "1 kg", 160, 0, 25, "mango"],
  ["Orange", "Fresh Fruits", "1 kg", 220, 0, 30, "orange"],
  ["Papaya", "Fresh Fruits", "1 pc", 90, 0, 4, "papaya"],
  ["Guava", "Fresh Fruits", "1 kg", 120, 100, 50, "guava"],
  ["Broiler Chicken", "Meat & Fish", "1 kg", 220, 205, 50, "chicken"],
  ["Beef", "Meat & Fish", "1 kg", 780, 0, 20, "beef"],
  ["Rohu Fish", "Meat & Fish", "1 kg", 380, 350, 18, "fish"],
  ["Hilsa Fish", "Meat & Fish", "1 kg", 1500, 0, 0, "hilsa"],
  ["Prawn", "Meat & Fish", "500 g", 600, 550, 15, "prawn"],
  ["Mutton", "Meat & Fish", "1 kg", 1050, 0, 12, "mutton"],
  ["Fresh Milk", "Dairy & Eggs", "1 L", 95, 90, 80, "milk"],
  ["Farm Eggs", "Dairy & Eggs", "12 pcs", 140, 130, 100, "eggs"],
  ["Sweet Yogurt", "Dairy & Eggs", "500 g", 110, 0, 40, "yogurt"],
  ["Salted Butter", "Dairy & Eggs", "200 g", 260, 0, 5, "butter"],
  ["Cheese Slices", "Dairy & Eggs", "200 g", 350, 320, 22, "cheese"],
  ["Pure Ghee", "Dairy & Eggs", "500 g", 650, 0, 16, "ghee"],
  ["Miniket Rice", "Rice & Essentials", "5 kg", 420, 390, 60, "rice"],
  ["Soybean Oil", "Rice & Essentials", "5 L", 780, 740, 30, "oil"],
  ["Masur Dal", "Rice & Essentials", "1 kg", 130, 0, 70, "lentils"],
  ["Atta Flour", "Rice & Essentials", "2 kg", 110, 0, 45, "flour"],
  ["Sugar", "Rice & Essentials", "1 kg", 130, 0, 0, "sugar"],
  ["Iodized Salt", "Rice & Essentials", "1 kg", 45, 0, 90, "salt"],
  ["Potato Chips", "Snacks & Beverages", "100 g", 50, 0, 80, "chips"],
  ["Cream Biscuits", "Snacks & Beverages", "300 g", 60, 55, 65, "biscuits"],
  ["Orange Juice", "Snacks & Beverages", "1 L", 160, 140, 28, "juice"],
  ["Premium Tea", "Snacks & Beverages", "400 g", 190, 0, 35, "tea"],
  ["Instant Noodles", "Snacks & Beverages", "5 packs", 95, 85, 75, "noodles"],
  ["Cola Drink", "Snacks & Beverages", "2 L", 110, 0, 6, "cola"],
  ["Sliced Bread", "Bakery", "400 g", 70, 0, 40, "bread"],
  ["Butter Cookies", "Bakery", "250 g", 150, 130, 30, "cookies"],
  ["Croissant", "Bakery", "4 pcs", 180, 0, 14, "croissant"],
  ["Cake Rusk", "Bakery", "300 g", 95, 85, 25, "rusk"],
  ["Soft Bun", "Bakery", "6 pcs", 80, 0, 3, "bun"],
  [
    "Dishwash Liquid",
    "Household Essentials",
    "500 ml",
    120,
    105,
    40,
    "dishwashing",
  ],
  ["Detergent Powder", "Household Essentials", "1 kg", 150, 0, 55, "detergent"],
  ["Tissue Rolls", "Household Essentials", "4 rolls", 130, 115, 32, "tissue"],
  ["Garbage Bags", "Household Essentials", "30 pcs", 90, 0, 45, "trash"],
  ["Hand Wash", "Household Essentials", "250 ml", 85, 75, 38, "soap"],
];

const createCredentialAccount = async (userId, passwordHash) => {
  const now = new Date();
  await mongoose.connection.db.collection("account").insertOne({
    _id: new ObjectId(),
    userId,
    accountId: userId.toString(),
    providerId: "credential",
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });
};

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const emails = [adminEmail.toLowerCase(), ...managers.map((m) => m.email)];
  const old = await User.find({ email: { $in: emails } }).select("_id");
  const oldIds = old.map((user) => user._id);
  const db = mongoose.connection.db;
  await db.collection("account").deleteMany({ userId: { $in: oldIds } });
  await db.collection("session").deleteMany({ userId: { $in: oldIds } });
  await db.collection("verification").deleteMany({
    value: { $in: oldIds.map((id) => id.toString()) },
  });
  await Product.deleteMany({ manager: { $in: oldIds } });
  await Store.deleteMany({ manager: { $in: oldIds } });
  await User.deleteMany({ _id: { $in: oldIds } });

  const adminHash = await bcrypt.hash(adminPassword, 12);
  const admin = await User.create({
    name: "FreshLeaf Admin",
    email: adminEmail,
    password: adminHash,
    role: "admin",
  });
  await createCredentialAccount(admin._id, adminHash);

  const managerHash = await bcrypt.hash(managerPassword, 12);
  const stores = [];
  for (const manager of managers) {
    const user = await User.create({
      name: manager.name,
      email: manager.email,
      password: managerHash,
      role: "manager",
      storeName: manager.store,
    });
    await createCredentialAccount(user._id, managerHash);
    const store = await Store.create({
      name: manager.store,
      manager: user._id,
    });
    stores.push({ store, user });
  }

  const products = items.map(
    ([name, category, unit, price, discountPrice, stock, keyword], index) => {
      const owner = stores[storeByCategory[category]];
      return {
        name,
        description: `${name} from our partner store, carefully selected for freshness and quality. Sold per ${unit}.`,
        image: categoryImages[category],
        category,
        unit,
        price,
        discountPrice,
        stock,
        store: owner.store._id,
        storeName: owner.store.name,
        manager: owner.user._id,
      };
    },
  );

  await Product.create(products);
  console.log(
    `Seeded 1 admin, ${managers.length} managers, ${managers.length} stores, ${products.length} products`,
  );
  await mongoose.disconnect();
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

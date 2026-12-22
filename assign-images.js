import 'dotenv/config'
import fs from 'fs'
import path from 'path'
import mongoose from 'mongoose'
import Product from './models/Product.js'

const productsDir = path.resolve('..', 'freshleaf-client', 'public', 'products')

const categoryImages = {
  Vegetables: '/products/vegetables.jpg',
  'Fresh Fruits': '/products/fruits.jpg',
  'Meat & Fish': '/products/meat-fish.jpg',
  'Dairy & Eggs': '/products/dairy-eggs.jpg',
  'Rice & Essentials': '/products/rice-essentials.jpg',
  'Snacks & Beverages': '/products/snacks-beverages.jpg',
  Bakery: '/products/bakery.jpg',
  'Household Essentials': '/products/household.jpg',
}

const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const findOwnImage = (name) => {
  const slug = slugify(name)
  const file = path.join(productsDir, `${slug}.jpg`)
  return fs.existsSync(file) ? `/products/${slug}.jpg` : null
}

await mongoose.connect(process.env.MONGODB_URI)

const products = await Product.find({})
const fallbackNames = []
let own = 0

for (const product of products) {
  const uploaded = /^https?:\/\//.test(product.image) && !/loremflickr/.test(product.image)
  if (uploaded) continue
  const specific = findOwnImage(product.name)
  if (specific) own++
  else fallbackNames.push(product.name)
  await Product.updateOne(
    { _id: product._id },
    { $set: { image: specific || categoryImages[product.category] } }
  )
}

console.log(`Product photos: ${own}, category photos: ${fallbackNames.length}`)
if (fallbackNames.length) console.log('No own photo for:', fallbackNames.join(', '))
await mongoose.disconnect()
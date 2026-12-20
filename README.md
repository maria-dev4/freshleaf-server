# FreshLeaf (Server)

REST API for FreshLeaf, an online grocery marketplace and delivery platform. It handles authentication, role based authorization, products, carts, orders, Stripe payments, dashboard analytics and the Gemini powered grocery assistant.

**Live API:** SERVER_LIVE_URL
**Client repository:** CLIENT_REPO

## Key features

- Custom JWT authentication with httpOnly cookies, bcrypt password hashing, Google sign-in and password reset by email
- Role based authorization for customers, store managers and admins, managers only access their own store data
- Product API with search, filters, sorting and pagination
- Cart, wishlist, checkout with server side price calculation and stock reservation
- Cash on Delivery and Stripe Checkout, transaction records and order status flow
- MongoDB aggregation pipelines for dashboard statistics
- Gemini AI assistant endpoint with a grocery focused system prompt
- Security: helmet, rate limiting, CORS, NoSQL injection protection, zod input validation

## npm packages used

express, mongoose, cors, dotenv, helmet, express-rate-limit, express-mongo-sanitize, bcryptjs, jsonwebtoken, cookie-parser, zod, express-async-errors, stripe, multer, @google/genai, google-auth-library, nodemailer, nodemon (dev)

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values
3. `npm run seed` to create demo stores, products, an admin and managers
4. `npm run dev`
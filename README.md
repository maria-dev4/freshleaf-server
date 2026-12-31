# 🥬 FreshLeaf – Backend API

REST API for FreshLeaf, a full-stack online grocery marketplace. It powers authentication, product management, shopping carts, orders, payments, dashboards, and AI-powered grocery assistance.

### 🌐 Live API & Repositories
- **Live API:** https://freshleaf-server.vercel.app
- **Client Repository:** https://github.com/maria-dev4/freshleaf-client
- **Server Repository:** https://github.com/maria-dev4/freshleaf-server
- **Live Client:** https://freshleaf-client.vercel.app

### ✨ Key Features
- Authentication with Better Auth (email/password and Google sign-in, session cookies, role-based authorization for customers, store managers and admins).
- Google sign-in and email-based password reset.
- Role-based authorization for Customers, Store Managers, and Admins.
- Product search, filtering, sorting, and pagination.
- Cart, wishlist, checkout, and stock management.
- Cash on Delivery and Stripe payment integration.
- Order management and transaction records.
- Dashboard analytics using MongoDB aggregation.
- AI Grocery Assistant powered by Google Gemini.
- Security with Helmet, rate limiting, CORS, input validation, and NoSQL injection protection.

### 🛠️ Tech Stack
**Backend:** Node.js, Express.js, MongoDB, Mongoose.

**Authentication:** Better Auth, bcryptjs, Google OAuth.

**Integrations:** Stripe, Google Gemini, Nodemailer.

**Security:** Helmet, Zod, Express Rate Limit, MongoDB Sanitization.

### 📦 NPM Packages
Express, Mongoose, CORS, Dotenv, Helmet, Express Rate Limit, Express Mongo Sanitize, Bcryptjs, better-auth, Cookie Parser, Zod, Stripe, Multer, Google GenAI, mongodb, Nodemailer.

### 🚀 Run Locally

```bash
git clone https://github.com/maria-dev4/freshleaf-server.git
cd freshleaf-server
npm install
```

Configure your `.env` file using `.env.example` with:

```env
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:5000
GOOGLE_CLIENT_SECRET=
```

Then run:

```bash
npm run seed
npm run dev
```

---

**Developed by Maria** | Junior Full-Stack Developer
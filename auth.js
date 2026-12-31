import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { ObjectId } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { APIError, createAuthMiddleware } from "better-auth/api";
import User from "./models/User.js";
import Store from "./models/Store.js";
import { sendMail } from "./utils/mailer.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNUP_ROLES = ["customer", "manager"];

const getClientUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");

const validatePassword = (password) => {
  if (typeof password !== "string" || password.length < 6) {
    return "Password must be at least 6 characters";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must have an uppercase letter";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must have a lowercase letter";
  }
  return null;
};

const isValidUrl = (value) => {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
};

const isGoogleFlow = (context) =>
  context?.path === "/sign-in/social" ||
  context?.path?.startsWith("/callback/") ||
  context?.path?.startsWith("/oauth2/callback/");

const isEmailVerifiedFlag = (value) => value === true || value === "true";

const decodeJwtPayload = (token) => {
  if (typeof token !== "string" || token.split(".").length !== 3) return null;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=");
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return null;
  }
};

const emailNotVerifiedError = () =>
  APIError.from("FORBIDDEN", {
    code: "EMAIL_NOT_VERIFIED",
    message: "Email not verified",
  });

const getRequestedRole = (data, context) => {
  if (context?.path === "/sign-in/social") {
    return context.body?.additionalData?.role ?? data.role;
  }
  return data.role ?? context?.body?.role;
};

const backfillLegacyAuthData = async () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database connection is not ready");

  const users = db.collection("users");
  await users.updateMany(
    { emailVerified: { $exists: false } },
    { $set: { emailVerified: false } },
  );
  await users.updateMany(
    { isActive: { $exists: false } },
    { $set: { isActive: true } },
  );
  await users.updateMany(
    { storeName: { $exists: false } },
    { $set: { storeName: "" } },
  );
  await users.updateMany(
    { provider: { $exists: false } },
    { $set: { provider: "credentials" } },
  );
  await users.updateMany(
    { role: { $exists: false } },
    { $set: { role: "customer" } },
  );

  const legacyUsers = await users
    .find(
      { password: { $exists: true, $nin: [null, ""] } },
      {
        projection: {
          _id: 1,
          password: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    )
    .toArray();

  if (!legacyUsers.length) return;

  const now = new Date();
  const accounts = db.collection("account");
  const operations = legacyUsers
    .filter((user) => user._id && user.password)
    .map((user) => {
      const userId =
        user._id instanceof ObjectId ? user._id : new ObjectId(user._id);
      const accountId = userId.toString();
      return {
        updateOne: {
          filter: { providerId: "credential", accountId },
          update: {
            $setOnInsert: {
              _id: new ObjectId(),
              userId,
              accountId,
              providerId: "credential",
              password: user.password,
              createdAt:
                user.createdAt instanceof Date ? user.createdAt : now,
              updatedAt: now,
            },
          },
          upsert: true,
        },
      };
    });

  if (operations.length) {
    await accounts.bulkWrite(operations, { ordered: false });
  }
};

const buildSocialProviders = () => {
  if (!process.env.GOOGLE_CLIENT_ID) return {};
  return {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    },
  };
};

const createAuth = (db) =>
  betterAuth({
    baseURL: process.env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [process.env.CLIENT_URL].filter(Boolean),
    database: mongodbAdapter(db),
    user: {
      modelName: "users",
      fields: {
        image: "photoURL",
      },
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "customer",
          input: true,
        },
        storeName: {
          type: "string",
          required: false,
          defaultValue: "",
          input: false,
        },
        isActive: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
        provider: {
          type: "string",
          required: false,
          defaultValue: "credentials",
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      minPasswordLength: 6,
      resetPasswordTokenExpiresIn: 30 * 60,
      password: {
        hash: (password) => bcrypt.hash(password, 12),
        verify: ({ hash, password }) => bcrypt.compare(password, hash),
      },
      sendResetPassword: async ({ user, token }) => {
        if (user?.isActive === false) return;
        const link = `${getClientUrl()}/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;
        try {
          await sendMail({
            to: user.email,
            subject: "Reset your FreshLeaf password",
            text: `Hello ${user.name},\n\nUse this link to set a new password. It expires in 30 minutes.\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
            html: `<p>Hello ${user.name},</p><p>Use the button below to set a new password. The link expires in 30 minutes.</p><p><a href="${link}" style="background:#405b35;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none">Reset password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
          });
        } catch (error) {
          console.error("Reset email failed:", error.message);
        }
      },
    },
    socialProviders: buildSocialProviders(),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        requireLocalEmailVerified: false,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body;
        if (ctx.path === "/sign-up/email" && body && typeof body === "object") {
          if (typeof body.email === "string") body.email = body.email.trim();
          if (typeof body.name === "string") body.name = body.name.trim();

          if (typeof body.name !== "string" || body.name.length < 2) {
            throw APIError.from("BAD_REQUEST", {
              message: "Name must be at least 2 characters",
            });
          }
          if (
            typeof body.email !== "string" ||
            !EMAIL_PATTERN.test(body.email)
          ) {
            throw APIError.from("BAD_REQUEST", {
              message: "Enter a valid email",
            });
          }
          if (
            body.image !== undefined &&
            body.image !== null &&
            body.image !== "" &&
            (typeof body.image !== "string" || !isValidUrl(body.image))
          ) {
            throw APIError.from("BAD_REQUEST", {
              message: "Enter a valid photo URL",
            });
          }
          if (!SIGNUP_ROLES.includes(body.role)) {
            throw APIError.from("BAD_REQUEST", {
              message: "Select a valid account role",
            });
          }
          const passwordError = validatePassword(body.password);
          if (passwordError) {
            throw APIError.from("BAD_REQUEST", { message: passwordError });
          }
          const exists = await User.exists({
            email: body.email.toLowerCase(),
          });
          if (exists) {
            throw APIError.from("CONFLICT", {
              message: "This email is already registered",
            });
          }
          return;
        }

        if (
          (ctx.path === "/reset-password" ||
            ctx.path === "/change-password") &&
          body &&
          typeof body === "object"
        ) {
          const passwordError = validatePassword(body.newPassword);
          if (passwordError) {
            throw APIError.from("BAD_REQUEST", { message: passwordError });
          }
          return;
        }

        if (ctx.path === "/request-password-reset" && body && typeof body === "object") {
          if (typeof body.email === "string") body.email = body.email.trim();
          if (typeof body.email !== "string" || !EMAIL_PATTERN.test(body.email)) {
            throw APIError.from("BAD_REQUEST", {
              message: "Enter a valid email",
            });
          }
          return;
        }

        if (ctx.path === "/sign-in/email" && body && typeof body === "object") {
          if (typeof body.email === "string") body.email = body.email.trim();
          if (
            typeof body.email !== "string" ||
            !EMAIL_PATTERN.test(body.email) ||
            typeof body.password !== "string" ||
            !body.password
          ) {
            throw APIError.from("BAD_REQUEST", {
              message: "Email and password are required",
            });
          }
          return;
        }

        if (ctx.path === "/sign-in/social" && body && typeof body === "object") {
          if (body.provider === "google" && body.idToken?.token) {
            const payload = decodeJwtPayload(body.idToken.token);
            if (payload && !isEmailVerifiedFlag(payload.email_verified)) {
              throw emailNotVerifiedError();
            }
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const name =
              typeof user.name === "string" && user.name.trim()
                ? user.name.trim()
                : String(user.email || context?.body?.email || "").split("@")[0];
            const email = String(user.email || "").toLowerCase();
            const exists = await User.exists({ email });
            if (exists) {
              throw APIError.from("CONFLICT", {
                message: "This email is already registered",
              });
            }

            const rawRole = getRequestedRole(user, context);
            const role = rawRole === undefined || rawRole === null || rawRole === ""
              ? "customer"
              : rawRole;
            if (!SIGNUP_ROLES.includes(role)) {
              throw APIError.from("BAD_REQUEST", {
                message: "Select a valid account role",
              });
            }

            const googleFlow = isGoogleFlow(context);
            if (googleFlow && !isEmailVerifiedFlag(user.emailVerified)) {
              throw emailNotVerifiedError();
            }
            return {
              data: {
                ...user,
                name,
                image: user.image || "",
                role,
                storeName: role === "manager" ? `${name}'s Store` : "",
                isActive: true,
                provider: googleFlow ? "google" : "credentials",
              },
            };
          },
          after: async (user) => {
            if (!user || user.role !== "manager") return;
            const userId = user.id || user._id;
            if (!userId) return;
            await Store.updateOne(
              { manager: userId },
              {
                $setOnInsert: {
                  name: user.storeName || `${user.name}'s Store`,
                  manager: userId,
                },
              },
              { upsert: true },
            );
          },
        },
        update: {
          before: async (user) => {
            if (!user || typeof user !== "object") return;
            const protectedFields = [
              "role",
              "storeName",
              "isActive",
              "provider",
            ];
            const changed = protectedFields.some((field) =>
              Object.prototype.hasOwnProperty.call(user, field),
            );
            if (changed) {
              throw APIError.from("FORBIDDEN", {
                message: "This field cannot be updated",
              });
            }
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            if (!session?.userId) return;
            const user = await User.findById(session.userId).select(
              "isActive emailVerified",
            );
            if (!user || user.isActive === false) {
              throw APIError.from("FORBIDDEN", {
                message: "Your account has been deactivated",
              });
            }
            if (isGoogleFlow(context)) {
              const token = context?.body?.idToken?.token;
              if (typeof token === "string") {
                const payload = decodeJwtPayload(token);
                if (!payload || !isEmailVerifiedFlag(payload.email_verified)) {
                  throw emailNotVerifiedError();
                }
              } else if (!user.emailVerified) {
                throw emailNotVerifiedError();
              }
            }
          },
        },
      },
    },
  });

let authInstance = null;
let authInitPromise = null;

export const initAuth = async () => {
  if (authInstance) return authInstance;
  if (!authInitPromise) {
    authInitPromise = (async () => {
      if (!mongoose.connection.db) {
        throw new Error("Database connection is not ready");
      }
      await backfillLegacyAuthData();
      authInstance = createAuth(mongoose.connection.db);
      return authInstance;
    })().catch((error) => {
      authInitPromise = null;
      throw error;
    });
  }
  return authInitPromise;
};

export const getAuth = () => {
  if (!authInstance) {
    throw new Error("Auth has not been initialized");
  }
  return authInstance;
};

export { backfillLegacyAuthData };

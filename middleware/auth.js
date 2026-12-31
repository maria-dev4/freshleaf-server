import { fromNodeHeaders } from "better-auth/node";
import User from "../models/User.js";
import { initAuth } from "../auth.js";

const hasSessionCookie = (cookieHeader = "") =>
  /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(cookieHeader);

export const verifyToken = async (req, res, next) => {
  const cookiePresent = hasSessionCookie(req.headers.cookie);

  try {
    const auth = await initAuth();
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session?.user) {
      return res.status(401).json({
        message: cookiePresent
          ? "Invalid or expired session"
          : "Please login first",
      });
    }

    const user = await User.findById(session.user.id);
    if (!user || !user.isActive) {
      return res.status(403).json({ message: "Account is not active" });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      message: cookiePresent
        ? "Invalid or expired session"
        : "Please login first",
    });
  }
};

export const allowRoles =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Access denied" });
    }
    next();
  };

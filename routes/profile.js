import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  photoURL: z
    .string()
    .trim()
    .url("Enter a valid photo URL")
    .optional()
    .or(z.literal("")),
});

router.patch("/", verifyToken, async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  req.user.name = parsed.data.name;
  req.user.photoURL = parsed.data.photoURL || "";
  await req.user.save();
  res.json({
    message: "Profile updated successfully",
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      photoURL: req.user.photoURL,
      role: req.user.role,
      storeName: req.user.storeName,
    },
  });
});

export default router;

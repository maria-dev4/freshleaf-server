import { Router } from "express";
import multer from "multer";
import { verifyToken, allowRoles } from "../middleware/auth.js";

const router = Router();
const allowed = ["image/jpeg", "image/png", "image/webp"];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (allowed.includes(file.mimetype)) return cb(null, true);
    cb(new Error("Only JPG, PNG or WEBP images are allowed"));
  },
});

router.post(
  "/",
  verifyToken,
  allowRoles("manager"),
  (req, res, next) => {
    upload.single("image")(req, res, (error) => {
      if (error) return res.status(400).json({ message: error.message });
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: "Please choose an image" });
    }
    if (!process.env.IMGBB_API_KEY) {
      return res
        .status(503)
        .json({ message: "Image upload is not configured" });
    }
    const form = new FormData();
    form.append("image", req.file.buffer.toString("base64"));
    const response = await fetch(
      `https://api.imgbb.com/1/upload?key=${process.env.IMGBB_API_KEY}`,
      {
        method: "POST",
        body: form,
      },
    );
    const data = await response.json();
    if (!response.ok || !data?.data?.url) {
      return res
        .status(502)
        .json({ message: "Image upload failed, please try again" });
    }
    res.json({ url: data.data.url });
  },
);

export default router;

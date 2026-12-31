import app, { connectDb } from "./app.js";
import { initAuth } from "./auth.js";

const port = process.env.PORT || 5000;

connectDb()
  .then(async () => {
    await initAuth();
    app.listen(port, () => console.log(`Server running on port ${port}`));
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });

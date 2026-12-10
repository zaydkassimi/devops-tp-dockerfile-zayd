const express = require("express");
const os = require("os");
const app = express();

app.get("/", (req, res) => {
  res.json({ message: "API des salles", conteneur: os.hostname() });
});

app.listen(3000, () => console.log("API démarrée sur le port 3000"));

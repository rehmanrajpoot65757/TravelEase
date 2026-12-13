module.exports = (error, req, res, _next) => {
  if (error.code === 11000) {
    return res.status(409).json({ message: "A record with that value already exists" });
  }
  if (error.name === "ValidationError" || error.name === "CastError" || error.name === "SyntaxError") {
    return res.status(400).json({ message: error.message });
  }

  console.error("Request failed:", error.message);
  return res.status(error.status || 500).json({
    message: error.status ? error.message : "An unexpected server error occurred"
  });
};

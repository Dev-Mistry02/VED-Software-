import multer from "multer";

export function errorHandler(error, _request, response, _next) {
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return response.status(status).json({ message: error.message });
  }
  if (error.status && Number.isInteger(error.status)) {
    return response.status(error.status).json({ message: error.message });
  }
  if (error.name === "ValidationError") {
    return response.status(400).json({ message: "Submitted data is invalid." });
  }
  if (error.code === 11000) {
    if (error.keyPattern?.idempotencyKey) {
      return response.status(409).json({ message: "This payment request was already processed with a different request key." });
    }
    if (error.keyPattern?.normalizedPhone) {
      return response.status(409).json({ message: "A patient with this phone number already exists." });
    }
    if (error.keyPattern?.tenantId && error.keyPattern?.name) {
      return response.status(409).json({ message: "An active plan with this name already exists." });
    }
    return response.status(409).json({ message: "An account with this email already exists." });
  }

  console.error("Unhandled API error:", error);
  return response.status(500).json({ message: "An unexpected server error occurred." });
}
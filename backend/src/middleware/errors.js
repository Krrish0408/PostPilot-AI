import { ZodError } from "zod";
import { ApiError } from "../utils/api-error.js";

export function notFound(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) return res.status(400).json({ error: "Invalid request", fields: err.issues.map(issue => issue.path.join(".") || "request") });
  if (err instanceof ApiError) return res.status(err.status).json({ error: err.message });
  if (["P1001", "P1002", "P1017", "P2024"].includes(err.code ?? err.errorCode)) return res.status(503).json({ error: "Database unavailable" });

  const status = err.status || 500;
  if (status >= 500) console.error('Unhandled request error');
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : 'Invalid request' });
}

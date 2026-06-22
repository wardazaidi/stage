export function getUserIdFromHeaders(req) {
  return (
    req.headers['x-finaxis-user-id'] ||
    req.headers['X-FINAXIS-User-Id'] ||
    req.headers['x-finaxis-userid'] ||
    null
  );
}

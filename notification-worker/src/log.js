// One JSON object per log line, so a log collector can search by field
// (orderId, eventId, ...) instead of parsing text.
export function log(level, message, fields = {}) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    service: 'notification-worker',
    message,
    ...fields,
  });
  if (level === 'error') console.error(line);
  else console.log(line);
}

const MAX_SUBJECT_LENGTH = 5_000;
const MAX_BODY_LENGTH = 20_000;

export function parseAiOutput(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  let decoded;
  try {
    decoded = JSON.parse(fenced ? fenced[1] : trimmed);
  } catch {
    throw new Error('Gemini returned an unreadable response. Please try again.');
  }

  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) ||
      typeof decoded.subject !== 'string' || decoded.subject.length > MAX_SUBJECT_LENGTH ||
      typeof decoded.body !== 'string' || decoded.body.length > MAX_BODY_LENGTH ||
      (!decoded.subject.trim() && !decoded.body.trim())) {
    throw new Error('Gemini returned a response in an unexpected format. Please try again.');
  }
  return { subject: decoded.subject, body: decoded.body };
}
